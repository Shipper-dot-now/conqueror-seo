// Conqueror CLI. Dependency-free on purpose: it runs from `npx` in cron jobs,
// n8n Execute Command nodes and agent sandboxes, where an install step is a
// liability. Node 18+ (global fetch).
//
// It is a thin MCP client: every command is a JSON-RPC call to the same /mcp
// endpoint OAuth clients use, authenticated with an API key (cq_…) instead of
// an OAuth token. The tool list comes from the server, so new tools show up
// here without a CLI release.

import { readFileSync, writeFileSync, mkdirSync, rmSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

const VERSION = "0.1.0";
const DEFAULT_URL = "https://winwith.conquerorapp.com";
const MCP_PATH = "/mcp";
const MCP_PROTOCOL_VERSION = "2025-06-18";

// Flags the CLI keeps for itself. No tool takes an argument with these names;
// connection settings (url, key) come from env or `login`, because tools DO
// take a `url` argument.
const CLI_FLAGS = new Set(["json", "input", "help"]);

export class CliError extends Error {
  constructor(message, exitCode = 1) {
    super(message);
    this.exitCode = exitCode;
  }
}

const HELP = `conqueror ${VERSION} — Conqueror SEO from the terminal

Usage
  conqueror login [cq_key] [--url <instance>]  Save an API key (verifies it first)
  conqueror logout                             Forget the saved key
  conqueror whoami                             Show the user and workspace the key acts as
  conqueror tools                              List every tool
  conqueror tools <tool>                       Show a tool's description and arguments
  conqueror call <tool> [--arg value ...]      Run a tool
  conqueror <tool> [--arg value ...]           Same as call

Arguments
  --projectId abc --seeds "a,b"      Named after the tool's arguments (camelCase or
                                     kebab-case). Arrays take commas or a repeated flag.
  --input '{"projectId":"abc"}'      All arguments as JSON. --input - reads stdin.
  --json                             Print the raw result as JSON instead of text.

Environment
  CONQUEROR_API_KEY   API key; overrides the saved login. Create one in Conqueror
                      under Developers → API keys.
  CONQUEROR_URL       Conqueror instance (default ${DEFAULT_URL}).

Examples
  conqueror list_projects
  conqueror research_keywords --projectId p_123 --seeds "seo tools,rank tracker"
  echo '{"projectId":"p_123"}' | conqueror get_rank_tracker --input - --json
`;

// ---------------------------------------------------------------------------
// Config

function configPath(env) {
  const base = env.XDG_CONFIG_HOME || join(homedir(), ".config");
  return join(base, "conqueror", "config.json");
}

function readConfig(env = process.env) {
  try {
    const parsed = JSON.parse(readFileSync(configPath(env), "utf8"));
    return typeof parsed === "object" && parsed !== null ? parsed : {};
  } catch {
    return {};
  }
}

function writeConfig(config, env = process.env) {
  const path = configPath(env);
  mkdirSync(join(path, ".."), { recursive: true, mode: 0o700 });
  // 0600: the file holds a credential.
  writeFileSync(path, `${JSON.stringify(config, null, 2)}\n`, { mode: 0o600 });
  return path;
}

/** Env beats the saved login, so a cron job never picks up someone's laptop key. */
export function resolveConnection(env = process.env, config = readConfig(env)) {
  const apiKey = env.CONQUEROR_API_KEY || config.apiKey || "";
  const url = normalizeUrl(env.CONQUEROR_URL || config.url || DEFAULT_URL);
  return { apiKey, url };
}

export function normalizeUrl(raw) {
  let url;
  try {
    url = new URL(raw);
  } catch {
    throw new CliError(`Not a valid URL: ${raw}`, 2);
  }
  // Accept the MCP URL itself as well as the instance origin.
  return url.origin + url.pathname.replace(/\/mcp\/?$/, "").replace(/\/$/, "");
}

// ---------------------------------------------------------------------------
// Argument parsing

/**
 * Splits argv into positionals and raw `--flag value` pairs. Values are kept
 * as strings (or `true` for a bare flag); typing happens later against the
 * tool's schema, which is the only thing that knows `--limit 10` is a number.
 */
export function parseArgv(argv) {
  const positionals = [];
  const flags = [];
  for (let i = 0; i < argv.length; i++) {
    const token = argv[i];
    if (token === "--") {
      positionals.push(...argv.slice(i + 1));
      break;
    }
    if (token.startsWith("--") && token.length > 2) {
      const body = token.slice(2);
      const eq = body.indexOf("=");
      if (eq !== -1) {
        flags.push([body.slice(0, eq), body.slice(eq + 1)]);
      } else if (i + 1 < argv.length && !argv[i + 1].startsWith("--")) {
        flags.push([body, argv[i + 1]]);
        i++;
      } else {
        flags.push([body, true]);
      }
      continue;
    }
    if (token === "-h") {
      flags.push(["help", true]);
      continue;
    }
    positionals.push(token);
  }
  return { positionals, flags };
}

function kebabToCamel(name) {
  return name.replace(/-([a-z0-9])/g, (_, c) => c.toUpperCase());
}

function normalizeToolName(name) {
  return name.replaceAll("-", "_");
}

function schemaType(schema) {
  if (!schema || typeof schema !== "object") return undefined;
  if (typeof schema.type === "string") return schema.type;
  if (Array.isArray(schema.type)) {
    return schema.type.find((t) => t !== "null");
  }
  // Optional/nullable zod fields come through as anyOf/oneOf.
  const variants = schema.anyOf ?? schema.oneOf;
  if (Array.isArray(variants)) {
    for (const variant of variants) {
      const t = schemaType(variant);
      if (t && t !== "null") return t;
    }
  }
  return undefined;
}

function arrayItemSchema(schema) {
  if (schema?.items) return schema.items;
  const variants = schema?.anyOf ?? schema?.oneOf;
  if (Array.isArray(variants)) {
    for (const variant of variants) {
      if (variant?.items) return variant.items;
    }
  }
  return undefined;
}

/**
 * The field a plain string stands for in an array of objects, when the object
 * has exactly one required field and it is a string — e.g. research_keywords'
 * `seeds: [{seed, locationCode?, languageCode?}]` → "seed". Lets the common
 * case be `--seeds "a,b"` while JSON still reaches the optional fields.
 */
function shorthandItemKey(itemSchema) {
  if (schemaType(itemSchema) !== "object") return undefined;
  const required = itemSchema.required ?? [];
  if (required.length !== 1) return undefined;
  const [key] = required;
  return schemaType(itemSchema.properties?.[key]) === "string"
    ? key
    : undefined;
}

function coerceScalar(raw, type, flagName) {
  if (raw === true) {
    if (type === "boolean" || type === undefined) return true;
    throw new CliError(`--${flagName} needs a value`, 2);
  }
  switch (type) {
    case "number":
    case "integer": {
      const value = Number(raw);
      if (raw.trim() === "" || Number.isNaN(value)) {
        throw new CliError(`--${flagName} must be a number, got "${raw}"`, 2);
      }
      return value;
    }
    case "boolean":
      if (raw === "true") return true;
      if (raw === "false") return false;
      throw new CliError(`--${flagName} must be true or false`, 2);
    case "object":
      try {
        return JSON.parse(raw);
      } catch {
        throw new CliError(`--${flagName} must be JSON`, 2);
      }
    default:
      return raw;
  }
}

/**
 * Turns raw flags into a tool's `arguments` object, typed by its JSON Schema.
 * Unknown flags pass through as strings — the server validates and its error
 * names the bad field, which beats a second, drifting copy of the rules here.
 */
export function buildToolArguments(flags, inputSchema) {
  const properties = inputSchema?.properties ?? {};
  const args = {};
  for (const [rawName, raw] of flags) {
    const name = kebabToCamel(rawName);
    if (CLI_FLAGS.has(name)) continue;
    const schema = properties[name];
    const type = schemaType(schema);

    if (type === "array") {
      const itemSchema = arrayItemSchema(schema);
      const itemType = schemaType(itemSchema);
      const shorthandKey = shorthandItemKey(itemSchema);
      if (raw === true) throw new CliError(`--${rawName} needs a value`, 2);
      const trimmed = raw.trim();
      const parts = trimmed.startsWith("[")
        ? coerceScalar(trimmed, "object", rawName)
        : trimmed.startsWith("{")
          ? [coerceScalar(trimmed, "object", rawName)]
          : trimmed
              .split(",")
              .map((part) => part.trim())
              .filter(Boolean);
      const values = parts.map((part) => {
        if (typeof part !== "string") return part;
        // `--seeds "a,b"` for items shaped {seed, ...optional}.
        if (shorthandKey) return { [shorthandKey]: part };
        return coerceScalar(part, itemType, rawName);
      });
      args[name] = [
        ...(Array.isArray(args[name]) ? args[name] : []),
        ...values,
      ];
      continue;
    }

    args[name] = coerceScalar(raw, type, rawName);
  }
  return args;
}

function flagValue(flags, name) {
  const found = flags.findLast(([flag]) => flag === name);
  return found ? found[1] : undefined;
}

// ---------------------------------------------------------------------------
// MCP over HTTP

async function readJsonRpcResponse(response) {
  const contentType = response.headers.get("content-type") ?? "";
  const text = await response.text();
  if (contentType.includes("text/event-stream")) {
    // Streamable HTTP may answer with a one-message SSE stream.
    const data = text
      .split("\n")
      .filter((line) => line.startsWith("data:"))
      .map((line) => line.slice(5).trim())
      .findLast((line) => line.length > 0);
    return data ? JSON.parse(data) : null;
  }
  return text ? JSON.parse(text) : null;
}

export function createClient({ apiKey, url, fetchImpl = globalThis.fetch }) {
  let nextId = 1;

  async function rpc(method, params) {
    if (!apiKey) {
      throw new CliError(
        "No API key. Run `conqueror login` or set CONQUEROR_API_KEY.\n" +
          `Create a key at ${url}/ai (Developers → API keys).`,
        2,
      );
    }

    let response;
    try {
      response = await fetchImpl(url + MCP_PATH, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json",
          Accept: "application/json, text/event-stream",
          "MCP-Protocol-Version": MCP_PROTOCOL_VERSION,
          "User-Agent": `conqueror-cli/${VERSION}`,
        },
        body: JSON.stringify({ jsonrpc: "2.0", id: nextId++, method, params }),
      });
    } catch (error) {
      throw new CliError(`Could not reach ${url}: ${error.message}`);
    }

    if (response.status === 401) {
      throw new CliError(
        "This API key is invalid or was revoked.\n" +
          `Create a new one at ${url}/ai (Developers → API keys).`,
        2,
      );
    }

    let body;
    try {
      body = await readJsonRpcResponse(response);
    } catch {
      throw new CliError(
        `Unexpected response from ${url}${MCP_PATH} (HTTP ${response.status})`,
      );
    }
    if (body?.error) {
      throw new CliError(body.error.message || "Request failed");
    }
    if (!response.ok || !body) {
      throw new CliError(`Request failed (HTTP ${response.status})`);
    }
    return body.result;
  }

  return {
    async listTools() {
      const tools = [];
      let cursor;
      do {
        const result = await rpc("tools/list", cursor ? { cursor } : {});
        tools.push(...(result?.tools ?? []));
        cursor = result?.nextCursor;
      } while (cursor);
      return tools;
    },
    callTool(name, args) {
      return rpc("tools/call", { name, arguments: args });
    },
  };
}

// ---------------------------------------------------------------------------
// Output

function toolResultText(result) {
  return (result?.content ?? [])
    .filter((item) => item.type === "text")
    .map((item) => item.text)
    .join("\n");
}

function formatToolList(tools) {
  const width = Math.max(...tools.map((tool) => tool.name.length), 0);
  return tools
    .map((tool) => {
      const firstSentence = (tool.description ?? "").split(/(?<=\.)\s/)[0];
      return `${tool.name.padEnd(width)}  ${firstSentence}`;
    })
    .join("\n");
}

function formatToolHelp(tool) {
  const lines = [tool.name, "", tool.description ?? "", ""];
  const properties = tool.inputSchema?.properties ?? {};
  const required = new Set(tool.inputSchema?.required ?? []);
  const names = Object.keys(properties);
  if (names.length === 0) {
    lines.push("No arguments.");
  } else {
    lines.push("Arguments");
    for (const name of names) {
      const schema = properties[name];
      let type = schemaType(schema) ?? "value";
      const shorthandKey =
        type === "array"
          ? shorthandItemKey(arrayItemSchema(schema))
          : undefined;
      if (type === "array") {
        type = shorthandKey
          ? `${shorthandKey}[]`
          : `${schemaType(arrayItemSchema(schema)) ?? "value"}[]`;
      }
      const enumValues = schema.enum ?? arrayItemSchema(schema)?.enum;
      const flag = `  --${name} <${type}>${required.has(name) ? " (required)" : ""}`;
      const detail = [
        schema.description,
        enumValues ? `One of: ${enumValues.join(", ")}` : undefined,
        shorthandKey
          ? `Comma-separated values, or JSON objects with "${shorthandKey}" and optional fields: ${Object.keys(arrayItemSchema(schema).properties ?? {}).join(", ")}.`
          : undefined,
      ]
        .filter(Boolean)
        .join(" ");
      lines.push(detail ? `${flag}\n      ${detail}` : flag);
    }
  }
  lines.push("", `Example: conqueror ${tool.name}${exampleFlags(tool)}`);
  return lines.join("\n");
}

function exampleFlags(tool) {
  const required = tool.inputSchema?.required ?? [];
  return required.map((name) => ` --${name} …`).join("");
}

// ---------------------------------------------------------------------------
// Commands

async function readStdin(stdin) {
  const chunks = [];
  for await (const chunk of stdin) {
    chunks.push(typeof chunk === "string" ? Buffer.from(chunk) : chunk);
  }
  return Buffer.concat(chunks).toString("utf8");
}

async function promptLine(question, io) {
  const { createInterface } = await import("node:readline/promises");
  const rl = createInterface({ input: io.stdin, output: io.stderr });
  try {
    return (await rl.question(question)).trim();
  } finally {
    rl.close();
  }
}

async function runLogin({ positionals, flags }, io) {
  const config = readConfig(io.env);
  const url = normalizeUrl(
    typeof flagValue(flags, "url") === "string"
      ? flagValue(flags, "url")
      : io.env.CONQUEROR_URL || config.url || DEFAULT_URL,
  );

  let apiKey = positionals[1] ?? flagValue(flags, "key");
  if (typeof apiKey !== "string" || !apiKey) {
    if (io.stdin.isTTY) {
      io.stderr.write(
        `Create a key at ${url}/ai (Developers → API keys), then paste it here.\n`,
      );
      apiKey = await promptLine("API key: ", io);
    } else {
      apiKey = (await readStdin(io.stdin)).trim();
    }
  }
  if (!apiKey.startsWith("cq_")) {
    throw new CliError("That doesn't look like a Conqueror API key (cq_…)", 2);
  }

  const client = io.createClient({ apiKey, url });
  const whoami = await client.callTool("whoami", {});
  if (whoami?.isError) throw new CliError(toolResultText(whoami));

  const path = writeConfig({ ...config, apiKey, url }, io.env);
  io.stdout.write(`${toolResultText(whoami)}\n\nSaved to ${path}\n`);
}

function runLogout(io) {
  const path = configPath(io.env);
  rmSync(path, { force: true });
  io.stdout.write(`Removed ${path}\n`);
}

async function runTools(positionals, wantJson, client, io) {
  const tools = await client.listTools();
  const requested = positionals[1];
  if (requested) {
    const name = normalizeToolName(requested);
    const tool = tools.find((t) => t.name === name);
    if (!tool) throw new CliError(unknownToolMessage(name, tools), 2);
    io.stdout.write(
      wantJson
        ? `${JSON.stringify(tool, null, 2)}\n`
        : `${formatToolHelp(tool)}\n`,
    );
    return;
  }
  io.stdout.write(
    wantJson
      ? `${JSON.stringify(tools, null, 2)}\n`
      : `${formatToolList(tools)}\n\nRun \`conqueror tools <tool>\` for its arguments.\n`,
  );
}

function unknownToolMessage(name, tools) {
  const close = tools
    .map((t) => t.name)
    .filter((t) => t.includes(name) || name.includes(t))
    .slice(0, 5);
  return (
    `Unknown tool or command: ${name}` +
    (close.length ? `\nDid you mean: ${close.join(", ")}?` : "") +
    "\nRun `conqueror tools` to list tools, or `conqueror --help`."
  );
}

async function runCall(toolName, flags, wantJson, client, io) {
  const name = normalizeToolName(toolName);
  const input = flagValue(flags, "input");
  const tools = await client.listTools();
  const tool = tools.find((t) => t.name === name);
  if (!tool) throw new CliError(unknownToolMessage(name, tools), 2);

  if (flagValue(flags, "help") !== undefined) {
    io.stdout.write(`${formatToolHelp(tool)}\n`);
    return;
  }

  let args = {};
  if (input !== undefined) {
    const raw = input === "-" ? await readStdin(io.stdin) : input;
    if (raw === true) throw new CliError("--input needs JSON or -", 2);
    try {
      args = JSON.parse(raw);
    } catch {
      throw new CliError("--input must be a JSON object", 2);
    }
    if (typeof args !== "object" || args === null || Array.isArray(args)) {
      throw new CliError("--input must be a JSON object", 2);
    }
  }
  // Flags layer over --input, so a script can template a base object and
  // override one field.
  args = { ...args, ...buildToolArguments(flags, tool.inputSchema) };

  const result = await client.callTool(name, args);
  if (wantJson) {
    const payload =
      result?.structuredContent ?? result?.content ?? result ?? null;
    io.stdout.write(`${JSON.stringify(payload, null, 2)}\n`);
  } else {
    io.stdout.write(`${toolResultText(result)}\n`);
  }
  if (result?.isError) {
    // The text is already on stdout for agents that read it; the exit code is
    // what a cron job or n8n branch keys off.
    throw new CliError("", 1);
  }
}

/**
 * Entry point. `io` is injectable so tests drive the whole CLI without a
 * network or a real terminal.
 */
export async function main(argv, io = defaultIo()) {
  const parsed = parseArgv(argv);
  const { positionals, flags } = parsed;
  const command = positionals[0];
  const wantJson = flagValue(flags, "json") !== undefined;

  if (command === "version" || flagValue(flags, "version") !== undefined) {
    io.stdout.write(`${VERSION}\n`);
    return;
  }
  if (!command || command === "help") {
    io.stdout.write(HELP);
    return;
  }
  if (command === "login") return runLogin(parsed, io);
  if (command === "logout") return runLogout(io);

  const client = io.createClient(resolveConnection(io.env));
  if (command === "tools") {
    return runTools(positionals, wantJson, client, io);
  }
  if (command === "whoami") {
    return runCall("whoami", flags, wantJson, client, io);
  }
  if (command === "call") {
    if (!positionals[1]) {
      throw new CliError("Usage: conqueror call <tool> [--arg value ...]", 2);
    }
    return runCall(positionals[1], flags, wantJson, client, io);
  }
  return runCall(command, flags, wantJson, client, io);
}

function defaultIo() {
  return {
    env: process.env,
    stdin: process.stdin,
    stdout: process.stdout,
    stderr: process.stderr,
    createClient,
  };
}

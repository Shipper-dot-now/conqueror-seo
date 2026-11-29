import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Readable } from "node:stream";
import {
  CliError,
  buildToolArguments,
  createClient,
  main,
  normalizeUrl,
  parseArgv,
  resolveConnection,
} from "../lib.mjs";

const researchSchema = {
  type: "object",
  properties: {
    projectId: { type: "string" },
    keywords: { type: "array", items: { type: "string" } },
    limit: { type: "integer" },
    depth: { anyOf: [{ type: "number" }, { type: "null" }] },
    includeSerp: { type: "boolean" },
    filters: { type: "object" },
  },
  required: ["projectId", "keywords"],
};

test("parseArgv splits positionals and flags", () => {
  assert.deepEqual(
    parseArgv(["call", "x", "--a", "1", "--b=2", "--flag", "--c", "3"]),
    {
      positionals: ["call", "x"],
      flags: [
        ["a", "1"],
        ["b", "2"],
        ["flag", true],
        ["c", "3"],
      ],
    },
  );
});

test("buildToolArguments types values from the schema", () => {
  const { flags } = parseArgv([
    "--project-id",
    "p1",
    "--keywords",
    "a, b",
    "--keywords",
    "c",
    "--limit",
    "10",
    "--depth",
    "2.5",
    "--includeSerp",
    "--filters",
    '{"x":1}',
    "--json",
    "--unknown",
    "kept",
  ]);
  assert.deepEqual(buildToolArguments(flags, researchSchema), {
    projectId: "p1",
    keywords: ["a", "b", "c"],
    limit: 10,
    depth: 2.5,
    includeSerp: true,
    filters: { x: 1 },
    unknown: "kept",
  });
});

test("buildToolArguments accepts a JSON array and rejects bad numbers", () => {
  assert.deepEqual(
    buildToolArguments([["keywords", '["a","b"]']], researchSchema),
    { keywords: ["a", "b"] },
  );
  assert.throws(
    () => buildToolArguments([["limit", "ten"]], researchSchema),
    CliError,
  );
});

test("buildToolArguments wraps plain values for {key, ...optional} item arrays", () => {
  const schema = {
    properties: {
      seeds: {
        type: "array",
        items: {
          type: "object",
          properties: {
            seed: { type: "string" },
            locationCode: { type: "integer" },
          },
          required: ["seed"],
        },
      },
    },
  };
  assert.deepEqual(buildToolArguments([["seeds", "a, b"]], schema), {
    seeds: [{ seed: "a" }, { seed: "b" }],
  });
  assert.deepEqual(
    buildToolArguments(
      [
        ["seeds", '{"seed":"c","locationCode":2840}'],
        ["seeds", '[{"seed":"d"}]'],
      ],
      schema,
    ),
    { seeds: [{ seed: "c", locationCode: 2840 }, { seed: "d" }] },
  );
});

test("resolveConnection prefers env over the saved login", () => {
  assert.deepEqual(
    resolveConnection(
      { CONQUEROR_API_KEY: "cq_env", CONQUEROR_URL: "https://x.test/mcp" },
      { apiKey: "cq_saved", url: "https://saved.test" },
    ),
    { apiKey: "cq_env", url: "https://x.test" },
  );
  assert.equal(normalizeUrl("https://self.host/"), "https://self.host");
});

function fakeIo({ tools = [], onCall, env = {}, stdin = "" } = {}) {
  const out = [];
  const err = [];
  const calls = [];
  return {
    out,
    err,
    calls,
    io: {
      env,
      stdin: Object.assign(Readable.from([stdin]), { isTTY: false }),
      stdout: { write: (s) => out.push(s) },
      stderr: { write: (s) => err.push(s) },
      createClient: (connection) => ({
        listTools: async () => tools,
        callTool: async (name, args) => {
          calls.push({ connection, name, args });
          return onCall
            ? onCall(name, args)
            : { content: [{ type: "text", text: "ok" }] };
        },
      }),
    },
  };
}

const tools = [
  {
    name: "research_keywords",
    description: "Research keywords. Costs credits.",
    inputSchema: researchSchema,
  },
  { name: "whoami", description: "Who am I.", inputSchema: {} },
];

test("main runs a tool by shorthand with kebab-case name, merging --input", async () => {
  const { io, calls, out } = fakeIo({
    tools,
    env: { CONQUEROR_API_KEY: "cq_k" },
    stdin: '{"projectId":"p0","keywords":["x"]}',
  });
  await main(
    ["research-keywords", "--input", "-", "--projectId", "p1", "--limit", "5"],
    io,
  );
  assert.deepEqual(calls[0].args, {
    projectId: "p1",
    keywords: ["x"],
    limit: 5,
  });
  assert.equal(calls[0].connection.apiKey, "cq_k");
  assert.equal(out.join(""), "ok\n");
});

test("main prints structured JSON with --json and fails on isError", async () => {
  const { io, out } = fakeIo({
    tools,
    onCall: () => ({
      content: [{ type: "text", text: "boom" }],
      structuredContent: { error: "boom" },
      isError: true,
    }),
  });
  await assert.rejects(
    main(["whoami", "--json"], io),
    (error) => error instanceof CliError && error.exitCode === 1,
  );
  assert.deepEqual(JSON.parse(out.join("")), { error: "boom" });
});

test("main rejects unknown tools with a suggestion", async () => {
  const { io } = fakeIo({ tools });
  await assert.rejects(
    main(["research"], io),
    (error) =>
      error.exitCode === 2 &&
      /Did you mean: research_keywords/.test(error.message),
  );
});

test("tools <name> prints argument help", async () => {
  const { io, out } = fakeIo({ tools });
  await main(["tools", "research_keywords"], io);
  const text = out.join("");
  assert.match(text, /--projectId <string> \(required\)/);
  assert.match(text, /--keywords <string\[\]> \(required\)/);
});

test("login verifies the key and saves it with mode 600", async () => {
  const dir = mkdtempSync(join(tmpdir(), "conqueror-cli-"));
  const { io, calls } = fakeIo({
    tools,
    env: { XDG_CONFIG_HOME: dir },
    stdin: "cq_piped\n",
  });
  await main(["login", "--url", "https://self.host/mcp"], io);
  assert.equal(calls[0].name, "whoami");
  const path = join(dir, "conqueror", "config.json");
  assert.deepEqual(JSON.parse(readFileSync(path, "utf8")), {
    apiKey: "cq_piped",
    url: "https://self.host",
  });
  assert.equal(statSync(path).mode & 0o777, 0o600);
});

test("client sends a bearer JSON-RPC request and maps 401", async () => {
  const requests = [];
  const ok = createClient({
    apiKey: "cq_k",
    url: "https://x.test",
    fetchImpl: async (url, init) => {
      requests.push({ url, init });
      return new Response(
        JSON.stringify({ jsonrpc: "2.0", id: 1, result: { tools: [] } }),
        { headers: { "content-type": "application/json" } },
      );
    },
  });
  await ok.listTools();
  assert.equal(requests[0].url, "https://x.test/mcp");
  assert.equal(requests[0].init.headers.Authorization, "Bearer cq_k");
  assert.equal(JSON.parse(requests[0].init.body).method, "tools/list");

  const sse = createClient({
    apiKey: "cq_k",
    url: "https://x.test",
    fetchImpl: async () =>
      new Response(
        'event: message\ndata: {"jsonrpc":"2.0","id":1,"result":{"content":[]}}\n\n',
        { headers: { "content-type": "text/event-stream" } },
      ),
  });
  assert.deepEqual(await sse.callTool("whoami", {}), { content: [] });

  const denied = createClient({
    apiKey: "cq_bad",
    url: "https://x.test",
    fetchImpl: async () => new Response("{}", { status: 401 }),
  });
  await assert.rejects(denied.listTools(), (error) => error.exitCode === 2);
});

import { describe, expect, it, vi } from "vitest";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";

// Loading the registry pulls in every tool module, and some of their service
// imports reach Worker-only modules at load time; stub the runtime seams so
// the assertions run against the real registration list.
vi.mock("cloudflare:workers", () => ({ env: {} }));
vi.mock("@/db", () => ({
  db: {},
  withPgClient: (fn: () => unknown) => fn(),
}));

const { registerConquerorMcpTools } = await import("@/server/mcp/server");

type RegisteredTool = {
  name: string;
  config: {
    title?: string;
    description?: string;
    annotations?: {
      title?: string;
      readOnlyHint?: boolean;
      destructiveHint?: boolean;
      openWorldHint?: boolean;
    };
  };
};

function collectRegisteredTools(): RegisteredTool[] {
  const registered: RegisteredTool[] = [];
  const server = {
    registerTool: (name: string, config: RegisteredTool["config"]) => {
      registered.push({ name, config });
    },
  };
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- duck-typed capture; registerTool is the only method the registry calls
  registerConquerorMcpTools(server as unknown as McpServer);
  return registered;
}

// The toolkit's MCP surface is research and reporting only. This pins the tool
// registry so a mutation-shaped tool can't land on it unnoticed.
const MUTATION_VERBS =
  /apply|approve|publish|rollback|roll_back|restore|discard|revert|delete/;

describe("MCP tool surface", () => {
  it("exposes no tool that could approve or publish a change", () => {
    const tools = collectRegisteredTools();
    // Guard against a vacuous pass if registration ever moves.
    expect(tools.length).toBeGreaterThan(0);
    for (const tool of tools) {
      expect(tool.name).not.toMatch(MUTATION_VERBS);
    }
  });

  // Directory listings (Claude connectors, ChatGPT apps) reject a server whose
  // tools lack a title or an explicit read-only/destructive hint, and clients
  // use the hints to decide which calls need the user's approval. Pin them on
  // every tool so a new one can't ship without them.
  it("gives every tool a title, a description, and explicit safety hints", () => {
    const tools = collectRegisteredTools();
    expect(tools.length).toBeGreaterThan(0);
    for (const tool of tools) {
      const { title, description, annotations } = tool.config;
      expect(tool.name, tool.name).toMatch(/^[a-z][a-z0-9_]{0,63}$/);
      expect(title?.trim(), tool.name).toBeTruthy();
      // The Claude directory reads the display name from annotations.title.
      expect(annotations?.title, tool.name).toBe(title);
      expect(description?.trim(), tool.name).toBeTruthy();
      expect(typeof annotations?.readOnlyHint, tool.name).toBe("boolean");
      expect(typeof annotations?.destructiveHint, tool.name).toBe("boolean");
      expect(typeof annotations?.openWorldHint, tool.name).toBe("boolean");
      if (annotations?.readOnlyHint) {
        expect(annotations.destructiveHint, tool.name).toBe(false);
      }
    }
  });

  // No tool may claim to destroy anything.
  it("marks no tool destructive", () => {
    for (const tool of collectRegisteredTools()) {
      expect(tool.config.annotations?.destructiveHint, tool.name).toBe(false);
    }
  });

  it("keeps the lookup tools read-only", () => {
    const tools = collectRegisteredTools();
    for (const name of [
      "get_keyword_metrics",
      "get_ranked_keywords",
      "find_serp_competitors",
      "get_local_serp_results",
    ]) {
      const tool = tools.find((candidate) => candidate.name === name);
      expect(tool, name).toBeDefined();
      expect(tool?.config.annotations?.readOnlyHint, name).toBe(true);
    }
  });
});

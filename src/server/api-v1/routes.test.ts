import { describe, expect, it, vi } from "vitest";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { ToolExtra } from "@/server/mcp/context";
import type { ApiV1Route, RouteInput } from "@/server/api-v1/routes";

// Loading the routes pulls in every tool module, and some of their service
// imports reach Worker-only modules at load time (see tool-surface.test.ts).
vi.mock("cloudflare:workers", () => ({ env: {}, waitUntil: () => {} }));
vi.mock("@/db", () => ({
  db: {},
  withPgClient: (fn: () => unknown) => fn(),
}));
// Project-scoped tools echo the arguments they were called with, so these
// tests see exactly what each route hands the tool after validation, without
// a database or DataForSEO.
vi.mock("@/server/mcp/project-auth", () => ({
  withMcpProjectAuth: () => (args: unknown) => ({
    content: [{ type: "text", text: "ok" }],
    structuredContent: { received: args },
  }),
}));

const { API_V1_ROUTES } = await import("@/server/api-v1/routes");
const { registerConquerorMcpTools } = await import("@/server/mcp/server");

// Unused by the echoing handlers; the real ones read auth from it.
const extra: ToolExtra = {
  signal: new AbortController().signal,
  requestId: 0,
  sendNotification: () => Promise.resolve(),
  sendRequest: () => Promise.reject(new Error("unsupported")),
};

function findRoute(method: string, path: string): ApiV1Route {
  const route = API_V1_ROUTES.find(
    (candidate) => candidate.method === method && candidate.path === path,
  );
  if (!route) throw new Error(`No route ${method} ${path}`);
  return route;
}

function input(
  params: Record<string, string>,
  options: { query?: string; body?: Record<string, unknown> } = {},
): RouteInput {
  return {
    params,
    query: new URLSearchParams(options.query ?? ""),
    body: options.body ?? {},
  };
}

async function received(
  method: string,
  path: string,
  routeInput: RouteInput,
): Promise<unknown> {
  const outcome = await findRoute(method, path).run(routeInput, extra);
  if (!outcome.ok) {
    throw new Error(`Rejected: ${JSON.stringify(outcome.issues)}`);
  }
  return outcome.result.structuredContent?.received;
}

async function issuePaths(
  method: string,
  path: string,
  routeInput: RouteInput,
): Promise<string[]> {
  const outcome = await findRoute(method, path).run(routeInput, extra);
  if (outcome.ok) throw new Error("Expected the input to be rejected");
  return outcome.issues.map((issue) => issue.path.join("."));
}

const project = { projectId: "proj-1" };

describe("REST API v1 routes", () => {
  it("only runs tools the MCP server registers", () => {
    const registered = new Set<string>();
    const server = {
      registerTool: (name: string) => {
        registered.add(name);
      },
    };
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- duck-typed capture; registerTool is the only method the registry calls
    registerConquerorMcpTools(server as unknown as McpServer);

    expect(API_V1_ROUTES.length).toBeGreaterThan(0);
    for (const route of API_V1_ROUTES) {
      expect(registered.has(route.tool), route.tool).toBe(true);
    }
  });

  it("has one route per method and path", () => {
    const keys = API_V1_ROUTES.map((route) => `${route.method} ${route.path}`);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it("only exposes tools that change nothing on a user's site", () => {
    // The propose_* tools need the in-app review flow; they stay off the API.
    for (const route of API_V1_ROUTES) {
      expect(route.tool).not.toMatch(
        /^propose_|wordpress|shopify|framer|ghost|github/,
      );
    }
  });

  describe("project-scoped POST routes", () => {
    const cases: [string, Record<string, unknown>][] = [
      ["/api/v1/projects/:projectId/keywords", { keywords: ["seo tools"] }],
      [
        "/api/v1/projects/:projectId/keywords/research",
        { seeds: [{ seed: "seo tools" }] },
      ],
      [
        "/api/v1/projects/:projectId/keywords/metrics",
        { keywords: ["seo tools"] },
      ],
      [
        "/api/v1/projects/:projectId/serp",
        { queries: [{ keyword: "seo tools" }] },
      ],
      [
        "/api/v1/projects/:projectId/domain/overview",
        { domain: "example.com" },
      ],
      [
        "/api/v1/projects/:projectId/domain/ranked-keywords",
        { target: "example.com" },
      ],
      [
        "/api/v1/projects/:projectId/backlinks/overview",
        { target: "example.com" },
      ],
      ["/api/v1/projects/:projectId/audits", { url: "https://example.com" }],
      [
        "/api/v1/projects/:projectId/ai-search/visibility",
        { query: "Conqueror" },
      ],
    ];

    it.each(cases)("%s passes its body to the tool", async (path, body) => {
      expect(
        await received("POST", path, input(project, { body })),
      ).toMatchObject({ ...body, projectId: "proj-1" });
    });

    it("takes the project from the path, not the body", async () => {
      expect(
        await received(
          "POST",
          "/api/v1/projects/:projectId/keywords/research",
          input(project, {
            body: { seeds: [{ seed: "seo" }], projectId: "someone-elses" },
          }),
        ),
      ).toMatchObject({ projectId: "proj-1" });
    });

    it("rejects an unknown field instead of ignoring it", async () => {
      expect(
        await issuePaths(
          "POST",
          "/api/v1/projects/:projectId/keywords/research",
          input(project, { body: { seeds: [{ seed: "seo" }], seedz: [] } }),
        ),
      ).toEqual([""]);
    });

    it("rejects input the tool's own schema rejects", async () => {
      expect(
        await issuePaths(
          "POST",
          "/api/v1/projects/:projectId/keywords/research",
          input(project, { body: { seeds: [] } }),
        ),
      ).toEqual(["seeds"]);
    });

    it("applies the tool's defaults", async () => {
      expect(
        await received(
          "POST",
          "/api/v1/projects/:projectId/domain/overview",
          input(project, { body: { domain: "example.com" } }),
        ),
      ).toEqual({
        projectId: "proj-1",
        domain: "example.com",
        includeSubdomains: false,
      });
    });
  });

  describe("GET routes with query parameters", () => {
    it("reads saved-keyword filters from the query", async () => {
      expect(
        await received(
          "GET",
          "/api/v1/projects/:projectId/keywords",
          input(project, { query: "search=seo&tags=a,b&tags=c&limit=50" }),
        ),
      ).toEqual({
        projectId: "proj-1",
        search: "seo",
        tags: ["a", "b", "c"],
        limit: 50,
      });
    });

    it("leaves out empty query parameters", async () => {
      expect(
        await received(
          "GET",
          "/api/v1/projects/:projectId/keywords",
          input(project, { query: "search=&limit=" }),
        ),
      ).toEqual({ projectId: "proj-1" });
    });

    it("rejects a limit that isn't one of the allowed values", async () => {
      expect(
        await issuePaths(
          "GET",
          "/api/v1/projects/:projectId/keywords",
          input(project, { query: "limit=abc" }),
        ),
      ).toEqual(["limit"]);
    });

    it("reads an audit by id, or the latest one", async () => {
      expect(
        await received(
          "GET",
          "/api/v1/projects/:projectId/audits/:auditId",
          input({ ...project, auditId: "audit-1" }),
        ),
      ).toEqual({ projectId: "proj-1", auditId: "audit-1" });
      expect(
        await received(
          "GET",
          "/api/v1/projects/:projectId/audits/:auditId",
          input({ ...project, auditId: "latest" }),
        ),
      ).toEqual({ projectId: "proj-1" });
    });

    it("reads audit issue filters from the query", async () => {
      expect(
        await received(
          "GET",
          "/api/v1/projects/:projectId/audits/:auditId/issues",
          input(
            { ...project, auditId: "latest" },
            { query: "severity=critical&issueType=missing_title&limit=10" },
          ),
        ),
      ).toEqual({
        projectId: "proj-1",
        severity: "critical",
        issueType: "missing_title",
        limit: 10,
      });
      expect(
        await issuePaths(
          "GET",
          "/api/v1/projects/:projectId/audits/:auditId/issues",
          input({ ...project, auditId: "latest" }, { query: "severity=bad" }),
        ),
      ).toEqual(["severity"]);
    });
  });

  it("validates a new project before creating it", async () => {
    expect(
      await issuePaths("POST", "/api/v1/projects", input({}, { body: {} })),
    ).toEqual(["name"]);
  });
});

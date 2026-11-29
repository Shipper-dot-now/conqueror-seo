import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import type {
  AnySchema,
  ZodRawShapeCompat,
} from "@modelcontextprotocol/sdk/server/zod-compat.js";
import { z, type ZodRawShape } from "zod";
import type { ToolExtra } from "@/server/mcp/context";
import { instrumentMcpToolHandler } from "@/server/mcp/instrumentation";
import { getAiSearchVisibilityTool } from "@/server/mcp/tools/ai-search-tools";
import { createProjectTool } from "@/server/mcp/tools/create-project";
import {
  getKeywordMetricsTool,
  getRankedKeywordsTool,
} from "@/server/mcp/tools/dataforseo-research-tools";
import { getBacklinksOverviewTool } from "@/server/mcp/tools/get-backlinks-overview";
import { getDomainOverviewTool } from "@/server/mcp/tools/get-domain-overview";
import { getSerpResultsTool } from "@/server/mcp/tools/get-serp-results";
import { listProjectsTool } from "@/server/mcp/tools/list-projects";
import { listSavedKeywordsTool } from "@/server/mcp/tools/list-saved-keywords";
import { researchKeywordsTool } from "@/server/mcp/tools/research-keywords";
import { saveKeywordsTool } from "@/server/mcp/tools/save-keywords";
import {
  getAuditIssuesTool,
  getAuditStatusTool,
  runSiteAuditTool,
} from "@/server/mcp/tools/site-audit-tools";
import { whoamiTool } from "@/server/mcp/tools/whoami";

/** What a request gives a route to build its tool arguments from. */
export type RouteInput = {
  params: Record<string, string>;
  query: URLSearchParams;
  body: Record<string, unknown>;
};

type RouteOutcome =
  | { ok: true; result: CallToolResult }
  | { ok: false; issues: z.ZodError["issues"] };

export type ApiV1Route = {
  method: "GET" | "POST";
  /** Segments starting with ":" are path parameters. */
  path: string;
  tool: string;
  run: (input: RouteInput, extra: ToolExtra) => Promise<RouteOutcome>;
};

// The MCP tool objects from src/server/mcp/tools/*: the REST API runs the
// exact definitions the MCP server registers, so the two can't drift in what a
// call does, who may make it, or how it bills.
type McpToolDefinition<Shape extends ZodRawShape> = {
  name: string;
  config: {
    inputSchema: Shape;
    outputSchema?: AnySchema | ZodRawShapeCompat;
  };
  handler: (
    args: z.infer<z.ZodObject<Shape>>,
    extra: ToolExtra,
  ) => CallToolResult | Promise<CallToolResult>;
};

function route<Shape extends ZodRawShape>(
  method: ApiV1Route["method"],
  path: string,
  tool: McpToolDefinition<Shape>,
  toArgs: (input: RouteInput) => Record<string, unknown>,
): ApiV1Route {
  // Strict, so a misspelled field is a 400 instead of silently ignored. The
  // MCP SDK validates input before calling a handler; here we do it ourselves.
  const inputSchema = z.object(tool.config.inputSchema).strict();
  // Same wrapper as /mcp: PostHog tool analytics (source "api_key"), output
  // schema checks, error capture and the external-call activation milestone.
  const handler = instrumentMcpToolHandler(
    tool.name,
    tool.config.outputSchema,
    tool.handler,
  );

  return {
    method,
    path,
    tool: tool.name,
    run: async (input, extra) => {
      const parsed = inputSchema.safeParse(toArgs(input));
      if (!parsed.success) return { ok: false, issues: parsed.error.issues };
      return { ok: true, result: await handler(parsed.data, extra) };
    },
  };
}

// POST bodies are the tool's own arguments; the project comes from the path
// (and wins over a projectId in the body).
const bodyWithProject = (input: RouteInput) => ({
  ...input.body,
  projectId: input.params.projectId,
});

function numberParam(query: URLSearchParams, name: string) {
  const value = query.get(name);
  // A non-number becomes NaN, which the tool schema rejects with a 400.
  return value === null || value === "" ? undefined : Number(value);
}

function stringParam(query: URLSearchParams, name: string) {
  const value = query.get(name);
  return value === null || value === "" ? undefined : value;
}

// Accepts repeated (?tags=a&tags=b) and comma-separated (?tags=a,b) forms.
function listParam(query: URLSearchParams, name: string) {
  const values = query
    .getAll(name)
    .flatMap((value) => value.split(","))
    .map((value) => value.trim())
    .filter(Boolean);
  return values.length > 0 ? values : undefined;
}

// "latest" stands for the project's most recent audit, which the audit tools
// use when no auditId is given.
const auditIdParam = (input: RouteInput) =>
  input.params.auditId === "latest" ? undefined : input.params.auditId;

// GET routes read data Conqueror already has and cost nothing. POST routes
// create something or run a paid data lookup (DataForSEO credits).
export const API_V1_ROUTES: ApiV1Route[] = [
  route("GET", "/api/v1/me", whoamiTool, () => ({})),
  route("GET", "/api/v1/projects", listProjectsTool, () => ({})),
  route("POST", "/api/v1/projects", createProjectTool, (input) => input.body),
  route(
    "GET",
    "/api/v1/projects/:projectId/keywords",
    listSavedKeywordsTool,
    (input) => ({
      projectId: input.params.projectId,
      search: stringParam(input.query, "search"),
      tags: listParam(input.query, "tags"),
      limit: numberParam(input.query, "limit"),
    }),
  ),
  route(
    "POST",
    "/api/v1/projects/:projectId/keywords",
    saveKeywordsTool,
    bodyWithProject,
  ),
  route(
    "POST",
    "/api/v1/projects/:projectId/keywords/research",
    researchKeywordsTool,
    bodyWithProject,
  ),
  route(
    "POST",
    "/api/v1/projects/:projectId/keywords/metrics",
    getKeywordMetricsTool,
    bodyWithProject,
  ),
  route(
    "POST",
    "/api/v1/projects/:projectId/serp",
    getSerpResultsTool,
    bodyWithProject,
  ),
  route(
    "POST",
    "/api/v1/projects/:projectId/domain/overview",
    getDomainOverviewTool,
    bodyWithProject,
  ),
  route(
    "POST",
    "/api/v1/projects/:projectId/domain/ranked-keywords",
    getRankedKeywordsTool,
    bodyWithProject,
  ),
  route(
    "POST",
    "/api/v1/projects/:projectId/backlinks/overview",
    getBacklinksOverviewTool,
    bodyWithProject,
  ),
  route(
    "POST",
    "/api/v1/projects/:projectId/audits",
    runSiteAuditTool,
    bodyWithProject,
  ),
  route(
    "GET",
    "/api/v1/projects/:projectId/audits/:auditId",
    getAuditStatusTool,
    (input) => ({
      projectId: input.params.projectId,
      auditId: auditIdParam(input),
    }),
  ),
  route(
    "GET",
    "/api/v1/projects/:projectId/audits/:auditId/issues",
    getAuditIssuesTool,
    (input) => ({
      projectId: input.params.projectId,
      auditId: auditIdParam(input),
      severity: stringParam(input.query, "severity"),
      issueType: stringParam(input.query, "issueType"),
      limit: numberParam(input.query, "limit"),
    }),
  ),
  route(
    "POST",
    "/api/v1/projects/:projectId/ai-search/visibility",
    getAiSearchVisibilityTool,
    bodyWithProject,
  ),
];

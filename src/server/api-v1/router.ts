import {
  authenticateApiKey,
  getApiKeyFromRequest,
} from "@/server/mcp/api-key-auth";
import {
  createWorkersOAuthMcpProps,
  runWithMcpToolAuthContext,
  type McpToolAuthContext,
  type ToolExtra,
} from "@/server/mcp/context";
import {
  API_V1_ROUTES,
  type ApiV1Route,
  type RouteInput,
} from "@/server/api-v1/routes";
import {
  errorResponse,
  invalidInputResponse,
  thrownErrorResponse,
  toolResultResponse,
} from "@/server/api-v1/responses";

export const API_V1_PREFIX = "/api/v1/";

type RouteMatch =
  | { kind: "match"; route: ApiV1Route; params: Record<string, string> }
  | { kind: "method_not_allowed"; allow: string[] }
  | { kind: "not_found" };

function matchPath(
  pattern: string,
  pathname: string,
): Record<string, string> | null {
  const patternParts = pattern.split("/");
  const pathParts = pathname.replace(/\/+$/, "").split("/");
  if (patternParts.length !== pathParts.length) return null;

  const params: Record<string, string> = {};
  for (const [index, part] of patternParts.entries()) {
    const value = pathParts[index] ?? "";
    if (part.startsWith(":")) {
      if (!value) return null;
      try {
        params[part.slice(1)] = decodeURIComponent(value);
      } catch {
        return null;
      }
    } else if (part !== value) {
      return null;
    }
  }
  return params;
}

function matchRoute(
  routes: readonly ApiV1Route[],
  method: string,
  pathname: string,
): RouteMatch {
  const allow: string[] = [];
  for (const route of routes) {
    const params = matchPath(route.path, pathname);
    if (!params) continue;
    if (route.method === method) return { kind: "match", route, params };
    allow.push(route.method);
  }
  return allow.length > 0
    ? { kind: "method_not_allowed", allow }
    : { kind: "not_found" };
}

async function readJsonBody(
  request: Request,
): Promise<Record<string, unknown> | Response> {
  const text = await request.text();
  if (!text.trim()) return {};
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    return errorResponse(
      400,
      "VALIDATION_ERROR",
      "The body must be valid JSON.",
    );
  }
  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    return errorResponse(
      400,
      "VALIDATION_ERROR",
      "The body must be a JSON object.",
    );
  }
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- checked just above: a non-null, non-array object
  return body as Record<string, unknown>;
}

// The tool handlers read auth from `extra`, exactly as on /mcp. Same shape as
// the Agent's synthetic extra (samChatTools.ts).
function toolExtraFor(context: McpToolAuthContext): ToolExtra {
  return {
    signal: new AbortController().signal,
    requestId: 0,
    authInfo: {
      token: "api-v1",
      clientId: context.clientId ?? "api-v1",
      scopes: context.scopes,
      extra: createWorkersOAuthMcpProps(context),
    },
    sendNotification: () => Promise.resolve(),
    sendRequest: () =>
      Promise.reject(new Error("sendRequest is unsupported in the REST API")),
  };
}

/**
 * The REST API (/api/v1/*) for automation tools that can't use MCP, such as
 * n8n, whose verified community nodes must call a REST API. Authenticated with
 * a Conqueror API key only, and every route runs an MCP tool's own handler, so
 * a call is scoped, billed and tracked exactly like the same call over /mcp.
 */
export async function handleApiV1Request(
  request: Request,
  routes: readonly ApiV1Route[] = API_V1_ROUTES,
): Promise<Response> {
  const apiKey = getApiKeyFromRequest(request);
  if (!apiKey) {
    return errorResponse(
      401,
      "UNAUTHENTICATED",
      "Send a Conqueror API key as `Authorization: Bearer cq_...`. Create one in Conqueror under Developers.",
    );
  }
  const context = await authenticateApiKey(request, apiKey);
  if (!context) {
    return errorResponse(
      401,
      "INVALID_API_KEY",
      "This API key is invalid or was revoked. Create a new one in Conqueror under Developers.",
    );
  }

  const url = new URL(request.url);
  const match = matchRoute(routes, request.method, url.pathname);
  if (match.kind === "not_found") {
    return errorResponse(404, "NOT_FOUND", `No API route ${url.pathname}.`);
  }
  if (match.kind === "method_not_allowed") {
    return errorResponse(
      405,
      "METHOD_NOT_ALLOWED",
      `${request.method} is not allowed on ${url.pathname}. Use ${match.allow.join(" or ")}.`,
      { Allow: match.allow.join(", ") },
    );
  }

  const body = match.route.method === "POST" ? await readJsonBody(request) : {};
  if (body instanceof Response) return body;

  const input: RouteInput = {
    params: match.params,
    query: url.searchParams,
    body,
  };

  try {
    const outcome = await runWithMcpToolAuthContext(context, () =>
      match.route.run(input, toolExtraFor(context)),
    );
    return outcome.ok
      ? toolResultResponse(outcome.result)
      : invalidInputResponse(outcome.issues);
  } catch (error) {
    return thrownErrorResponse(error);
  }
}

import { createMcpHandler } from "agents/mcp";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { MCP_SCOPE } from "@/lib/oauth-resource";
import { resolveCloudflareAccessContext } from "@/middleware/ensure-user/cloudflareAccess";
import { resolveLocalNoAuthContext } from "@/middleware/ensure-user/delegated";
import { authenticateApiKey } from "@/server/mcp/api-key-auth";
import {
  buildFirstPartyMcpAuthContext,
  createWorkersOAuthMcpProps,
  MCP_AUTH_CONTEXT_PROP,
  MCP_ROUTE,
  runWithMcpToolAuthContext,
  workersOAuthMcpPropsSchema,
} from "@/server/mcp/context";
import { getPublicOrigin } from "@/server/mcp/public-origin";
import { registerConquerorMcpTools } from "@/server/mcp/server";

function createConquerorMcpServer() {
  const server = new McpServer(
    {
      name: "Conqueror MCP",
      title: "Conqueror",
      version: "0.0.12",
      description:
        "SEO tools for AI agents: keyword, SERP, domain, and backlink research, rank tracking, site audits, AI search visibility, and Google Search Console and Analytics data.",
      websiteUrl: "https://github.com/Shipper-dot-now/conqueror-seo",
    },
    {
      instructions:
        "Conqueror research tools call paid data providers (DataForSEO, billed to the account that runs this server). Proceed with normal focused research, but ask the user for confirmation before large batches of lookups.",
    },
  );
  registerConquerorMcpTools(server);

  return server;
}

export async function handleAuthenticatedConquerorMcpRequest(
  request: Request,
  props: unknown,
  env: unknown,
  ctx: ExecutionContext,
): Promise<Response> {
  const result = workersOAuthMcpPropsSchema.safeParse(props);
  const scopes = result.success
    ? result.data[MCP_AUTH_CONTEXT_PROP].scopes
    : [];

  if (!result.success || !scopes.includes(MCP_SCOPE)) {
    return new Response("MCP auth context required", { status: 403 });
  }

  return handleConquerorMcpRequest(request, result.data, env, ctx);
}

/**
 * /mcp for agents and scripts that authenticate with an API key instead of an
 * OAuth grant (the Conqueror CLI, cron, n8n, DeepSeek). Same tools, same
 * billing, same org scoping as an OAuth client — the key just stands in for
 * the access token, acting as the user who created it.
 */
export async function handleApiKeyConquerorMcpRequest(
  request: Request,
  apiKey: string,
  env: unknown,
  ctx: ExecutionContext,
): Promise<Response> {
  const context = await authenticateApiKey(request, apiKey);
  if (!context) {
    return new Response(
      JSON.stringify({
        error: "invalid_api_key",
        error_description:
          "This API key is invalid or was revoked. Create a new one in Conqueror under Developers.",
      }),
      {
        status: 401,
        headers: {
          "Content-Type": "application/json",
          "Access-Control-Allow-Origin": "*",
        },
      },
    );
  }

  return handleConquerorMcpRequest(
    request,
    createWorkersOAuthMcpProps(context),
    env,
    ctx,
  );
}

export async function handleSelfHostedConquerorMcpRequest(
  request: Request,
  authMode: "cloudflare_access" | "local_noauth",
  env: unknown,
  ctx: ExecutionContext,
): Promise<Response> {
  // Self-hosted auth mirrors the app: local_noauth uses the local admin
  // workspace, while cloudflare_access trusts Cloudflare's Access JWT.
  // CORS/preflight still needs to reach the MCP transport before auth context
  // exists, so OPTIONS intentionally bypasses context creation.
  if (request.method === "OPTIONS") {
    return handleConquerorMcpRequest(request, undefined, env, ctx);
  }

  const baseUrl = getPublicOrigin(request);
  const context =
    authMode === "local_noauth"
      ? await resolveLocalNoAuthContext()
      : await resolveCloudflareAccessContext(request.headers);
  const props = createWorkersOAuthMcpProps(
    buildFirstPartyMcpAuthContext({
      userId: context.userId,
      userEmail: context.userEmail,
      organizationId: context.organizationId,
      baseUrl,
    }),
  );

  return handleConquerorMcpRequest(request, props, env, ctx);
}

function handleConquerorMcpRequest(
  request: Request,
  props: ReturnType<typeof createWorkersOAuthMcpProps> | undefined,
  env: unknown,
  ctx: ExecutionContext,
): Promise<Response> {
  // Decline the optional standalone GET SSE stream: this server is stateless
  // (POST returns JSON) and pushes no server-initiated messages, so the stream
  // does nothing but leak memory — each GET is held open by a keepalive and
  // pins a per-request McpServer (~5MB), so a few dozen concurrent clients OOM
  // the 128MB isolate. 405 is the spec's "no stream" response; returning it
  // before building the server means a GET allocates nothing.
  if (request.method === "GET") {
    return Promise.resolve(
      new Response("Method Not Allowed", {
        status: 405,
        headers: {
          Allow: "POST, DELETE, OPTIONS",
          "Access-Control-Allow-Origin": "*",
        },
      }),
    );
  }

  const server = createConquerorMcpServer();
  const handler = createMcpHandler(server, {
    route: MCP_ROUTE,
    enableJsonResponse: true,
    authContext: props ? { props } : undefined,
    corsOptions: {
      headers:
        "Authorization, Content-Type, Last-Event-ID, mcp-protocol-version, mcp-session-id",
      exposeHeaders: "mcp-protocol-version, mcp-session-id",
    },
  });

  if (!props) return handler(request, env, ctx);

  return runWithMcpToolAuthContext(props[MCP_AUTH_CONTEXT_PROP], () =>
    handler(request, env, ctx),
  );
}

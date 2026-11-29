import {
  createStartHandler,
  defaultStreamHandler,
} from "@tanstack/react-start/server";
import { runScheduledRankChecks } from "@/server/features/rank-tracking/services/scheduledRankChecks";
import { getAuthMode, isHostedAuthMode } from "@/lib/auth-mode";
import {
  createConquerorOAuthProvider,
  type ConquerorOAuthEnv,
} from "@/server/mcp/oauth-provider";
import { requestWithPublicOrigin } from "@/server/mcp/public-origin";
import { MCP_ROUTE } from "@/server/mcp/context";
import { getApiKeyFromRequest } from "@/server/mcp/api-key-auth";
import {
  handleApiKeyConquerorMcpRequest,
  handleSelfHostedConquerorMcpRequest,
} from "@/server/mcp/transport";
import { API_V1_PREFIX, handleApiV1Request } from "@/server/api-v1/router";
import { withPgClient } from "@/db";

const appFetch = createStartHandler(defaultStreamHandler);
const conquerorOAuthProvider = createConquerorOAuthProvider(appFetch);

function fetch(
  request: Request,
  env: Env,
  ctx: ExecutionContext,
): Promise<Response> {
  // Scope a per-request Postgres client (no-op in D1 mode). The client isn't
  // closed here — the Workers↔Hyperdrive socket is reclaimed at invocation end.
  return withPgClient(() => Promise.resolve(handleFetch(request, env, ctx)));
}

function handleFetch(
  request: Request,
  env: Env,
  ctx: ExecutionContext,
): Response | Promise<Response> {
  const authMode = getAuthMode(env.AUTH_MODE);
  const publicRequest = requestWithPublicOrigin(request);
  const pathname = new URL(publicRequest.url).pathname;

  // REST API for automation tools that can't speak MCP (n8n, Zapier, Make).
  // API-key only and the same tool handlers as /mcp. Dispatched before the
  // OAuth provider (which would reject a cq_ key), and in every auth mode.
  if (pathname.startsWith(API_V1_PREFIX)) {
    return handleApiV1Request(publicRequest);
  }

  // API-key MCP (CLI, cron, n8n, agents without OAuth). Dispatched BEFORE the
  // OAuth provider, which would reject a cq_ key as an unknown access token,
  // and in every auth mode so self-hosters can script against /mcp too. Only a
  // bearer that is shaped like a key takes this path; OAuth tokens and
  // unauthenticated discovery requests fall through untouched.
  if (pathname === MCP_ROUTE) {
    const apiKey = getApiKeyFromRequest(publicRequest);
    if (apiKey) {
      return handleApiKeyConquerorMcpRequest(publicRequest, apiKey, env, ctx);
    }
  }

  if (isHostedAuthMode(authMode)) {
    return conquerorOAuthProvider.fetch(
      publicRequest,
      env as ConquerorOAuthEnv,
      ctx,
    );
  }

  if (
    (authMode === "cloudflare_access" || authMode === "local_noauth") &&
    pathname === MCP_ROUTE
  ) {
    return handleSelfHostedConquerorMcpRequest(
      publicRequest,
      authMode,
      env,
      ctx,
    );
  }

  return appFetch(request);
}

// Export Workflow classes as named exports
export { SiteAuditWorkflow } from "./server/workflows/SiteAuditWorkflow";
export { RankCheckWorkflow } from "./server/workflows/RankCheckWorkflow";

export default {
  fetch,
  async scheduled(
    _controller: ScheduledController,
    env: Env,
    _ctx: ExecutionContext,
  ) {
    // Scope a per-request Postgres client for the cron run (no-op in D1 mode).
    await withPgClient(async () => {
      await runScheduledRankChecks(env);
    });
  },
};

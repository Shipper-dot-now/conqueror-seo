import { MCP_SCOPE } from "@/lib/oauth-resource";
import {
  ApiKeyService,
  looksLikeApiKey,
} from "@/server/features/api-keys/ApiKeyService";
import {
  API_KEY_CLIENT_ID_PREFIX,
  buildFirstPartyMcpAuthContext,
  type McpToolAuthContext,
} from "@/server/mcp/context";
import { getPublicOrigin } from "@/server/mcp/public-origin";

/** The bearer token on a request, when it is a Conqueror API key (cq_…). */
export function getApiKeyFromRequest(request: Request): string | null {
  const header = request.headers.get("Authorization");
  const match = header?.match(/^Bearer\s+(\S+)$/i);
  const token = match?.[1];
  return token && looksLikeApiKey(token) ? token : null;
}

/**
 * The tool auth context an API key acts with: the user who created it, in the
 * workspace it belongs to. Null when the key is unknown or revoked. Shared by
 * /mcp and the REST API (/api/v1), so a key is scoped, billed and tracked the
 * same way on both.
 */
export async function authenticateApiKey(
  request: Request,
  apiKey: string,
): Promise<McpToolAuthContext | null> {
  const identity = await ApiKeyService.authenticate(apiKey);
  if (!identity) return null;

  return {
    ...buildFirstPartyMcpAuthContext({
      userId: identity.userId,
      userEmail: identity.userEmail,
      organizationId: identity.organizationId,
      baseUrl: getPublicOrigin(request),
      scopes: [MCP_SCOPE],
    }),
    // Not an OAuth client, but an external caller all the same: a non-null
    // clientId is what marks a call as external for activation and analytics.
    clientId: `${API_KEY_CLIENT_ID_PREFIX}${identity.keyId}`,
  };
}

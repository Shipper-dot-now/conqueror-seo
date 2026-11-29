const MCP_RESOURCE_PATH = "/mcp";
export const MCP_SCOPE = "mcp";
export const MCP_OAUTH_SCOPES = ["offline_access", MCP_SCOPE];

/**
 * The host an OAuth authorization will send its code to, read from the
 * authorize query the consent page carries. Shown on the consent screen so the
 * user can see which app they are granting (claude.ai, chatgpt.com, …); client
 * names are self-asserted under DCR, the redirect host is not, and the provider
 * checks it against the registered client before any code is issued. Null
 * when the query has no parseable http(s) redirect.
 */
export function getOAuthRedirectHost(search: string): string | null {
  const redirectUri = new URLSearchParams(search).get("redirect_uri");
  if (!redirectUri) return null;
  try {
    const url = new URL(redirectUri);
    if (url.protocol !== "https:" && url.protocol !== "http:") return null;
    return url.hostname;
  } catch {
    return null;
  }
}

export function getMcpResource(baseUrl: string) {
  return new URL(MCP_RESOURCE_PATH, baseUrl).toString();
}

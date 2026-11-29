import { describe, expect, it } from "vitest";
import { getOAuthRedirectHost } from "@/lib/oauth-resource";

function search(redirectUri: string) {
  return `?${new URLSearchParams({ client_id: "abc", redirect_uri: redirectUri })}`;
}

describe("getOAuthRedirectHost", () => {
  it("returns the hostname of the redirect URI", () => {
    expect(
      getOAuthRedirectHost(search("https://claude.ai/api/mcp/auth_callback")),
    ).toBe("claude.ai");
  });

  it("drops the port of a loopback redirect", () => {
    expect(
      getOAuthRedirectHost(search("http://localhost:53122/callback")),
    ).toBe("localhost");
  });

  it("returns null without a usable http(s) redirect", () => {
    expect(getOAuthRedirectHost("?client_id=abc")).toBeNull();
    expect(getOAuthRedirectHost(search("not a url"))).toBeNull();
    expect(getOAuthRedirectHost(search("javascript:alert(1)"))).toBeNull();
  });
});

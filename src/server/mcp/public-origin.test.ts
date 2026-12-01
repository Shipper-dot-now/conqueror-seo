import { describe, expect, it } from "vitest";
import { getPublicOrigin, requestWithPublicOrigin } from "./public-origin";

describe("getPublicOrigin", () => {
  it("uses the forwarded public protocol and host for tunneled requests", () => {
    const request = new Request("http://localhost:3102/api/oauth/consent", {
      headers: {
        "x-forwarded-proto": "https",
        "x-forwarded-host": "scenario-tools.trycloudflare.com",
      },
    });

    expect(getPublicOrigin(request)).toBe(
      "https://scenario-tools.trycloudflare.com",
    );
  });

  it("corrects the scheme when the proxy sends no forwarded host", () => {
    // cloudflared quick tunnels do exactly this: x-forwarded-proto plus the
    // tunnel hostname in Host, and no x-forwarded-host. Without the fallback
    // this came out http:// and https-only webhook URLs built from it failed.
    const request = new Request(
      "http://pirates-partners-piece-excel.trycloudflare.com/api/oauth/consent",
      { headers: { "x-forwarded-proto": "https" } },
    );

    expect(getPublicOrigin(request)).toBe(
      "https://pirates-partners-piece-excel.trycloudflare.com",
    );
  });

  it("keeps the forwarded host ahead of the request host when both are present", () => {
    const request = new Request("http://localhost:3102/api/oauth/consent", {
      headers: {
        "x-forwarded-proto": "https",
        "x-forwarded-host": "scenario-tools.trycloudflare.com",
      },
    });

    expect(getPublicOrigin(request)).toBe(
      "https://scenario-tools.trycloudflare.com",
    );
  });

  it("falls back to the request origin without proxy headers", () => {
    const request = new Request("http://localhost:3102/api/oauth/consent");

    expect(getPublicOrigin(request)).toBe("http://localhost:3102");
  });

  it("ignores forwarded hosts when the request is already public https", () => {
    const request = new Request(
      "https://winwith.conquerorapp.com/api/oauth/consent",
      {
        headers: {
          "x-forwarded-proto": "https",
          "x-forwarded-host": "evil.test",
        },
      },
    );

    expect(getPublicOrigin(request)).toBe("https://winwith.conquerorapp.com");
  });
});

describe("requestWithPublicOrigin", () => {
  it("rewrites the request URL origin while preserving path and query", async () => {
    const request = new Request("http://localhost:3102/mcp?x=1", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-forwarded-proto": "https",
        "x-forwarded-host": "scenario-tools.trycloudflare.com",
      },
      body: JSON.stringify({ method: "initialize" }),
    });

    const publicRequest = requestWithPublicOrigin(request);

    expect(publicRequest.url).toBe(
      "https://scenario-tools.trycloudflare.com/mcp?x=1",
    );
    expect(publicRequest.method).toBe("POST");
    await expect(publicRequest.json()).resolves.toEqual({
      method: "initialize",
    });
  });
});

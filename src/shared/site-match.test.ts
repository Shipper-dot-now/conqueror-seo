import { describe, expect, it } from "vitest";
import { isSameSite, siteHost } from "./site-match";

/**
 * This decides what a picker opens with, so a false match is a user connecting
 * the wrong property because we had already chosen it for them. The edges are
 * the point: the three shapes a site arrives in, and the ambiguous cases where
 * the honest answer is "you pick".
 */

describe("siteHost", () => {
  it("reads all three shapes a site arrives in", () => {
    // A Search Console domain property, a URL-prefix property, and a domain as
    // typed into project settings.
    expect(siteHost("sc-domain:example.com")).toBe("example.com");
    expect(siteHost("https://www.example.com/")).toBe("example.com");
    expect(siteHost("  Example.COM ")).toBe("example.com");
  });

  it("treats www as the same site", () => {
    expect(siteHost("https://www.example.com")).toBe("example.com");
  });

  it("keeps a subdomain that is not www", () => {
    expect(siteHost("https://blog.example.com")).toBe("blog.example.com");
  });

  it("drops the trailing dot of a fully-qualified name", () => {
    expect(siteHost("https://example.com./")).toBe("example.com");
  });

  it("gives up on anything that is not a site", () => {
    // A hostless value must never match another hostless value, or every
    // project with a blank domain would pre-select every property.
    for (const value of [null, undefined, "", "   ", "localhost", "not a host"])
      expect(siteHost(value)).toBeNull();
  });
});

describe("isSameSite", () => {
  it("matches across the shapes", () => {
    expect(isSameSite("sc-domain:example.com", "example.com")).toBe(true);
    expect(isSameSite("https://www.example.com/", "example.com")).toBe(true);
  });

  it("does not match a subdomain to its parent", () => {
    // A domain property covers its subdomains, but covering is not being: a
    // project about the blog must not silently be pointed at the whole site.
    expect(isSameSite("sc-domain:example.com", "blog.example.com")).toBe(false);
    expect(isSameSite("https://blog.example.com", "example.com")).toBe(false);
  });

  it("does not match a lookalike domain", () => {
    expect(isSameSite("https://example.com.evil.com", "example.com")).toBe(
      false,
    );
    expect(isSameSite("https://notexample.com", "example.com")).toBe(false);
  });

  it("matches nothing when either side is unknown", () => {
    // The project with no domain set is the common case, and it must pre-select
    // nothing rather than everything.
    expect(isSameSite("sc-domain:example.com", null)).toBe(false);
    expect(isSameSite(null, "example.com")).toBe(false);
    expect(isSameSite(null, null)).toBe(false);
  });
});

import { describe, expect, it } from "vitest";
import { parseRobotsTxt } from "@/server/lib/audit/discovery";

describe("parseRobotsTxt", () => {
  const robots = parseRobotsTxt(
    "http://example.com",
    "User-agent: *\nDisallow: /private\nDisallow: /*?sort=\n\nUser-agent: OAI-SearchBot\nDisallow: /",
  );

  it("applies the rules across www and https, like the crawl does", () => {
    for (const origin of [
      "http://example.com",
      "https://example.com",
      "https://www.example.com",
    ]) {
      expect(robots.isAllowed(`${origin}/private/a`)).toBe(false);
      expect(robots.isAllowed(`${origin}/shop?sort=price`)).toBe(false);
      expect(robots.isAllowed(`${origin}/public`)).toBe(true);
    }
  });

  it("answers for a named crawler", () => {
    expect(robots.isAllowed("https://www.example.com/", "OAI-SearchBot")).toBe(
      false,
    );
    expect(robots.isAllowed("https://www.example.com/", "Bingbot")).toBe(true);
  });
});

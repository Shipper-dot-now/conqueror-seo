import { describe, expect, it } from "vitest";
import { parseRobotsTxt } from "@/server/lib/audit/discovery";
import {
  findBlockedCrawlers,
  findEmptyCrawl,
} from "@/server/lib/audit/issues/crawler-access";

const ORIGIN = "https://example.com";
const START = `${ORIGIN}/`;
const page = (path: string, statusCode = 200) => ({
  id: path,
  url: `${ORIGIN}${path}`,
  statusCode,
});

function check(
  robotsTxt: string | null,
  pages = [page("/"), page("/pricing")],
) {
  return findBlockedCrawlers({
    robots: parseRobotsTxt(ORIGIN, robotsTxt),
    startUrl: START,
    pages,
  });
}

describe("findBlockedCrawlers", () => {
  it("is silent with no robots.txt or an open one", () => {
    expect(check(null)).toEqual([]);
    expect(check("User-agent: *\nAllow: /")).toEqual([]);
  });

  it("names the answer crawler that is shut out", () => {
    const issues = check(
      "User-agent: OAI-SearchBot\nDisallow: /\n\nUser-agent: *\nAllow: /",
    );
    expect(issues.map((issue) => issue.pageUrl)).toEqual([
      START,
      `${ORIGIN}/pricing`,
    ]);
    expect(issues[0].issueType).toBe("answer-crawler-blocked");
    expect(issues[0].details).toEqual({ crawlers: ["OAI-SearchBot"] });
  });

  it("flags only the pages the rule covers", () => {
    const issues = check("User-agent: PerplexityBot\nDisallow: /pricing");
    expect(issues.map((issue) => issue.pageUrl)).toEqual([`${ORIGIN}/pricing`]);
  });

  it("does not flag blocked training crawlers", () => {
    expect(
      check(
        "User-agent: GPTBot\nUser-agent: ClaudeBot\nUser-agent: CCBot\nDisallow: /",
      ),
    ).toEqual([]);
  });

  it("checks the start URL even when no page was read", () => {
    const issues = check("User-agent: *\nDisallow: /", []);
    expect(issues).toHaveLength(1);
    expect(issues[0].pageId).toBeNull();
    expect(issues[0].pageUrl).toBe(START);
    expect(issues[0].details?.crawlers).toHaveLength(8);
  });

  it("respects a named group that lets a crawler back in", () => {
    const issues = check(
      "User-agent: *\nDisallow: /\n\nUser-agent: OAI-SearchBot\nAllow: /",
      [],
    );
    expect(issues[0].details?.crawlers).not.toContain("OAI-SearchBot");
    expect(issues[0].details?.crawlers).toContain("Googlebot");
  });

  it("skips pages that redirect or fail", () => {
    const issues = check("User-agent: Bingbot\nDisallow: /", [
      page("/", 301),
      page("/gone", 404),
      page("/home"),
    ]);
    expect(issues.map((issue) => issue.pageUrl)).toEqual([`${ORIGIN}/home`]);
  });
});

describe("findEmptyCrawl", () => {
  const empty = (
    robotsTxt: string | null,
    pages: Array<{ statusCode: number; redirectUrl?: string }> = [],
  ) =>
    findEmptyCrawl({
      robots: parseRobotsTxt(ORIGIN, robotsTxt),
      startUrl: START,
      pages: pages.map(({ statusCode, redirectUrl }) => ({
        ...page("/", statusCode),
        redirectUrl: redirectUrl ?? null,
      })),
    });

  it("says robots.txt stopped the audit, even if named crawlers are let in", () => {
    const [issue] = empty(
      "User-agent: *\nDisallow: /\n\nUser-agent: Googlebot\nAllow: /",
    );
    expect(issue.issueType).toBe("no-pages-read");
    expect(issue.pageUrl).toBe(START);
    expect(issue.details).toEqual({ reason: "robots" });
  });

  it("says where the start URL redirects when that is another site", () => {
    const [issue] = empty(null, [
      { statusCode: 301, redirectUrl: "https://other.com/" },
    ]);
    expect(issue.details).toEqual({
      reason: "redirect",
      redirectUrl: "https://other.com/",
    });
  });

  it("follows redirects to the page robots.txt shuts, or off the site", () => {
    const hop = (path: string, redirectUrl: string) => ({
      ...page(path, 301),
      redirectUrl,
    });
    const reasonFor = (robotsTxt: string, pages: ReturnType<typeof hop>[]) =>
      findEmptyCrawl({
        robots: parseRobotsTxt(ORIGIN, robotsTxt),
        startUrl: START,
        pages,
      }).map((issue) => issue.details);

    const rule = "User-agent: *\nDisallow: /home";
    expect(reasonFor(rule, [hop("/", `${ORIGIN}/home`)])).toEqual([
      { reason: "robots" },
    ]);
    expect(
      reasonFor(rule, [
        hop("/", `${ORIGIN}/a`),
        hop("/a", "https://other.com/"),
      ]),
    ).toEqual([{ reason: "redirect", redirectUrl: "https://other.com/" }]);
    // A loop is already reported as redirect-loop.
    expect(
      reasonFor(rule, [hop("/", `${ORIGIN}/a`), hop("/a", START)]),
    ).toEqual([]);
  });

  it("says the site did not answer", () => {
    expect(empty(null, [{ statusCode: 0 }])[0].details).toEqual({
      reason: "unreachable",
    });
  });

  it("stays quiet when a page was read or already has its own issue", () => {
    expect(empty(null, [{ statusCode: 200 }])).toEqual([]);
    expect(empty(null, [{ statusCode: 403 }])).toEqual([]);
    expect(empty(null, [{ statusCode: 500 }])).toEqual([]);
  });
});

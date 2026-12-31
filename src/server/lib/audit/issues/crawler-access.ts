/**
 * Site-level access checks: could the audit read anything, and can the
 * crawlers behind search results and AI answers read these pages?
 *
 * Uses the robots.txt rules and page rows the crawl already has; no fetching.
 */
import type { RobotsResult } from "@/server/lib/audit/discovery";
import type { DetectedIssue } from "@/server/lib/audit/issues/page-reporters";
import { isSameOrigin } from "@/server/lib/audit/url-utils";

/**
 * Crawlers that fetch pages for search results and AI answers, the same list
 * as the seo-audit-fix skill. Training crawlers (GPTBot, ClaudeBot, CCBot) are
 * left out on purpose: blocking them is a normal choice.
 */
const ANSWER_CRAWLERS = [
  "Googlebot",
  "Bingbot",
  "OAI-SearchBot",
  "ChatGPT-User",
  "Claude-SearchBot",
  "Claude-User",
  "PerplexityBot",
  "Perplexity-User",
] as const;

interface AccessPage {
  id: string;
  url: string;
  statusCode: number;
}

/**
 * An audit that read nothing must say so, or an empty issue list looks like a
 * healthy site. Blocked pages, 4xx/5xx and redirect loops already have their
 * own issues.
 */
export function findEmptyCrawl(input: {
  robots: RobotsResult;
  startUrl: string;
  pages: Array<AccessPage & { redirectUrl: string | null }>;
}): DetectedIssue[] {
  const { robots, startUrl, pages } = input;
  const isExplained = pages.some(
    (page) =>
      (page.statusCode >= 200 && page.statusCode < 300) ||
      page.statusCode >= 400,
  );
  if (isExplained) return [];

  // Where the redirects lead out of what was crawled. Redirects that lead
  // nowhere new are a loop, which has its own issue.
  const crawled = new Set(pages.map((page) => page.url));
  const redirects = pages.flatMap((page) => page.redirectUrl ?? []);
  const exit = redirects.find((url) => !crawled.has(url));
  if (redirects.length > 0 && !exit) return [];

  const isShutByRobots =
    !robots.isAllowed(startUrl) ||
    (exit !== undefined &&
      isSameOrigin(exit, startUrl) &&
      !robots.isAllowed(exit));
  const details = isShutByRobots
    ? { reason: "robots" }
    : exit
      ? { reason: "redirect", redirectUrl: exit }
      : { reason: "unreachable" };
  return [
    {
      issueType: "no-pages-read",
      pageId: pages.find((page) => page.url === startUrl)?.id ?? null,
      pageUrl: startUrl,
      details,
    },
  ];
}

export function findBlockedCrawlers(input: {
  robots: RobotsResult;
  /** Normalized the same way as the page URLs. */
  startUrl: string;
  pages: AccessPage[];
}): DetectedIssue[] {
  const targets = new Map<string, string | null>([[input.startUrl, null]]);
  for (const page of input.pages) {
    if (page.statusCode >= 200 && page.statusCode < 300) {
      targets.set(page.url, page.id);
    } else if (page.url === input.startUrl) {
      targets.delete(page.url);
    }
  }

  const issues: DetectedIssue[] = [];
  for (const [url, pageId] of targets) {
    const crawlers = ANSWER_CRAWLERS.filter(
      (crawler) => !input.robots.isAllowed(url, crawler),
    );
    if (crawlers.length === 0) continue;
    issues.push({
      issueType: "answer-crawler-blocked",
      pageId,
      pageUrl: url,
      details: { crawlers },
    });
  }
  return issues;
}

import { normalizeDomain } from "@/types/schemas/domain";

type DetectedTarget = {
  type: "domain" | "keyword";
  value: string;
};

/**
 * Decide whether free-text input is a domain (e.g. "example.com") or a brand
 * keyword (e.g. "Example Brand"). Heuristic: no whitespace + contains a dot +
 * `normalizeDomain` produces a valid hostname.
 */
export function detectTarget(rawInput: string): DetectedTarget {
  const trimmed = rawInput.trim();
  const looksLikeDomain =
    trimmed.length > 0 && !/\s/.test(trimmed) && trimmed.includes(".");

  if (looksLikeDomain) {
    try {
      const hostname = normalizeDomain(trimmed);
      if (hostname.includes(".")) {
        return { type: "domain", value: hostname };
      }
    } catch {
      // Fall through to keyword.
    }
  }

  return { type: "keyword", value: trimmed };
}

function normalizeDomainForMatch(value: string): string {
  return value.replace(/^www\./i, "").toLowerCase();
}

/**
 * Whether a cited/mentioned domain belongs to the target site. Brand Lookup
 * targets a domain with include_subdomains, so the target's own pages can
 * surface under any subdomain (docs.acme.com for acme.com) — those must
 * match too.
 */
export function isTargetDomain(domain: string, targetDomain: string): boolean {
  const candidate = normalizeDomainForMatch(domain);
  const target = normalizeDomainForMatch(targetDomain);
  return candidate === target || candidate.endsWith(`.${target}`);
}

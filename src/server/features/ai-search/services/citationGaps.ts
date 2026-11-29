import { safeHostname } from "@/server/features/ai-search/safeUrl";
import { isTargetDomain } from "@/shared/targetDetection";
import type { BrandLookupResult } from "@/types/schemas/ai-search";

/**
 * A citation gap is a prompt from the Brand Lookup corpus where the brand is
 * mentioned in the AI answer but the target site does not appear among the
 * cited sources — a mention-without-citation. The mention search runs with
 * `search_filter: "include"`, so every sampled prompt already mentions the
 * brand; this module only decides who holds the citations.
 *
 * Deterministic, subdomain-aware domain matching lives here (not in the
 * agent's reasoning) because comparing domain strings across dozens of prompts
 * is exactly the kind of thing a model gets subtly wrong. The scheduled
 * citation recheck reuses the same matching to judge the after state.
 */

type CitationGap = BrandLookupResult["topQueries"][number];

function isPromptCitingDomain(
  prompt: Pick<CitationGap, "citedSources">,
  targetDomain: string,
): boolean {
  return prompt.citedSources.some((source) => {
    const domain = source.domain ?? safeHostname(source.url);
    return domain != null && isTargetDomain(domain, targetDomain);
  });
}

/** Prompts where the target site holds no citation, highest AI search volume first. */
export function computeCitationGaps(
  result: Pick<BrandLookupResult, "topQueries">,
  targetDomain: string,
): CitationGap[] {
  return result.topQueries
    .filter((prompt) => !isPromptCitingDomain(prompt, targetDomain))
    .toSorted((a, b) => (b.aiSearchVolume ?? -1) - (a.aiSearchVolume ?? -1));
}

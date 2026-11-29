import { waitUntil } from "cloudflare:workers";
import { z } from "zod";
import type { CustomerContext } from "@/server/lib/customer-context";
import { DomainService } from "@/server/features/domain/services/DomainService";
import {
  GscNotConnectedError,
  GscService,
  isExpectedGrantFailure,
} from "@/server/features/gsc/services/GscService";
import { resolveDateRange } from "@/server/features/gsc/searchAnalytics";
import { buildStrikingDistanceRows } from "@/server/features/gsc/searchPerformanceReport";
import { KeywordResearchRepository } from "@/server/features/keywords/repositories/KeywordResearchRepository";
import { RankTrackingRepository } from "@/server/features/rank-tracking/repositories/RankTrackingRepository";
import type { GscSearchAnalyticsRow } from "@/server/lib/gscClient";
import { buildCacheKey, getCached, setCached } from "@/server/lib/r2-cache";
import { resolveLabsMarket } from "@/shared/keyword-locations";

/**
 * Keywords to offer on the research page before the user types anything.
 *
 * Every source here is free: Search Console is first-party, tracked and saved
 * keywords are ours, and the domain's ranked keywords are read from cache only.
 * This runs on a page load, and a page load must never spend credits — the
 * paid lookup stays behind an explicit click (`canSuggestFromDomain`).
 */

export type KeywordSuggestionSource =
  | "search-console"
  | "tracked"
  | "saved"
  | "domain";

export type KeywordSuggestion = {
  keyword: string;
  locationCode: number;
  source: KeywordSuggestionSource;
  /** Where the site currently ranks, when the source knows. */
  position: number | null;
  /** Search Console impressions over the window, when the source knows. */
  impressions: number | null;
  searchVolume: number | null;
};

export type KeywordSuggestionsResult = {
  suggestions: KeywordSuggestion[];
  /**
   * Nothing free filled the list, but a ranked-keywords lookup for the domain
   * could. The UI offers it as a button so the spend follows a click.
   */
  canSuggestFromDomain: boolean;
  domain: string | null;
  /** The project's market, so the client can open a suggestion in it. */
  locationCode: number;
};

// What the page asks for, and what the client renders. The two must match: a
// target above the visible limit would offer the paid domain lookup to fill
// rows that then get sliced away unseen.
const SUGGESTION_TARGET = 5;
// query x page fan-out needs plenty of rows to find the 5..20 band.
const GSC_FETCH_ROW_LIMIT = 1000;
// Enough candidates that dedupe and the client's already-searched filter still
// leave a full list.
const GSC_CANDIDATE_LIMIT = 12;
const REPORT_DATE_RANGE = "last_28_days" as const;
// GSC moves once a day and this runs on every visit to the research page, so
// re-asking per page load is pure latency.
const GSC_CANDIDATES_TTL_SECONDS = 6 * 60 * 60;

const gscCandidatesSchema = z.array(
  z.object({
    keyword: z.string(),
    position: z.number().nullable(),
    impressions: z.number().nullable(),
    // Position 5..20 — close enough to page one to be worth the work.
    strikingDistance: z.boolean(),
  }),
);

type GscCandidate = z.infer<typeof gscCandidatesSchema>[number];

/** Not connected, or a dead/denied grant: no suggestions from Search Console,
 *  which is a normal state, not a fault. */
function isExpectedConnectionFailure(error: unknown): boolean {
  return error instanceof GscNotConnectedError || isExpectedGrantFailure(error);
}

function dedupeByKeyword<T extends { keyword: string }>(items: T[]): T[] {
  const seen = new Set<string>();
  return items.filter((item) => {
    const key = item.keyword.trim().toLowerCase();
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/**
 * Two signals out of one fetch: the striking-distance rows first, then the
 * highest-impression queries for sites that have nothing in the 5..20 band.
 */
export function toGscCandidates(rows: GscSearchAnalyticsRow[]): GscCandidate[] {
  const striking = buildStrikingDistanceRows(rows, GSC_CANDIDATE_LIMIT).map(
    (row) => ({
      keyword: row.query,
      position: row.position,
      impressions: row.impressions,
      strikingDistance: true,
    }),
  );

  const totalsByQuery = new Map<
    string,
    { impressions: number; position: number }
  >();
  for (const row of rows) {
    const query = row.keys?.[0];
    if (!query) continue;
    const current = totalsByQuery.get(query);
    totalsByQuery.set(query, {
      impressions: (current?.impressions ?? 0) + row.impressions,
      // Rows are per page; the best-placed page is what the user sees ranked.
      position: Math.min(current?.position ?? row.position, row.position),
    });
  }
  const topByImpressions = Array.from(totalsByQuery, ([keyword, totals]) => ({
    keyword,
    position: totals.position,
    impressions: totals.impressions,
    strikingDistance: false,
  }))
    .toSorted((a, b) => b.impressions - a.impressions)
    .slice(0, GSC_CANDIDATE_LIMIT);

  return dedupeByKeyword([...striking, ...topByImpressions]);
}

async function getGscCandidates(input: {
  projectId: string;
  organizationId: string;
}): Promise<GscCandidate[]> {
  const { startDate, endDate } = resolveDateRange({
    dateRange: REPORT_DATE_RANGE,
  });
  const cacheKey = await buildCacheKey("keywords:suggestions:gsc", {
    organizationId: input.organizationId,
    projectId: input.projectId,
    startDate,
    endDate,
  });
  const cached = gscCandidatesSchema.safeParse(await getCached(cacheKey));
  if (cached.success) return cached.data;

  let candidates: GscCandidate[];
  try {
    const performance = await GscService.getPerformance({
      projectId: input.projectId,
      startDate,
      endDate,
      dimensions: ["query", "page"],
      rowLimit: GSC_FETCH_ROW_LIMIT,
    });
    candidates = toGscCandidates(performance.rows);
  } catch (error) {
    // Suggestions are an offer, not the page. A Search Console outage or rate
    // limit costs this one source; the project's own keywords still fill the
    // list, which throwing here would throw away along with them.
    if (!isExpectedConnectionFailure(error)) {
      console.error("keywords.suggestions.gsc.fetch failed:", error);
    }
    return [];
  }

  if (candidates.length > 0) {
    // waitUntil, not void: workerd cancels unregistered pending I/O once the
    // response is sent, so a fire-and-forget put never persists the cache.
    waitUntil(
      setCached(cacheKey, candidates, GSC_CANDIDATES_TTL_SECONDS).catch(
        (error) => {
          console.error("keywords.suggestions.gsc.cache-write failed:", error);
        },
      ),
    );
  }

  return candidates;
}

async function getKeywordSuggestions(
  input: {
    projectId: string;
    domain: string | null;
    locationCode: number;
    languageCode: string;
  },
  billingCustomer: CustomerContext,
): Promise<KeywordSuggestionsResult> {
  const { organizationId } = billingCustomer;
  const [gscCandidates, tracked, saved] = await Promise.all([
    getGscCandidates({ projectId: input.projectId, organizationId }),
    RankTrackingRepository.listProjectKeywordsByVolume({
      projectId: input.projectId,
      limit: SUGGESTION_TARGET * 2,
    }),
    KeywordResearchRepository.listSavedKeywordsByVolume({
      projectId: input.projectId,
      limit: SUGGESTION_TARGET * 2,
    }),
  ]);

  const fromGsc = (candidate: GscCandidate): KeywordSuggestion => ({
    keyword: candidate.keyword,
    // GSC is not location-scoped here, so these open in the project's market.
    locationCode: input.locationCode,
    source: "search-console",
    position: candidate.position,
    impressions: candidate.impressions,
    searchVolume: null,
  });

  // Order is the priority: what the site nearly ranks for beats what it already
  // gets impressions on, which beats what the user only declared an interest in.
  const candidates: KeywordSuggestion[] = [
    ...gscCandidates.filter((row) => row.strikingDistance).map(fromGsc),
    ...gscCandidates.filter((row) => !row.strikingDistance).map(fromGsc),
    ...tracked.map((row) => ({
      keyword: row.keyword,
      locationCode: row.locationCode,
      source: "tracked" as const,
      position: null,
      impressions: null,
      searchVolume: row.searchVolume,
    })),
    ...saved.map((row) => ({
      keyword: row.keyword,
      locationCode: row.locationCode,
      source: "saved" as const,
      position: null,
      impressions: null,
      searchVolume: row.searchVolume,
    })),
  ];

  let suggestions = dedupeByKeyword(candidates).slice(0, SUGGESTION_TARGET);

  // Last free source: whatever an earlier ranked-keywords lookup left behind.
  // The market must be resolved the same way the paying path resolves it
  // (serverFunctions/domain.ts), or the keys never meet and the cache is dead.
  let domainCacheWarm = false;
  if (suggestions.length < SUGGESTION_TARGET && input.domain) {
    const cachedDomainKeywords = await DomainService.getCachedSuggestedKeywords(
      {
        domain: input.domain,
        ...resolveLabsMarket({}, input),
        organizationId,
        projectId: input.projectId,
      },
    );
    domainCacheWarm = cachedDomainKeywords !== null;
    if (cachedDomainKeywords) {
      suggestions = dedupeByKeyword([
        ...suggestions,
        ...cachedDomainKeywords.map((row) => ({
          keyword: row.keyword,
          locationCode: input.locationCode,
          source: "domain" as const,
          position: row.position,
          impressions: null,
          searchVolume: row.searchVolume,
        })),
      ]).slice(0, SUGGESTION_TARGET);
    }
  }

  return {
    suggestions,
    // A warm cache has already given everything it has, so re-offering the
    // lookup would just re-read it. No market gate: the paying path resolves an
    // unserved market to a served one rather than failing.
    canSuggestFromDomain:
      suggestions.length < SUGGESTION_TARGET &&
      Boolean(input.domain) &&
      !domainCacheWarm,
    domain: input.domain,
    locationCode: input.locationCode,
  };
}

export { getKeywordSuggestions };

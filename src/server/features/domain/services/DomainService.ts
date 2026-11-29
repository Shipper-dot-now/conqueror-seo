import { waitUntil } from "cloudflare:workers";
import { buildCacheKey, getCached, setCached } from "@/server/lib/r2-cache";
import { z } from "zod";
import type { CustomerContext } from "@/server/lib/customer-context";
import { createDataforseoClient } from "@/server/lib/dataforseo";
import { normalizeDomainInput } from "@/server/lib/domainUtils";
import { mapKeywordItem } from "@/server/features/domain/services/domainKeywordMapper";
import { getKeywordsPage } from "@/server/features/domain/services/domainKeywordsPage";
import { getPagesPage } from "@/server/features/domain/services/domainPagesPage";

// Lets a caller attribute spend to its own feature (e.g. onboarding). Applied
// to the DataForSEO call, not the cache key, so cached results are shared
// across callers.
type MeteringOverrides = {};

/** Domain overview data is refreshed every 12 hours. */
const DOMAIN_OVERVIEW_TTL_SECONDS = 12 * 60 * 60;

const domainOverviewResultSchema = z.object({
  domain: z.string(),
  organicTraffic: z.number().nullable(),
  organicKeywords: z.number().nullable(),
  backlinks: z.number().nullable(),
  referringDomains: z.number().nullable(),
  hasData: z.boolean(),
  fetchedAt: z.string(),
});

type DomainOverviewResult = z.infer<typeof domainOverviewResultSchema>;

async function getOverview(
  input: {
    projectId: string;
    domain: string;
    includeSubdomains: boolean;
    locationCode: number;
    languageCode: string;
  },
  billingCustomer: CustomerContext,
  metering: MeteringOverrides = {},
): Promise<DomainOverviewResult> {
  const domain = normalizeDomainInput(input.domain, input.includeSubdomains);

  const cacheKey = await buildCacheKey("domain:overview", {
    organizationId: billingCustomer.organizationId,
    projectId: input.projectId,
    domain,
    includeSubdomains: input.includeSubdomains,
    locationCode: input.locationCode,
    languageCode: input.languageCode,
  });

  const cachedRaw = await getCached(cacheKey);
  const cached = domainOverviewResultSchema.safeParse(cachedRaw);
  if (cached.success && cached.data.hasData) {
    return cached.data;
  }

  const nowIso = new Date().toISOString();
  const dataforseo = createDataforseoClient(billingCustomer);

  const metricsResponse = await dataforseo.domain.rankOverview({
    target: domain,
    locationCode: input.locationCode,
    languageCode: input.languageCode,
    ...metering,
  });

  const metrics = metricsResponse[0];

  const organicTraffic =
    metrics?.metrics?.organic?.etv != null
      ? Math.round(metrics.metrics.organic.etv)
      : null;
  const organicKeywords =
    metrics?.metrics?.organic?.count != null
      ? Math.round(metrics.metrics.organic.count)
      : null;

  const result: DomainOverviewResult = {
    domain,
    organicTraffic,
    organicKeywords,
    backlinks: null,
    referringDomains: null,
    hasData: organicKeywords != null && organicKeywords > 0,
    fetchedAt: nowIso,
  };

  if (result.hasData) {
    // waitUntil, not void: workerd cancels unregistered pending I/O once the
    // response is sent, so a fire-and-forget put never persists the cache.
    waitUntil(
      setCached(cacheKey, result, DOMAIN_OVERVIEW_TTL_SECONDS).catch(
        (error) => {
          console.error("domain.overview.cache-write failed:", error);
        },
      ),
    );
  }

  return result;
}

const suggestedKeywordsSchema = z.array(
  z.object({
    keyword: z.string(),
    position: z.number().nullable(),
    searchVolume: z.number().nullable(),
    traffic: z.number().nullable(),
    cpc: z.number().nullable(),
    keywordDifficulty: z.number().nullable(),
    // Optional: entries cached before intent was kept still parse.
    intent: z.string().nullable().optional(),
  }),
);

type SuggestedKeyword = z.infer<typeof suggestedKeywordsSchema>[number];

type SuggestedKeywordsMarket = {
  domain: string;
  locationCode: number;
  languageCode: string;
  organizationId: string;
  projectId: string;
};

function suggestedKeywordsCacheKey(input: SuggestedKeywordsMarket) {
  return buildCacheKey("domain:keyword-suggestions", {
    organizationId: input.organizationId,
    projectId: input.projectId,
    domain: normalizeDomainInput(input.domain, true),
    locationCode: input.locationCode,
    languageCode: input.languageCode,
  });
}

/**
 * What an earlier suggestion fetch left in the cache, or null on a miss. Never
 * calls DataForSEO, so a caller that must not spend — anything running off a
 * page load rather than a click — can still read ranked keywords.
 */
async function getCachedSuggestedKeywords(
  input: SuggestedKeywordsMarket,
): Promise<SuggestedKeyword[] | null> {
  const cached = suggestedKeywordsSchema.safeParse(
    await getCached(await suggestedKeywordsCacheKey(input)),
  );
  return cached.success && cached.data.length > 0 ? cached.data : null;
}

async function getSuggestedKeywords(
  input: {
    domain: string;
    locationCode: number;
    languageCode: string;
    organizationId: string;
    projectId: string;
  },
  billingCustomer: CustomerContext,
  metering: MeteringOverrides = {},
): Promise<SuggestedKeyword[]> {
  const domain = normalizeDomainInput(input.domain, true);
  // The billing customer owns the spend, so it owns the cache namespace too.
  const market = { ...input, organizationId: billingCustomer.organizationId };

  const cached = await getCachedSuggestedKeywords(market);
  if (cached) return cached;

  const cacheKey = await suggestedKeywordsCacheKey(market);
  const dataforseo = createDataforseoClient(billingCustomer);

  const rankedKeywordsResponse = await dataforseo.domain.rankedKeywords({
    target: domain,
    locationCode: input.locationCode,
    languageCode: input.languageCode,
    limit: 100,
    orderBy: ["ranked_serp_element.serp_item.etv,desc"],
    ...metering,
  });

  const keywords = rankedKeywordsResponse.items
    .map((item) => mapKeywordItem(item))
    .filter(
      (item): item is NonNullable<ReturnType<typeof mapKeywordItem>> =>
        item != null,
    )
    .map((item) => ({
      keyword: item.keyword,
      position: item.position,
      searchVolume: item.searchVolume,
      traffic: item.traffic,
      cpc: item.cpc,
      keywordDifficulty: item.keywordDifficulty,
      intent: item.intent,
    }));

  if (keywords.length > 0) {
    waitUntil(
      setCached(cacheKey, keywords, DOMAIN_OVERVIEW_TTL_SECONDS).catch(
        (error) => {
          console.error(
            "domain.keyword-suggestions.cache-write failed:",
            error,
          );
        },
      ),
    );
  }

  return keywords;
}

export const DomainService = {
  getOverview,
  getSuggestedKeywords,
  getCachedSuggestedKeywords,
  getKeywordsPage,
  getPagesPage,
} as const;

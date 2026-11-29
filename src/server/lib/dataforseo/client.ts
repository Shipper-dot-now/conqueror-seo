import type { CustomerContext } from "@/server/lib/customer-context";
import {
  loadDataforseoSections,
  type DataforseoSections,
} from "@/server/lib/dataforseo/load-sections";
import {
  DataforseoChargedTaskError,
  type DataforseoApiResponse,
} from "@/server/lib/dataforseo/envelope";
import { AppError } from "@/server/lib/errors";

export { loadDataforseoSections, type DataforseoSections };

/**
 * Wraps a section fetcher so each entry on the client is
 * `call(customer, (s) => s.fetchX)`, which returns a function with the
 * fetcher's own input type and resolves to its unwrapped `.data`. The picker
 * indirection (rather than the fetcher itself) keeps the section modules behind
 * loadDataforseoSections, out of the worker's eager startup graph.
 *
 * Every call runs on the operator's `DATAFORSEO_API_KEY`. `customer` scopes the
 * call to the caller's organization and is kept on the signature so call sites
 * stay explicit about who a request is made for.
 */
function call<I, T>(
  _customer: CustomerContext,
  pick: (
    sections: DataforseoSections,
  ) => (input: I) => Promise<DataforseoApiResponse<T>>,
): (input: I) => Promise<T> {
  return (input) =>
    runDataforseoCall(async () => pick(await loadDataforseoSections())(input));
}

export function createDataforseoClient(customer: CustomerContext) {
  return {
    business: {
      businessListings: call(customer, (s) => s.fetchBusinessListingsSearch),
      questionsAnswers: call(customer, (s) => s.fetchQuestionsAnswers),
    },
    backlinks: {
      summary: call(customer, (s) => s.fetchBacklinksSummary),
      rows: call(customer, (s) => s.fetchBacklinksRows),
      referringDomains: call(customer, (s) => s.fetchReferringDomains),
      domainPages: call(customer, (s) => s.fetchDomainPagesSummary),
      history: call(customer, (s) => s.fetchBacklinksHistory),
    },
    keywords: {
      related: call(customer, (s) => s.fetchRelatedKeywords),
      suggestions: call(customer, (s) => s.fetchKeywordSuggestions),
      ideas: call(customer, (s) => s.fetchKeywordIdeas),
      // Google Ads endpoints for countries Labs doesn't support.
      adsIdeas: call(customer, (s) => s.fetchAdsKeywordIdeas),
      adsSearchVolume: call(customer, (s) => s.fetchAdsSearchVolume),
    },
    domain: {
      rankOverview: call(customer, (s) => s.fetchDomainRankOverview),
      rankedKeywords: call(customer, (s) => s.fetchRankedKeywords),
      relevantPages: call(customer, (s) => s.fetchRelevantPages),
    },
    serp: {
      live: call(customer, (s) => s.fetchLiveSerp),
      rankCheck: call(customer, (s) => s.fetchRankCheckSerp),
      // Posts up to 100 queued rank check tasks (DataForSEO bills task_post
      // at post time, collection is free).
      rankCheckTaskPost: call(customer, (s) => s.postRankCheckTasks),
      local: call(customer, (s) => s.fetchLocalSerp),
    },
    labs: {
      keywordOverview: call(customer, (s) => s.fetchKeywordOverview),
      serpCompetitors: call(customer, (s) => s.fetchSerpCompetitors),
    },
    lighthouse: {
      live: call(customer, (s) => s.fetchLighthouseResult),
    },
    aiSearch: {
      mentionsSearch: call(customer, (s) => s.fetchLlmMentionsSearch),
      aggregatedMetrics: call(customer, (s) => s.fetchLlmAggregatedMetrics),
      topPages: call(customer, (s) => s.fetchLlmTopPages),
      crossAggregatedMetrics: call(
        customer,
        (s) => s.fetchLlmCrossAggregatedMetrics,
      ),
      llmResponse: call(customer, (s) => s.fetchLlmResponse),
    },
  } as const;
}

async function runDataforseoCall<T>(
  execute: () => Promise<DataforseoApiResponse<T>>,
): Promise<T> {
  try {
    const result = await execute();
    return result.data;
  } catch (error) {
    // A malformed request (DataForSEO "Invalid Field: ...") is a caller
    // error, not an outage: surface it as a non-reportable VALIDATION_ERROR.
    if (error instanceof DataforseoChargedTaskError && error.isInvalidField) {
      throw new AppError("VALIDATION_ERROR", error.message);
    }
    throw error;
  }
}

import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getPerformance: vi.fn(),
  listProjectKeywordsByVolume: vi.fn(),
  listSavedKeywordsByVolume: vi.fn(),
  getCachedSuggestedKeywords: vi.fn(),
  getCached: vi.fn(),
  setCached: vi.fn(),
}));

vi.mock("cloudflare:workers", () => ({
  env: {},
  waitUntil: (promise: Promise<unknown>) => promise,
}));

class GscNotConnectedError extends Error {}

vi.mock("@/server/features/gsc/services/GscService", () => ({
  GscService: { getPerformance: mocks.getPerformance },
  GscNotConnectedError,
  isExpectedGrantFailure: () => false,
}));

vi.mock("@/server/features/domain/services/DomainService", () => ({
  DomainService: {
    getCachedSuggestedKeywords: mocks.getCachedSuggestedKeywords,
  },
}));

vi.mock(
  "@/server/features/keywords/repositories/KeywordResearchRepository",
  () => ({
    KeywordResearchRepository: {
      listSavedKeywordsByVolume: mocks.listSavedKeywordsByVolume,
    },
  }),
);

vi.mock(
  "@/server/features/rank-tracking/repositories/RankTrackingRepository",
  () => ({
    RankTrackingRepository: {
      listProjectKeywordsByVolume: mocks.listProjectKeywordsByVolume,
    },
  }),
);

vi.mock("@/server/lib/r2-cache", () => ({
  buildCacheKey: async (prefix: string) => prefix,
  getCached: mocks.getCached,
  setCached: mocks.setCached,
}));

const project = {
  projectId: "project_1",
  domain: "example.com",
  locationCode: 2840,
  languageCode: "en",
};
// 2840 (US) is a Labs location, which is what serves ranked keywords.
const billingCustomer = {
  organizationId: "org_1",
  userId: "user_1",
  userEmail: "owner@example.com",
};

/** One GSC row: query x page, with the position that decides the band. */
function gscRow(query: string, position: number, impressions: number) {
  return {
    keys: [query, `https://example.com/${query.replace(/\s+/g, "-")}`],
    clicks: 0,
    impressions,
    ctr: 0,
    position,
  };
}

async function importSuggestions() {
  return import("./suggestions");
}

describe("keyword suggestions", () => {
  beforeEach(() => {
    vi.resetModules();
    for (const mock of Object.values(mocks)) mock.mockReset();
    mocks.getCached.mockResolvedValue(null);
    mocks.setCached.mockResolvedValue(undefined);
    mocks.listProjectKeywordsByVolume.mockResolvedValue([]);
    mocks.listSavedKeywordsByVolume.mockResolvedValue([]);
    mocks.getCachedSuggestedKeywords.mockResolvedValue(null);
    mocks.getPerformance.mockRejectedValue(new GscNotConnectedError());
  });

  it("puts striking-distance queries ahead of high-impression ones", async () => {
    mocks.getPerformance.mockResolvedValue({
      siteUrl: "https://example.com",
      rows: [
        // Page one already: high impressions, but not worth a rewrite.
        gscRow("brand name", 1.2, 9000),
        // The 5..20 band, in impression order.
        gscRow("espresso machine reviews", 8.4, 400),
        gscRow("best espresso machine", 6.1, 900),
      ],
    });
    const { getKeywordSuggestions } = await importSuggestions();

    const result = await getKeywordSuggestions(project, billingCustomer);

    expect(result.suggestions.map((row) => row.keyword)).toEqual([
      "best espresso machine",
      "espresso machine reviews",
      "brand name",
    ]);
    expect(result.suggestions[0]).toMatchObject({
      source: "search-console",
      position: 6.1,
      impressions: 900,
      locationCode: 2840,
    });
  });

  it("falls back through tracked and saved keywords, without duplicates", async () => {
    mocks.getPerformance.mockResolvedValue({
      siteUrl: "https://example.com",
      rows: [gscRow("best espresso machine", 7, 900)],
    });
    mocks.listProjectKeywordsByVolume.mockResolvedValue([
      { keyword: "burr grinder", searchVolume: 5000, locationCode: 2826 },
      // Already offered by Search Console — must not appear twice.
      {
        keyword: "Best Espresso Machine",
        searchVolume: 12000,
        locationCode: 2840,
      },
    ]);
    mocks.listSavedKeywordsByVolume.mockResolvedValue([
      { keyword: "milk frother", searchVolume: 800, locationCode: 2840 },
    ]);
    const { getKeywordSuggestions } = await importSuggestions();

    const result = await getKeywordSuggestions(project, billingCustomer);

    expect(result.suggestions).toEqual([
      {
        keyword: "best espresso machine",
        locationCode: 2840,
        source: "search-console",
        position: 7,
        impressions: 900,
        searchVolume: null,
      },
      {
        keyword: "burr grinder",
        // Tracked keywords open in the market they are tracked in.
        locationCode: 2826,
        source: "tracked",
        position: null,
        impressions: null,
        searchVolume: 5000,
      },
      {
        keyword: "milk frother",
        locationCode: 2840,
        source: "saved",
        position: null,
        impressions: null,
        searchVolume: 800,
      },
    ]);
  });

  it("reads the domain's ranked keywords from cache when the free sources run dry", async () => {
    mocks.getCachedSuggestedKeywords.mockResolvedValue([
      {
        keyword: "espresso machine",
        position: 14,
        searchVolume: 40000,
        traffic: 10,
        cpc: 1.1,
        keywordDifficulty: 60,
      },
    ]);
    const { getKeywordSuggestions } = await importSuggestions();

    const result = await getKeywordSuggestions(project, billingCustomer);

    expect(result.suggestions).toEqual([
      {
        keyword: "espresso machine",
        locationCode: 2840,
        source: "domain",
        position: 14,
        impressions: null,
        searchVolume: 40000,
      },
    ]);
    // The cache already gave everything it holds; asking again would only
    // re-read it, so the paid lookup is not offered.
    expect(result.canSuggestFromDomain).toBe(false);
  });

  it("offers the paid domain lookup only when nothing free filled the list", async () => {
    const { getKeywordSuggestions } = await importSuggestions();

    const result = await getKeywordSuggestions(project, billingCustomer);

    expect(result.suggestions).toEqual([]);
    expect(result.canSuggestFromDomain).toBe(true);
    expect(result.domain).toBe("example.com");
  });

  it("does not offer the paid lookup once the free sources fill the list", async () => {
    mocks.listSavedKeywordsByVolume.mockResolvedValue(
      ["one", "two", "three", "four", "five"].map((keyword) => ({
        keyword,
        searchVolume: 100,
        locationCode: 2840,
      })),
    );
    const { getKeywordSuggestions } = await importSuggestions();

    const result = await getKeywordSuggestions(project, billingCustomer);

    // A full list has no room for what the lookup would return, so charging
    // for it would buy the user nothing.
    expect(result.suggestions).toHaveLength(5);
    expect(result.canSuggestFromDomain).toBe(false);
  });

  it("reads the domain cache with the market the paying path writes under", async () => {
    const { getKeywordSuggestions } = await importSuggestions();

    // Vietnamese is not served for Germany, so the paid write resolves the
    // market to US/en; a raw-market read would look under a key nothing is
    // ever stored at, leaving the cache permanently cold.
    await getKeywordSuggestions(
      { ...project, locationCode: 2276, languageCode: "vi" },
      billingCustomer,
    );

    expect(mocks.getCachedSuggestedKeywords).toHaveBeenCalledWith(
      expect.objectContaining({ locationCode: 2840, languageCode: "en" }),
    );
  });

  it("keeps the other sources when Search Console fails outright", async () => {
    mocks.getPerformance.mockRejectedValue(new Error("GSC 429"));
    mocks.listSavedKeywordsByVolume.mockResolvedValue([
      { keyword: "milk frother", searchVolume: 800, locationCode: 2840 },
    ]);
    const { getKeywordSuggestions } = await importSuggestions();

    const result = await getKeywordSuggestions(project, billingCustomer);

    expect(result.suggestions.map((row) => row.keyword)).toEqual([
      "milk frother",
    ]);
  });

  it("has nothing to offer, and no lookup, for a project with no domain", async () => {
    const { getKeywordSuggestions } = await importSuggestions();

    const result = await getKeywordSuggestions(
      { ...project, domain: null },
      billingCustomer,
    );

    expect(result.suggestions).toEqual([]);
    expect(result.canSuggestFromDomain).toBe(false);
    expect(mocks.getCachedSuggestedKeywords).not.toHaveBeenCalled();
  });

  it("serves Search Console candidates from cache instead of re-fetching", async () => {
    mocks.getCached.mockResolvedValue([
      {
        keyword: "cached query",
        position: 9,
        impressions: 120,
        strikingDistance: true,
      },
    ]);
    const { getKeywordSuggestions } = await importSuggestions();

    const result = await getKeywordSuggestions(project, billingCustomer);

    expect(mocks.getPerformance).not.toHaveBeenCalled();
    expect(result.suggestions[0]).toMatchObject({
      keyword: "cached query",
      source: "search-console",
    });
  });

  it("sums impressions per query across pages and keeps the best position", async () => {
    const { toGscCandidates } = await importSuggestions();

    const candidates = toGscCandidates([
      {
        keys: ["seo tools", "https://example.com/a"],
        clicks: 0,
        impressions: 100,
        ctr: 0,
        position: 30,
      },
      {
        keys: ["seo tools", "https://example.com/b"],
        clicks: 0,
        impressions: 50,
        ctr: 0,
        position: 24,
      },
    ]);

    expect(candidates).toEqual([
      {
        keyword: "seo tools",
        position: 24,
        impressions: 150,
        strikingDistance: false,
      },
    ]);
  });
});

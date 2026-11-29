import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("cloudflare:workers", () => ({
  waitUntil: vi.fn(),
  env: {},
}));

// Mock every section module the client wraps so each call resolves to a
// controllable fixture without loading the DataForSEO SDK.
vi.mock("@/server/lib/dataforseo/labs", () => ({
  fetchRelatedKeywords: vi.fn(),
  fetchKeywordSuggestions: vi.fn(),
  fetchKeywordIdeas: vi.fn(),
  fetchDomainRankOverview: vi.fn(),
  fetchRankedKeywords: vi.fn(),
  fetchRelevantPages: vi.fn(),
  fetchKeywordOverview: vi.fn(),
  fetchSerpCompetitors: vi.fn(),
}));
vi.mock("@/server/lib/dataforseo/serp", () => ({
  fetchLiveSerp: vi.fn(),
  fetchRankCheckSerp: vi.fn(),
  postRankCheckTasks: vi.fn(),
  fetchLocalSerp: vi.fn(),
}));
vi.mock("@/server/lib/dataforseo/business", () => ({
  fetchBusinessListingsSearch: vi.fn(),
  fetchQuestionsAnswers: vi.fn(),
}));
vi.mock("@/server/lib/dataforseo/google-ads", () => ({
  fetchAdsKeywordIdeas: vi.fn(),
  fetchAdsSearchVolume: vi.fn(),
}));
vi.mock("@/server/lib/dataforseo/backlinks", () => ({
  fetchBacklinksSummary: vi.fn(),
  fetchBacklinksRows: vi.fn(),
  fetchReferringDomains: vi.fn(),
  fetchDomainPagesSummary: vi.fn(),
  fetchBacklinksHistory: vi.fn(),
}));
vi.mock("@/server/lib/dataforseo/lighthouse", () => ({
  fetchLighthouseResult: vi.fn(),
}));
vi.mock("@/server/lib/dataforseo/ai", () => ({
  fetchLlmMentionsSearch: vi.fn(),
  fetchLlmAggregatedMetrics: vi.fn(),
  fetchLlmTopPages: vi.fn(),
  fetchLlmCrossAggregatedMetrics: vi.fn(),
  fetchLlmResponse: vi.fn(),
}));

import { createDataforseoClient } from "@/server/lib/dataforseo/client";
import { DataforseoChargedTaskError } from "@/server/lib/dataforseo/envelope";
import { fetchBacklinksSummary } from "@/server/lib/dataforseo/backlinks";

const customer = {
  organizationId: "org_123",
  userId: "user_123",
  userEmail: "alice@example.com",
};

const billing = {
  path: ["v3", "backlinks", "summary", "live"],
  costUsd: 0.02,
  taskId: "task_1",
};

describe("createDataforseoClient", () => {
  beforeEach(() => {
    vi.mocked(fetchBacklinksSummary).mockReset();
  });

  it("unwraps the section fetcher's data", async () => {
    vi.mocked(fetchBacklinksSummary).mockResolvedValue({
      data: { backlinks: 42 },
      billing,
      // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- partial fixture of the summary payload
    } as never);

    const client = createDataforseoClient(customer);
    await expect(
      client.backlinks.summary({ target: "example.com" }),
    ).resolves.toEqual({ backlinks: 42 });
    expect(fetchBacklinksSummary).toHaveBeenCalledWith({
      target: "example.com",
    });
  });

  it("turns a malformed request into a validation error", async () => {
    vi.mocked(fetchBacklinksSummary).mockRejectedValue(
      new DataforseoChargedTaskError("Invalid Field: 'target'.", billing, true),
    );

    const client = createDataforseoClient(customer);
    await expect(
      client.backlinks.summary({ target: "example.com" }),
    ).rejects.toMatchObject({ code: "VALIDATION_ERROR" });
  });

  it("rethrows other failed tasks unchanged", async () => {
    const failure = new DataforseoChargedTaskError("Task failed", billing);
    vi.mocked(fetchBacklinksSummary).mockRejectedValue(failure);

    const client = createDataforseoClient(customer);
    await expect(
      client.backlinks.summary({ target: "example.com" }),
    ).rejects.toBe(failure);
  });
});

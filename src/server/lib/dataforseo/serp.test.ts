import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/server/lib/runtime-env", () => ({
  getOptionalEnvValue: vi.fn(async () => "test-api-key"),
  getRequiredEnvValue: vi.fn(async () => "test-api-key"),
}));

import {
  fetchLiveSerp,
  fetchRankCheckSerp,
  fetchRankCheckTaskResult,
  postRankCheckTasks,
} from "@/server/lib/dataforseo/serp";

function parseDataforseoRequestBody(init: RequestInit | undefined): unknown {
  const body = init?.body;
  if (typeof body !== "string") {
    throw new Error("Expected DataForSEO request body to be a string");
  }
  return JSON.parse(body) as unknown;
}

const RETIRED_SERP_PARAMS = [
  "stop_crawl_on_match",
  "target_search_mode",
  "find_targets_in",
  "ignore_targets_in",
];

function expectNoRetiredSerpParams(sent: unknown) {
  expect(Array.isArray(sent)).toBe(true);
  for (const task of Array.isArray(sent) ? sent : []) {
    for (const key of RETIRED_SERP_PARAMS) {
      expect(task).not.toHaveProperty(key);
    }
  }
}

function emptySerpResponse() {
  return Response.json({
    status_code: 20000,
    tasks: [
      {
        id: "task-live",
        status_code: 20000,
        cost: 0.002,
        path: ["v3", "serp", "google", "organic", "live", "advanced"],
        result: [{ items: [] }],
      },
    ],
  });
}

describe("retired DataForSEO SERP params", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("never sends them on a live rank check", async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValue(emptySerpResponse());
    vi.stubGlobal("fetch", fetchMock);

    await fetchRankCheckSerp({
      keyword: "alpha",
      keywordId: "kw-1",
      locationCode: 2840,
      languageCode: "en",
      device: "desktop",
      targetDomain: "example.com",
      depth: 20,
    });

    const sent = parseDataforseoRequestBody(fetchMock.mock.calls[0]?.[1]);
    expect(sent).toMatchObject([{ keyword: "alpha", depth: 20 }]);
    expectNoRetiredSerpParams(sent);
  });

  it("never sends them on a plain Google results lookup", async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValue(emptySerpResponse());
    vi.stubGlobal("fetch", fetchMock);

    await fetchLiveSerp({
      keyword: "alpha",
      locationCode: 2840,
      languageCode: "en",
    });

    const sent = parseDataforseoRequestBody(fetchMock.mock.calls[0]?.[1]);
    expect(sent).toMatchObject([{ keyword: "alpha", depth: 100 }]);
    expectNoRetiredSerpParams(sent);
  });
});

describe("rank check task queue", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("posts queued tasks, maps ids by tag, and sums cost over all entries", async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
      Response.json({
        status_code: 20000,
        tasks: [
          {
            id: "task-a",
            status_code: 20100,
            cost: 0.0006,
            data: { tag: "kw-1:desktop" },
          },
          {
            id: "task-b",
            status_code: 20100,
            cost: 0.0006,
            data: { tag: "kw-1:mobile" },
          },
          {
            id: "task-c",
            status_code: 40006,
            status_message: "Task Limit Exceeded",
            cost: 0.0006,
            data: { tag: "kw-2:desktop" },
          },
        ],
      }),
    );
    vi.stubGlobal("fetch", fetchMock);

    const result = await postRankCheckTasks({
      tasks: [
        { keyword: "alpha", keywordId: "kw-1", device: "desktop" },
        { keyword: "alpha", keywordId: "kw-1", device: "mobile" },
        { keyword: "beta", keywordId: "kw-2", device: "desktop" },
      ],
      locationCode: 2840,
      languageCode: "en",
      depth: 20,
    });

    expect(
      fetchMock.mock.calls.map(([url]) =>
        typeof url === "string" || url instanceof URL
          ? url.toString()
          : url.url,
      ),
    ).toEqual(["https://api.dataforseo.com/v3/serp/google/organic/task_post"]);

    // DataForSEO rejects tasks carrying its retired stop-at-target params,
    // including the `stop_crawl_on_match: null` the SDK adds on its own.
    const sent = parseDataforseoRequestBody(fetchMock.mock.calls[0]?.[1]);
    expect(sent).toMatchObject([
      { keyword: "alpha", device: "desktop", depth: 20 },
      { keyword: "alpha", device: "mobile", depth: 20 },
      { keyword: "beta", device: "desktop", depth: 20 },
    ]);
    expectNoRetiredSerpParams(sent);
    expect(result.data).toEqual([
      {
        keyword: "alpha",
        keywordId: "kw-1",
        device: "desktop",
        taskId: "task-a",
      },
      {
        keyword: "alpha",
        keywordId: "kw-1",
        device: "mobile",
        taskId: "task-b",
      },
    ]);
    // The rejected entry's cost is still metered: a charge is a charge.
    expect(result.billing.costUsd).toBeCloseTo(0.0018, 10);
    expect(result.billing.path).toEqual([
      "v3",
      "serp",
      "google",
      "organic",
      "task_post",
    ]);
  });

  it("reports a queued task still in progress as pending", async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
      Response.json({
        status_code: 20000,
        tasks: [{ id: "task-a", status_code: 40602 }],
      }),
    );
    vi.stubGlobal("fetch", fetchMock);

    const outcome = await fetchRankCheckTaskResult({
      taskId: "task-a",
      keywordId: "kw-1",
      keyword: "alpha",
      targetDomain: "example.com",
    });

    expect(outcome).toEqual({ status: "pending" });
  });

  it("parses a completed queued task into a rank check result", async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
      Response.json({
        status_code: 20000,
        tasks: [
          {
            id: "task-a",
            status_code: 20000,
            cost: 0,
            path: ["v3", "serp", "google", "organic", "task_get", "advanced"],
            result: [
              {
                items: [
                  {
                    type: "organic",
                    rank_group: 3,
                    rank_absolute: 4,
                    domain: "www.example.com",
                    url: "https://www.example.com/page",
                  },
                ],
              },
            ],
          },
        ],
      }),
    );
    vi.stubGlobal("fetch", fetchMock);

    const outcome = await fetchRankCheckTaskResult({
      taskId: "task-a",
      keywordId: "kw-1",
      keyword: "alpha",
      targetDomain: "example.com",
    });

    expect(outcome).toEqual({
      status: "completed",
      result: {
        keywordId: "kw-1",
        keyword: "alpha",
        position: 4,
        url: "https://www.example.com/page",
        serpFeatures: ["organic"],
      },
    });
  });
});

import { describe, expect, it, vi } from "vitest";
import { z } from "zod";
import {
  assertOk,
  DataforseoChargedTaskError,
  parseTaskItems,
} from "@/server/lib/dataforseo/envelope";
import { AppError } from "@/server/lib/errors";

const itemSchema = z.object({ keyword: z.string().optional() }).passthrough();

describe("parseTaskItems", () => {
  it("returns [] when the result items are null", () => {
    const task = { status_code: 20000, result: [{ items: null }] };
    expect(parseTaskItems("x", task, itemSchema)).toEqual([]);
  });

  it("returns [] when there is no result", () => {
    expect(parseTaskItems("x", { result: undefined }, itemSchema)).toEqual([]);
  });

  it("parses present items", () => {
    const task = { result: [{ items: [{ keyword: "seo" }] }] };
    expect(parseTaskItems("x", task, itemSchema)).toEqual([{ keyword: "seo" }]);
  });
});

describe("assertOk", () => {
  const okTask = {
    status_code: 20000,
    path: ["v3", "backlinks", "summary", "live"],
    cost: 0.1,
    result_count: 1,
    result: [],
  };

  it("returns the first task on success", () => {
    expect(assertOk({ status_code: 20000, tasks: [okTask] })).toBe(okTask);
  });

  it("reports a failed task as a rejection from the account's DataForSEO key", () => {
    const task = {
      status_code: 40000,
      status_message: "fail",
      path: ["v3", "backlinks", "summary", "live"],
      cost: 0.05,
      result_count: 0,
    };
    try {
      assertOk({ status_code: 20000, tasks: [task] });
      throw new Error("expected assertOk to throw");
    } catch (error) {
      expect(error).toBeInstanceOf(AppError);
      expect(error instanceof AppError ? error.code : null).toBe(
        "DATAFORSEO_REQUEST_REJECTED",
      );
    }
  });

  it("appends the echoed request value to opaque 'Invalid Field' failures", () => {
    const task = {
      status_code: 40501,
      status_message: "Invalid Field: 'target'.",
      path: ["v3", "dataforseo_labs", "google", "domain_rank_overview", "live"],
      cost: 0.02,
      result_count: 0,
      data: { target: "not a valid domain", language_code: "en" },
    };
    try {
      assertOk({ status_code: 20000, tasks: [task] });
      throw new Error("expected assertOk to throw");
    } catch (error) {
      expect(error).toBeInstanceOf(DataforseoChargedTaskError);
      if (error instanceof DataforseoChargedTaskError) {
        expect(error.message).toBe(
          `Invalid Field: 'target'. (sent target="not a valid domain")`,
        );
      }
    }
  });

  it("uses the classifier for non-charged (no-cost) failures", () => {
    const classify = vi.fn(
      () => new AppError("BACKLINKS_BILLING_ISSUE", "nope"),
    );
    const task = {
      status_code: 40200,
      status_message: "balance is too low",
    };
    expect(() =>
      assertOk(
        { status_code: 20000, tasks: [task] },
        { classify, classifyPath: "/v3/backlinks/summary/live" },
      ),
    ).toThrow("nope");
    expect(classify).toHaveBeenCalledWith(
      40200,
      "balance is too low",
      "/v3/backlinks/summary/live",
    );
  });

  it.each([
    [40200, "BACKLINKS_BILLING_ISSUE"],
    [40210, "BACKLINKS_BILLING_ISSUE"],
    [402, "BACKLINKS_BILLING_ISSUE"],
  ] as const)(
    "uses the classifier for account failure %s before charging billed task metadata",
    (status, code) => {
      const classify = vi.fn(
        () => new AppError(code, "Classified DataForSEO account failure"),
      );
      const task = {
        status_code: status,
        status_message: "Account balance is too low",
        path: ["v3", "backlinks", "summary", "live"],
        cost: 0.05,
        result_count: 0,
      };

      try {
        assertOk({ status_code: 20000, tasks: [task] }, { classify });
        throw new Error("expected assertOk to throw");
      } catch (error) {
        expect(error).not.toBeInstanceOf(DataforseoChargedTaskError);
        expect(error).toMatchObject({ code });
      }
      expect(classify).toHaveBeenCalledWith(
        status,
        "Account balance is too low",
        "/v3/backlinks/summary/live",
      );
    },
  );

  it("treats 40501 as an empty success when asked", () => {
    const task = {
      status_code: 40501,
      status_message: "No Search Results",
      path: ["v3", "serp", "google", "organic", "live", "advanced"],
      cost: 0.0,
    };
    expect(
      assertOk(
        { status_code: 20000, tasks: [task] },
        { treatNoResultsAsEmpty: true },
      ),
    ).toBe(task);
  });

  it("still surfaces a charged 40501 'Invalid Field' failure even with treatNoResultsAsEmpty", () => {
    // 40501 is not unique to no-results — it also covers validation rejections,
    // which are real charged failures we must not mask as empty results.
    const task = {
      status_code: 40501,
      status_message: "Invalid Field: 'categories'.",
      path: ["v3", "business_data", "business_listings", "search", "live"],
      cost: 0.02,
      result_count: 0,
      data: { categories: ["not_a_real_category"] },
    };
    try {
      assertOk(
        { status_code: 20000, tasks: [task] },
        { treatNoResultsAsEmpty: true },
      );
      throw new Error("expected assertOk to throw");
    } catch (error) {
      expect(error).toBeInstanceOf(DataforseoChargedTaskError);
      if (error instanceof DataforseoChargedTaskError) {
        expect(error.billing).toEqual({ path: task.path, costUsd: 0.02 });
      }
    }
  });
});

function thrown(run: () => unknown): unknown {
  try {
    run();
  } catch (error) {
    return error;
  }
  throw new Error("expected assertOk to throw");
}

describe("assertOk on a rejected DataForSEO request", () => {
  const failedTask = {
    status_code: 40100,
    status_message: "You can't use this API with your current plan.",
    path: ["v3", "dataforseo_labs", "google", "ranked_keywords", "live"],
    cost: 0,
    result_count: 0,
  };

  it("forwards DataForSEO's reason instead of a generic error", () => {
    const error = thrown(() =>
      assertOk({ status_code: 20000, tasks: [failedTask] }),
    );
    expect(error).toMatchObject({
      code: "DATAFORSEO_REQUEST_REJECTED",
      message:
        "Your DataForSEO account rejected the request: You can't use this API with your current plan.",
    });
  });

  it("forwards a top-level failure the same way", () => {
    const error = thrown(() =>
      assertOk({ status_code: 40100, status_message: "Blocked account." }),
    );
    expect(error).toMatchObject({ code: "DATAFORSEO_REQUEST_REJECTED" });
  });

  it("still lets the classifier name a known account failure first", () => {
    const classify = vi.fn(() => new AppError("BACKLINKS_NOT_ENABLED"));
    const error = thrown(() =>
      assertOk({ status_code: 20000, tasks: [failedTask] }, { classify }),
    );
    expect(error).toMatchObject({ code: "BACKLINKS_NOT_ENABLED" });
  });

  it("keeps a malformed request as our bug, not the account's", () => {
    const task = {
      ...failedTask,
      status_code: 40501,
      status_message: "Invalid Field: 'target'.",
    };
    expect(() => assertOk({ status_code: 20000, tasks: [task] })).toThrow(
      DataforseoChargedTaskError,
    );
  });
});

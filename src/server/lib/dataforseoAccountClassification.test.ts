import { describe, expect, it } from "vitest";
import { createDataforseoAccountClassifier } from "@/server/lib/dataforseoAccountClassification";

const onOwnKey = <T>(run: () => T): T => run();

const classify = createDataforseoAccountClassifier({
  pathPrefix: "/backlinks/",
  billingIssueCode: "BACKLINKS_BILLING_ISSUE",
  billingIssueMessage: "billing issue",
  notEnabledCode: "BACKLINKS_NOT_ENABLED",
  notEnabledMessage: "not enabled",
});

describe("createDataforseoAccountClassifier", () => {
  it("returns null when the path is outside the configured prefix", () => {
    expect(classify(402, "payment required", "/v3/serp/google/live")).toBe(
      null,
    );
  });

  it.each([40200, 40210, 402])(
    "translates billing status %s into the configured billing error code",
    (status) => {
      const err = classify(status, "", "/v3/backlinks/summary/live");
      expect(err?.code).toBe("BACKLINKS_BILLING_ISSUE");
    },
  );

  it.each([
    "insufficient funds",
    "payment required",
    "balance is too low",
    "problem billing",
    "account was not recharged",
  ])(
    "translates billing signal %s into the configured billing code",
    (message) => {
      const err = classify(undefined, message, "/v3/backlinks/summary/live");
      expect(err?.code).toBe("BACKLINKS_BILLING_ISSUE");
    },
  );

  // An org's own DataForSEO account may not have Backlinks — it's a separate
  // subscription there, unlike on a shared deployment-wide account.
  it.each([40204, 403])(
    "translates access status %s into the not-enabled code on an org's own key",
    (status) => {
      const err = onOwnKey(() =>
        classify(status, "", "/v3/backlinks/summary/live"),
      );
      expect(err?.code).toBe("BACKLINKS_NOT_ENABLED");
    },
  );

  it("recognises DataForSEO's access-denied wording without a status", () => {
    const err = onOwnKey(() =>
      classify(
        undefined,
        "Access denied. Visit Plans and Subscriptions to activate your subscription and get access to this API",
        "/v3/backlinks/referring_domains/live",
      ),
    );
    expect(err?.code).toBe("BACKLINKS_NOT_ENABLED");
  });

  it("does not treat a passing mention of a plan as an access failure", () => {
    expect(
      onOwnKey(() =>
        classify(40501, "Invalid Field: 'plan'.", "/v3/backlinks/summary/live"),
      ),
    ).toBe(null);
  });

  it("returns null when neither status nor text matches", () => {
    expect(classify(500, "boom", "/v3/backlinks/summary/live")).toBe(null);
  });

  it("matches billing signals case-insensitively", () => {
    const err = classify(
      undefined,
      "INSUFFICIENT funds",
      "/v3/backlinks/summary/live",
    );
    expect(err?.code).toBe("BACKLINKS_BILLING_ISSUE");
  });
});

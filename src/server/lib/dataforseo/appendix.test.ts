import { describe, expect, it } from "vitest";
import { hasBacklinksSubscription } from "@/server/lib/dataforseo/appendix";

describe("hasBacklinksSubscription", () => {
  it("is true while the account has a subscription expiry date", () => {
    expect(
      hasBacklinksSubscription({
        backlinks_subscription_expiry_date: "2026-11-24 12:00:00 +00:00",
      }),
    ).toBe(true);
  });

  it("is false when DataForSEO reports no subscription", () => {
    // DataForSEO sends null, though the SDK types the field as string.
    expect(
      hasBacklinksSubscription({ backlinks_subscription_expiry_date: null }),
    ).toBe(false);
  });

  it("is unknown when the field is missing", () => {
    expect(hasBacklinksSubscription({})).toBe(null);
    expect(hasBacklinksSubscription(undefined)).toBe(null);
  });
});

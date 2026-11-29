import { beforeEach, describe, expect, it, vi } from "vitest";
import { ANALYTICS_SCOPE, SEARCH_CONSOLE_SCOPE } from "@/shared/gsc";

/**
 * Search Console and Analytics share one provider row, so "is there a row?" is
 * not the same question as "is this integration connected?". Someone who
 * approved only Search Console has a row Analytics must not claim: doing so
 * shows a property picker that can only ever 403, which reads to the user as
 * "Connection expired" on an integration they never connected.
 */

const rows = vi.hoisted(() => ({
  value: [] as Array<{ id: string; accountId: string; scope: string | null }>,
}));

vi.mock("cloudflare:workers", () => ({ env: {} }));
vi.mock("@/db", () => ({
  db: {
    select: () => ({ from: () => ({ where: async () => rows.value }) }),
  },
}));

describe("listGoogleGrantsWithScope", () => {
  beforeEach(() => {
    rows.value = [];
  });

  it("keeps only the accounts that authorized the scope", async () => {
    rows.value = [
      {
        id: "a",
        accountId: "sub-both",
        scope: `openid,${SEARCH_CONSOLE_SCOPE},${ANALYTICS_SCOPE}`,
      },
      {
        id: "b",
        accountId: "sub-gsc",
        scope: `openid,${SEARCH_CONSOLE_SCOPE}`,
      },
    ];
    const { listGoogleGrantsWithScope } = await import("./grants");

    const analytics = await listGoogleGrantsWithScope("u1", ANALYTICS_SCOPE);
    const searchConsole = await listGoogleGrantsWithScope(
      "u1",
      SEARCH_CONSOLE_SCOPE,
    );

    expect(analytics.map((g) => g.accountId)).toEqual(["sub-both"]);
    expect(searchConsole.map((g) => g.accountId)).toEqual([
      "sub-both",
      "sub-gsc",
    ]);
  });

  it("does not treat a Search Console grant as an Analytics one", async () => {
    rows.value = [
      {
        id: "a",
        accountId: "sub-gsc",
        scope: `openid,${SEARCH_CONSOLE_SCOPE}`,
      },
    ];
    const { hasGoogleGrantWithScope } = await import("./grants");

    await expect(hasGoogleGrantWithScope("u1", ANALYTICS_SCOPE)).resolves.toBe(
      false,
    );
  });

  it("reads space-delimited scopes too", async () => {
    // Google is not consistent about the delimiter it returns.
    rows.value = [
      {
        id: "a",
        accountId: "sub-a",
        scope: `openid ${ANALYTICS_SCOPE} profile`,
      },
    ];
    const { hasGoogleGrantWithScope } = await import("./grants");

    await expect(hasGoogleGrantWithScope("u1", ANALYTICS_SCOPE)).resolves.toBe(
      true,
    );
  });

  it("treats a grant with no recorded scope as granting nothing", async () => {
    rows.value = [{ id: "a", accountId: "sub-a", scope: null }];
    const { hasGoogleGrantWithScope } = await import("./grants");

    await expect(hasGoogleGrantWithScope("u1", ANALYTICS_SCOPE)).resolves.toBe(
      false,
    );
  });

  it("does not match a scope that merely contains the name", async () => {
    rows.value = [
      {
        id: "a",
        accountId: "sub-a",
        scope: "https://www.googleapis.com/auth/analytics.readonly.something",
      },
    ];
    const { hasGoogleGrantWithScope } = await import("./grants");

    await expect(hasGoogleGrantWithScope("u1", ANALYTICS_SCOPE)).resolves.toBe(
      false,
    );
  });
});

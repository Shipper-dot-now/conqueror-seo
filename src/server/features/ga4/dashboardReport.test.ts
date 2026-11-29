import { beforeEach, describe, expect, it, vi } from "vitest";
import type * as Ga4ServiceModule from "@/server/features/ga4/services/Ga4Service";

/**
 * The dashboard card renders whatever this returns, so the two failure shapes
 * matter as much as the happy path: a property with no traffic must read as
 * zeroes rather than an error, and a dead grant must read as "not connected"
 * so the card falls back to its connect state instead of showing a red box.
 */

type ReportCall = { projectId: string; startDate: string; endDate: string };

const mocks = vi.hoisted(() => ({
  getReport: vi.fn<(input: ReportCall) => Promise<unknown>>(),
}));

vi.mock("cloudflare:workers", () => ({ env: {} }));
vi.mock("@/server/features/ga4/services/Ga4Service", async () => {
  const actual = await vi.importActual<typeof Ga4ServiceModule>(
    "@/server/features/ga4/services/Ga4Service",
  );
  return {
    Ga4NotConnectedError: actual.Ga4NotConnectedError,
    Ga4Service: { getReport: mocks.getReport },
  };
});

function reportWith(metrics: number[]) {
  return {
    propertyDisplayName: "Acme",
    report: { rows: metrics.length ? [{ dimensions: [], metrics }] : [] },
  };
}

describe("getGa4DashboardReport", () => {
  beforeEach(() => {
    mocks.getReport.mockReset();
  });

  it("returns current and previous totals in metric order", async () => {
    mocks.getReport
      .mockResolvedValueOnce(reportWith([120, 90, 300, 0.62]))
      .mockResolvedValueOnce(reportWith([100, 80, 250, 0.5]));
    const { getGa4DashboardReport } = await import("./dashboardReport");

    const result = await getGa4DashboardReport("p1");

    expect(result).toMatchObject({
      connected: true,
      propertyDisplayName: "Acme",
      totals: {
        sessions: 120,
        totalUsers: 90,
        screenPageViews: 300,
        engagementRate: 0.62,
      },
      prevTotals: { sessions: 100, totalUsers: 80, screenPageViews: 250 },
    });
  });

  it("compares against the period before, not an overlapping one", async () => {
    mocks.getReport.mockResolvedValue(reportWith([1, 1, 1, 1]));
    const { getGa4DashboardReport } = await import("./dashboardReport");

    await getGa4DashboardReport("p1");

    const current = mocks.getReport.mock.calls[0][0];
    const previous = mocks.getReport.mock.calls[1][0];
    expect(previous.endDate < current.startDate).toBe(true);
  });

  it("reads a property with no traffic as zeroes", async () => {
    // GA4 returns no rows rather than a row of zeroes. That is an answer, not
    // a failure — a card showing an error here would be a lie.
    mocks.getReport.mockResolvedValue(reportWith([]));
    const { getGa4DashboardReport } = await import("./dashboardReport");

    const result = await getGa4DashboardReport("p1");

    expect(result).toMatchObject({
      connected: true,
      totals: { sessions: 0, totalUsers: 0 },
    });
  });

  it("reports not-connected when the project has no property", async () => {
    const { Ga4NotConnectedError } = await import("./services/Ga4Service");
    mocks.getReport.mockRejectedValue(new Ga4NotConnectedError("p1"));
    const { getGa4DashboardReport } = await import("./dashboardReport");

    await expect(getGa4DashboardReport("p1")).resolves.toEqual({
      connected: false,
    });
  });

  it("reports not-connected when Google denies the grant", async () => {
    const { Ga4ApiError } = await import("@/server/lib/ga4Client");
    mocks.getReport.mockRejectedValue(new Ga4ApiError(403, "denied"));
    const { getGa4DashboardReport } = await import("./dashboardReport");

    await expect(getGa4DashboardReport("p1")).resolves.toEqual({
      connected: false,
    });
  });

  it("propagates a real fault rather than hiding it as not-connected", async () => {
    // A 500 is our problem to see, not a prompt for the user to reconnect.
    const { Ga4ApiError } = await import("@/server/lib/ga4Client");
    mocks.getReport.mockRejectedValue(new Ga4ApiError(500, "boom"));
    const { getGa4DashboardReport } = await import("./dashboardReport");

    await expect(getGa4DashboardReport("p1")).rejects.toThrow("boom");
  });
});

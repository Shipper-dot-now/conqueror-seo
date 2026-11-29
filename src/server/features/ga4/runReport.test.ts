import { describe, expect, it } from "vitest";
import { buildRunReportRequest, resolveDateRange } from "./runReport";

const TODAY = new Date("2026-03-15T12:00:00.000Z");

describe("resolveDateRange", () => {
  it("ends convenience ranges before the processing lag", () => {
    // GA4 is still assembling the most recent day; ending there would show a
    // half-empty bucket the agent reads as a drop in traffic.
    const { endDate } = resolveDateRange({ dateRange: "last_7_days" }, TODAY);
    expect(endDate).toBe("2026-03-14");
  });

  it("defaults to the last 28 days", () => {
    expect(resolveDateRange({}, TODAY)).toEqual({
      startDate: "2026-02-14",
      endDate: "2026-03-14",
    });
  });

  it("subtracts calendar months, not fixed day counts", () => {
    expect(resolveDateRange({ dateRange: "last_3_months" }, TODAY)).toEqual({
      startDate: "2025-12-14",
      endDate: "2026-03-14",
    });
  });

  it("passes an explicit range through untouched", () => {
    // Unlike Search Console there is no 16-month floor to clamp to: retention
    // is a per-property setting, so the property decides how far back it goes.
    expect(
      resolveDateRange(
        { startDate: "2020-01-01", endDate: "2020-06-30" },
        TODAY,
      ),
    ).toEqual({ startDate: "2020-01-01", endDate: "2020-06-30" });
  });
});

describe("buildRunReportRequest", () => {
  it("defaults to sessions by landing page", () => {
    const request = buildRunReportRequest({ projectId: "p1" }, TODAY);
    expect(request.dimensions).toEqual(["landingPage"]);
    expect(request.metrics).toEqual(["sessions"]);
  });

  it("orders by the leading metric so the row cap keeps the rows that matter", () => {
    const request = buildRunReportRequest(
      { projectId: "p1", metrics: ["keyEvents", "sessions"] },
      TODAY,
    );
    expect(request.orderBys).toEqual([
      { metric: { metricName: "keyEvents" }, desc: true },
    ]);
  });

  it("filters to unpaid search when organicOnly is set", () => {
    const request = buildRunReportRequest(
      { projectId: "p1", organicOnly: true },
      TODAY,
    );
    expect(request.dimensionFilter).toEqual({
      filter: {
        fieldName: "sessionDefaultChannelGroup",
        stringFilter: { matchType: "EXACT", value: "Organic Search" },
      },
    });
  });

  it("leaves the report unfiltered by default", () => {
    const request = buildRunReportRequest({ projectId: "p1" }, TODAY);
    expect(request.dimensionFilter).toBeUndefined();
  });

  it("clamps the row limit to the context-window cap", () => {
    expect(
      buildRunReportRequest({ projectId: "p1", limit: 99_999 }, TODAY).limit,
    ).toBe(1000);
    expect(
      buildRunReportRequest({ projectId: "p1", limit: 10 }, TODAY).limit,
    ).toBe(10);
  });

  it("only sends an offset when paginating", () => {
    expect(
      buildRunReportRequest({ projectId: "p1" }, TODAY).offset,
    ).toBeUndefined();
    expect(
      buildRunReportRequest({ projectId: "p1", offset: 250 }, TODAY).offset,
    ).toBe(250);
  });
});

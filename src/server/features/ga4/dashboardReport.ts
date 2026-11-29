import {
  Ga4NotConnectedError,
  Ga4Service,
} from "@/server/features/ga4/services/Ga4Service";
import { resolveDateRange } from "@/server/features/ga4/runReport";
import { Ga4ApiError, Ga4TokenError } from "@/server/lib/ga4Client";

/**
 * The Analytics half of the dashboard: four headline numbers for the last 28
 * days, each against the 28 days before it.
 *
 * Deliberately narrower than the Search Console report — there is no Analytics
 * detail page to lead into yet, so the card is the whole story rather than a
 * teaser, and anything it cannot show on four tiles is not worth fetching.
 */

/** Metrics in the order the card renders them. */
const DASHBOARD_METRICS = [
  "sessions",
  "totalUsers",
  "screenPageViews",
  "engagementRate",
] as const;

type Ga4DashboardTotals = {
  sessions: number;
  totalUsers: number;
  screenPageViews: number;
  /** GA4 returns this as a 0..1 ratio, not a percentage. */
  engagementRate: number;
};

type Ga4DashboardReport =
  | { connected: false }
  | {
      connected: true;
      propertyDisplayName: string | null;
      totals: Ga4DashboardTotals;
      prevTotals: Ga4DashboardTotals;
    };

const EMPTY_TOTALS: Ga4DashboardTotals = {
  sessions: 0,
  totalUsers: 0,
  screenPageViews: 0,
  engagementRate: 0,
};

/**
 * The period of the same length ending the day before `startDate`, so the two
 * windows never overlap and a 28-day comparison really is 28 against 28.
 */
function formatUtcDate(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}

function previousPeriod(
  startDate: string,
  endDate: string,
): { startDate: string; endDate: string } {
  const dayMs = 24 * 60 * 60 * 1000;
  const start = Date.parse(`${startDate}T00:00:00Z`);
  const end = Date.parse(`${endDate}T00:00:00Z`);
  const lengthMs = Math.max(end - start, 0);
  const prevEnd = start - dayMs;
  const prevStart = prevEnd - lengthMs;
  return {
    startDate: formatUtcDate(prevStart),
    endDate: formatUtcDate(prevEnd),
  };
}

/**
 * Collapse a no-dimension report to its single row.
 *
 * GA4 returns one row when no dimensions are requested — but zero rows for a
 * property with no traffic in the window, which is a legitimate answer rather
 * than a failure, so it reads as zeroes.
 */
function totalsFromReport(metrics: number[] | undefined): Ga4DashboardTotals {
  if (!metrics) return EMPTY_TOTALS;
  const [
    sessions = 0,
    totalUsers = 0,
    screenPageViews = 0,
    engagementRate = 0,
  ] = metrics;
  return { sessions, totalUsers, screenPageViews, engagementRate };
}

/** Not connected, or a dead grant: the card falls back to its connect state.
 *  Other statuses (429, 5xx) are real faults and propagate. */
function isExpectedConnectionFailure(error: unknown): boolean {
  if (error instanceof Ga4NotConnectedError) return true;
  if (error instanceof Ga4TokenError) return true;
  return (
    error instanceof Ga4ApiError &&
    (error.status === 401 || error.status === 403)
  );
}

export async function getGa4DashboardReport(
  projectId: string,
): Promise<Ga4DashboardReport> {
  const { startDate, endDate } = resolveDateRange({
    dateRange: "last_28_days",
  });
  const prev = previousPeriod(startDate, endDate);

  try {
    const [current, previous] = await Promise.all([
      Ga4Service.getReport({
        projectId,
        startDate,
        endDate,
        metrics: [...DASHBOARD_METRICS],
      }),
      Ga4Service.getReport({
        projectId,
        startDate: prev.startDate,
        endDate: prev.endDate,
        metrics: [...DASHBOARD_METRICS],
      }),
    ]);

    return {
      connected: true,
      propertyDisplayName: current.propertyDisplayName,
      totals: totalsFromReport(current.report.rows[0]?.metrics),
      prevTotals: totalsFromReport(previous.report.rows[0]?.metrics),
    };
  } catch (error) {
    if (isExpectedConnectionFailure(error)) return { connected: false };
    throw error;
  }
}

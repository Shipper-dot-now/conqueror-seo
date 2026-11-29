import type { Ga4RunReportRequest } from "@/server/lib/ga4Client";

// Shared option sets — also drive the MCP tool Zod schemas so the two stay in
// sync. Deliberately a curated subset of GA4's very large catalogue: these are
// the fields an SEO conversation actually reaches for, and a short enum is what
// keeps the agent from inventing field names the API will reject.
export const GA4_DIMENSIONS = [
  "date",
  "landingPage",
  "pagePath",
  "sessionDefaultChannelGroup",
  "sessionSource",
  "sessionMedium",
  "eventName",
  "country",
  "deviceCategory",
] as const;

export const GA4_METRICS = [
  "sessions",
  "totalUsers",
  "newUsers",
  "screenPageViews",
  "keyEvents",
  "engagedSessions",
  "engagementRate",
  "averageSessionDuration",
  "bounceRate",
] as const;

export const GA4_DATE_RANGES = [
  "last_7_days",
  "last_28_days",
  "last_3_months",
  "last_6_months",
  "last_12_months",
] as const;

export const GA4_DEFAULT_ROW_LIMIT = 250;
// Capped well below GA4's 250k ceiling to protect the MCP context window. As
// with Search Console, fetched == returned so counts stay honest; the agent
// paginates with `offset` when it needs more.
export const GA4_MAX_ROW_LIMIT = 1000;
// GA4 processing trails roughly a day; default the end of convenience ranges
// before it so the last bucket is not a half-empty one the agent reads as a drop.
const GA4_DATA_LAG_DAYS = 1;

/** The channel group GA4 assigns to unpaid search traffic. */
const ORGANIC_CHANNEL_GROUP = "Organic Search";

export type Ga4Dimension = (typeof GA4_DIMENSIONS)[number];
export type Ga4Metric = (typeof GA4_METRICS)[number];
export type Ga4DateRange = (typeof GA4_DATE_RANGES)[number];

export type Ga4ReportInput = {
  projectId: string;
  dimensions?: Ga4Dimension[];
  metrics?: Ga4Metric[];
  dateRange?: Ga4DateRange;
  startDate?: string;
  endDate?: string;
  /** Restrict to unpaid search traffic. The usual intent for SEO questions. */
  organicOnly?: boolean;
  limit?: number;
  offset?: number;
};

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

function formatDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

// Subtract calendar months in UTC, clamping the day to the target month's length.
function subtractUtcMonths(date: Date, months: number): Date {
  const day = date.getUTCDate();
  const d = new Date(date);
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() - months);
  const daysInTargetMonth = new Date(
    Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0),
  ).getUTCDate();
  d.setUTCDate(Math.min(day, daysInTargetMonth));
  return d;
}

function subtractRange(end: Date, range: Ga4DateRange): Date {
  const d = new Date(end);
  switch (range) {
    case "last_7_days":
      d.setUTCDate(d.getUTCDate() - 7);
      break;
    case "last_28_days":
      d.setUTCDate(d.getUTCDate() - 28);
      break;
    case "last_3_months":
      return subtractUtcMonths(d, 3);
    case "last_6_months":
      return subtractUtcMonths(d, 6);
    case "last_12_months":
      return subtractUtcMonths(d, 12);
  }
  return d;
}

/** Resolve a convenience `dateRange` or explicit start/end into GA4 dates.
 *  `today` is injectable for deterministic tests.
 *
 *  No lower clamp, unlike Search Console's fixed 16 months: GA4 retention is a
 *  per-property setting (commonly 2 or 14 months), so the property itself is
 *  the only authority on how far back data goes. An over-long range returns
 *  fewer rows rather than an error. */
export function resolveDateRange(
  input: Pick<Ga4ReportInput, "dateRange" | "startDate" | "endDate">,
  today: Date = new Date(),
): { startDate: string; endDate: string } {
  if (input.startDate && input.endDate) {
    return { startDate: input.startDate, endDate: input.endDate };
  }

  const end = new Date(today);
  end.setUTCDate(end.getUTCDate() - GA4_DATA_LAG_DAYS);
  const start = subtractRange(end, input.dateRange ?? "last_28_days");
  return { startDate: formatDate(start), endDate: formatDate(end) };
}

/** Build the GA4 `runReport` body from validated tool input. */
export function buildRunReportRequest(
  input: Ga4ReportInput,
  today: Date = new Date(),
): Ga4RunReportRequest {
  const { startDate, endDate } = resolveDateRange(input, today);

  const request: Ga4RunReportRequest = {
    startDate,
    endDate,
    dimensions:
      input.dimensions && input.dimensions.length > 0
        ? input.dimensions
        : ["landingPage"],
    metrics:
      input.metrics && input.metrics.length > 0 ? input.metrics : ["sessions"],
    limit: clamp(input.limit ?? GA4_DEFAULT_ROW_LIMIT, 1, GA4_MAX_ROW_LIMIT),
  };

  if (input.offset && input.offset > 0) {
    request.offset = input.offset;
  }

  if (input.organicOnly) {
    request.dimensionFilter = {
      filter: {
        fieldName: "sessionDefaultChannelGroup",
        stringFilter: { matchType: "EXACT", value: ORGANIC_CHANNEL_GROUP },
      },
    };
  }

  // Biggest first on the leading metric: a landing-page or key-event report is
  // read top-down, and the row cap means an unsorted report could omit exactly
  // the rows worth seeing.
  const [leadingMetric] = request.metrics;
  if (leadingMetric) {
    request.orderBys = [{ metric: { metricName: leadingMetric }, desc: true }];
  }

  return request;
}

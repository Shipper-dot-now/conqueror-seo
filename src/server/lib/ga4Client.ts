import { getAuth } from "@/lib/auth";
import {
  GOOGLE_OAUTH_PROVIDER_ID,
  ga4PropertyIdFromResourceName,
} from "@/shared/ga4";

// GA4 splits its surface across two hosts: the Admin API lists what the grant
// can see, the Data API answers reports about one property.
const GA4_ADMIN_API_BASE = "https://analyticsadmin.googleapis.com/v1beta";
const GA4_DATA_API_BASE = "https://analyticsdata.googleapis.com/v1beta";
const GOOGLE_USERINFO_URL = "https://openidconnect.googleapis.com/v1/userinfo";

/** A GA4 REST call returned a non-2xx status. `status` drives user-facing messaging. */
export class Ga4ApiError extends Error {
  constructor(
    public readonly status: number,
    message: string,
    public readonly body?: string,
  ) {
    super(message);
    this.name = "Ga4ApiError";
  }
}

/** No fresh access token could be minted — the user revoked the grant, or the
 *  refresh token expired (e.g. weekly in Google's OAuth "Testing" mode). */
export class Ga4TokenError extends Error {
  constructor(
    message: string,
    public readonly cause?: unknown,
  ) {
    super(message);
    this.name = "Ga4TokenError";
  }
}

export type Ga4Property = {
  /** Bare numeric id, already stripped of the "properties/" prefix. */
  propertyId: string;
  displayName: string | null;
  /** The owning account's display name, for grouping in the picker. */
  accountName: string | null;
};

export type Ga4ReportRow = {
  /** One value per requested dimension, in request order. */
  dimensions: string[];
  /** One value per requested metric, in request order. Numeric where GA4 says so. */
  metrics: number[];
};

export type Ga4Report = {
  rows: Ga4ReportRow[];
  dimensionHeaders: string[];
  metricHeaders: string[];
  /** Total rows matching the query, which can exceed those returned. */
  rowCount: number;
};

export type Ga4RunReportRequest = {
  startDate: string;
  endDate: string;
  dimensions: string[];
  metrics: string[];
  /** GA4's `dimensionFilter`, passed through as built by the caller. */
  dimensionFilter?: unknown;
  limit?: number;
  offset?: number;
  orderBys?: unknown;
};

function messageForStatus(status: number, body: string): string {
  if (status === 401 || status === 403) {
    return "Google Analytics denied access to this property (no permission on the account, or the connection was revoked).";
  }
  if (status === 429) {
    return "Google Analytics rate limit reached. Retry shortly.";
  }
  if (status === 404) {
    return "Google Analytics property not found. It may have been deleted.";
  }
  return `Google Analytics API error (${status}): ${body.slice(0, 300)}`;
}

/** Wire shape of one row from the Data API. Values arrive as strings. */
type RawReportRow = {
  dimensionValues?: Array<{ value?: string }>;
  metricValues?: Array<{ value?: string }>;
};

type RawReport = {
  dimensionHeaders?: Array<{ name?: string }>;
  metricHeaders?: Array<{ name?: string }>;
  rows?: RawReportRow[];
  rowCount?: number;
};

type RawAccountSummary = {
  displayName?: string;
  propertySummaries?: Array<{ property?: string; displayName?: string }>;
};

type RawDataStream = {
  type?: string;
  webStreamData?: { defaultUri?: string };
};

/** Free Google Analytics client. Like the Search Console client and unlike the
 *  DataForSEO one it does NOT meter credits — GA4 is the user's own first-party
 *  data with no per-call cost. Access tokens are minted (and auto-refreshed) by
 *  Better Auth from the connector's stored google-analytics grant. */
export function createGa4Client(opts: {
  userId: string;
  ga4AccountId?: string;
}) {
  async function getToken(): Promise<string> {
    let result: { accessToken?: string } | undefined;
    try {
      // Headerless call: getAccessToken trusts body.userId when no request
      // session is present, and auto-refreshes via the genericOAuth provider.
      result = await getAuth().api.getAccessToken({
        body: {
          providerId: GOOGLE_OAUTH_PROVIDER_ID,
          userId: opts.userId,
          ...(opts.ga4AccountId ? { accountId: opts.ga4AccountId } : {}),
        },
      });
    } catch (error) {
      throw new Ga4TokenError(
        "Could not mint a Google Analytics access token (grant revoked or expired).",
        error,
      );
    }
    if (!result?.accessToken) {
      throw new Ga4TokenError(
        "Google Analytics returned no access token (grant revoked or expired).",
      );
    }
    return result.accessToken;
  }

  async function request<T>(
    url: string,
    init?: { method?: string; body?: unknown },
  ): Promise<T> {
    const token = await getToken();
    const hasBody = init?.body !== undefined;
    const response = await fetch(url, {
      method: init?.method ?? "GET",
      headers: {
        Authorization: `Bearer ${token}`,
        ...(hasBody ? { "Content-Type": "application/json" } : {}),
      },
      body: hasBody ? JSON.stringify(init?.body) : undefined,
    });
    if (!response.ok) {
      const body = await response.text().catch(() => "");
      throw new Ga4ApiError(
        response.status,
        messageForStatus(response.status, body),
        body,
      );
    }
    return (await response.json()) as T;
  }

  return {
    async getUserInfoEmail(): Promise<string | null> {
      const data = await request<{ email?: unknown }>(GOOGLE_USERINFO_URL);
      return typeof data.email === "string" ? data.email : null;
    },

    /** Admin API `accountSummaries.list` — every property the grant can read.
     *  Paged, because an agency account can hold well over the page size. */
    async listProperties(): Promise<Ga4Property[]> {
      const properties: Ga4Property[] = [];
      let pageToken: string | undefined;

      do {
        const query = new URLSearchParams({ pageSize: "200" });
        if (pageToken) query.set("pageToken", pageToken);
        const data = await request<{
          accountSummaries?: RawAccountSummary[];
          nextPageToken?: string;
        }>(`${GA4_ADMIN_API_BASE}/accountSummaries?${query.toString()}`);

        for (const account of data.accountSummaries ?? []) {
          for (const summary of account.propertySummaries ?? []) {
            if (!summary.property) continue;
            properties.push({
              propertyId: ga4PropertyIdFromResourceName(summary.property),
              displayName: summary.displayName ?? null,
              accountName: account.displayName ?? null,
            });
          }
        }
        pageToken = data.nextPageToken;
      } while (pageToken);

      return properties;
    },

    /**
     * Admin API `properties.dataStreams.list`, narrowed to the site URLs of a
     * property's web streams.
     *
     * A property can carry app streams (iOS/Android) and several web streams;
     * only web ones have a URL, and they are returned in the order Google
     * lists them so the caller can just take the first. One page is enough —
     * a property is capped well below the page size, and a caller that needs
     * one URL gains nothing from the rest.
     */
    async listWebStreamUrls(propertyId: string): Promise<string[]> {
      const data = await request<{ dataStreams?: RawDataStream[] }>(
        `${GA4_ADMIN_API_BASE}/properties/${propertyId}/dataStreams?pageSize=200`,
      );
      return (data.dataStreams ?? [])
        .filter((stream) => stream.type === "WEB_DATA_STREAM")
        .map((stream) => stream.webStreamData?.defaultUri)
        .filter((uri): uri is string => typeof uri === "string" && uri !== "");
    },

    /**
     * The hostname most of this property's traffic actually arrives on, over
     * the last 28 days.
     *
     * A fallback for properties whose web stream carries no `defaultUri` —
     * Firebase creates streams that way, so the Admin API knows the stream
     * exists but not what site it belongs to. Real traffic answers the
     * question the configuration cannot.
     *
     * Busiest rather than first: a property can see hits from staging hosts,
     * preview deploys and localhost, and the one with the most sessions is the
     * live site. Null when the property has no traffic, or GA4 reports no
     * usable hostname.
     */
    async busiestHostname(propertyId: string): Promise<string | null> {
      const data = await request<RawReport>(
        `${GA4_DATA_API_BASE}/properties/${encodeURIComponent(propertyId)}:runReport`,
        {
          method: "POST",
          body: {
            dateRanges: [{ startDate: "28daysAgo", endDate: "today" }],
            dimensions: [{ name: "hostName" }],
            metrics: [{ name: "sessions" }],
            orderBys: [{ metric: { metricName: "sessions" }, desc: true }],
            limit: 5,
          },
        },
      );

      for (const row of data.rows ?? []) {
        const host = row.dimensionValues?.[0]?.value?.trim();
        // GA4 uses "(not set)" for hits it could not attribute, and localhost
        // is a developer's own machine rather than the site.
        if (!host || host.startsWith("(") || host === "localhost") continue;
        return host;
      }
      return null;
    },

    /** Data API `properties.runReport`. */
    async runReport(
      propertyId: string,
      body: Ga4RunReportRequest,
    ): Promise<Ga4Report> {
      const data = await request<RawReport>(
        `${GA4_DATA_API_BASE}/properties/${encodeURIComponent(propertyId)}:runReport`,
        {
          method: "POST",
          body: {
            dateRanges: [{ startDate: body.startDate, endDate: body.endDate }],
            dimensions: body.dimensions.map((name) => ({ name })),
            metrics: body.metrics.map((name) => ({ name })),
            ...(body.dimensionFilter
              ? { dimensionFilter: body.dimensionFilter }
              : {}),
            ...(body.orderBys ? { orderBys: body.orderBys } : {}),
            ...(body.limit === undefined ? {} : { limit: body.limit }),
            ...(body.offset === undefined ? {} : { offset: body.offset }),
          },
        },
      );

      const rows = (data.rows ?? []).map((row) => ({
        dimensions: (row.dimensionValues ?? []).map((v) => v.value ?? ""),
        // GA4 returns every metric as a string, including integers. Anything
        // unparseable becomes 0 rather than NaN, which would render as "NaN"
        // in a table the agent reads back to the user.
        metrics: (row.metricValues ?? []).map((v) => Number(v.value ?? 0) || 0),
      }));

      return {
        rows,
        dimensionHeaders: (data.dimensionHeaders ?? []).map(
          (h) => h.name ?? "",
        ),
        metricHeaders: (data.metricHeaders ?? []).map((h) => h.name ?? ""),
        rowCount: data.rowCount ?? rows.length,
      };
    },
  };
}

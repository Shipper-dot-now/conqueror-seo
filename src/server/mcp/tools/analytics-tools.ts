import { z } from "zod";
import { buildProjectMeta } from "@/server/mcp/context";
import { mcpResponse } from "@/server/mcp/formatters";
import { optionalMetaOutputSchema } from "@/server/mcp/output-schemas";
import { withMcpProjectAuth } from "@/server/mcp/project-auth";
import { formatMcpTable, type McpTableColumn } from "@/server/mcp/table";
import { projectIdSchema } from "@/server/mcp/schemas";
import { buildDashboardUrl } from "@/server/mcp/urls";
// Both Google integrations run on the same OAuth client, so the self-hosted
// readiness check is shared rather than duplicated per integration.
import { hasSelfHostedGscConfig } from "@/server/features/gsc/oauth-config";
import { isHostedServerAuthMode } from "@/server/lib/runtime-env";
import {
  Ga4NotConnectedError,
  Ga4Service,
} from "@/server/features/ga4/services/Ga4Service";
import {
  GA4_DATE_RANGES,
  GA4_DEFAULT_ROW_LIMIT,
  GA4_DIMENSIONS,
  GA4_MAX_ROW_LIMIT,
  GA4_METRICS,
  type Ga4ReportInput,
} from "@/server/features/ga4/runReport";
import { Ga4ApiError, Ga4TokenError } from "@/server/lib/ga4Client";
import { GA4_SELF_HOSTED_SETUP_DOCS_URL } from "@/shared/ga4";

type ProjectAuthContext = {
  auth: { organizationId: string };
  baseUrl: string;
};

function connectGa4Url(baseUrl: string, projectId: string): string {
  return buildDashboardUrl(baseUrl, `/p/${projectId}/settings`);
}

/** Self-hosted Google integrations need the operator to provide a Google OAuth
 *  client and BETTER_AUTH_SECRET. Hosted mode always has both; self-hosted tools
 *  return this setup nudge before attempting a token lookup when either is
 *  missing. */
async function missingSelfHostedGoogleClientResponse(
  context: ProjectAuthContext,
  projectId: string,
) {
  const [hosted, configured] = await Promise.all([
    isHostedServerAuthMode(),
    hasSelfHostedGscConfig(),
  ]);
  if (hosted || configured) return null;

  return mcpResponse({
    text: `This self-hosted Conqueror deployment is not configured for Google Analytics yet. Set GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, and BETTER_AUTH_SECRET, then connect Google Analytics from the project's settings page. Setup docs: ${GA4_SELF_HOSTED_SETUP_DOCS_URL}`,
    meta: buildProjectMeta(context, projectId),
    structuredContent: {
      ok: false,
      connected: false,
      reason: "ga4_oauth_not_configured",
      setupDocsUrl: GA4_SELF_HOSTED_SETUP_DOCS_URL,
    },
  });
}

function invalidRequest(
  meta: ReturnType<typeof buildProjectMeta>,
  message: string,
) {
  return mcpResponse({
    text: message,
    meta,
    structuredContent: { ok: false, reason: "invalid_request" },
  });
}

function describeGa4Error(error: unknown): string {
  if (error instanceof Ga4NotConnectedError) {
    return "Google Analytics is not connected for this project.";
  }
  if (error instanceof Ga4TokenError) {
    return "The Google Analytics connection has expired or was revoked. Reconnect it to continue.";
  }
  if (error instanceof Ga4ApiError) {
    return error.message;
  }
  return error instanceof Error ? error.message : String(error);
}

// ---------------------------------------------------------------------------
// get_ga4_report
// ---------------------------------------------------------------------------

const reportInputSchema = {
  projectId: projectIdSchema,
  dimensions: z
    .array(z.enum(GA4_DIMENSIONS))
    .min(1)
    .max(4)
    .optional()
    .describe(
      "How to break the numbers down. Defaults to landingPage. Use landingPage for entry pages, eventName with the keyEvents metric for conversions, date for a trend, sessionDefaultChannelGroup to compare traffic sources.",
    ),
  metrics: z
    .array(z.enum(GA4_METRICS))
    .min(1)
    .max(6)
    .optional()
    .describe(
      "What to measure. Defaults to sessions. keyEvents is GA4's conversion count and is only populated when the property owner has marked events as key.",
    ),
  dateRange: z
    .enum(GA4_DATE_RANGES)
    .optional()
    .describe("Convenience window. Defaults to last_28_days."),
  startDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional()
    .describe("YYYY-MM-DD. Provide with endDate instead of dateRange."),
  endDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional()
    .describe("YYYY-MM-DD. Provide with startDate instead of dateRange."),
  organicOnly: z
    .boolean()
    .optional()
    .describe(
      "Restrict to unpaid search traffic (GA4's Organic Search channel). Usually what you want for an SEO question, since it excludes direct, paid, social and referral.",
    ),
  limit: z
    .number()
    .int()
    .min(1)
    .max(GA4_MAX_ROW_LIMIT)
    .optional()
    .describe(`Rows to return. Defaults to ${GA4_DEFAULT_ROW_LIMIT}.`),
  offset: z
    .number()
    .int()
    .min(0)
    .optional()
    .describe("Rows to skip, for paginating past the limit."),
} as const;

type ReportArgs = z.infer<z.ZodObject<typeof reportInputSchema>>;

type ReportRow = { dimensions: string[]; metrics: number[] };

/** Columns are built per call: the shape depends on what was requested. */
function columnsFor(
  dimensionHeaders: string[],
  metricHeaders: string[],
): McpTableColumn<ReportRow>[] {
  return [
    ...dimensionHeaders.map((header, index) => ({
      header,
      value: (row: ReportRow) => row.dimensions[index] ?? "",
    })),
    ...metricHeaders.map((header, index) => ({
      header,
      value: (row: ReportRow) => row.metrics[index] ?? 0,
      format: (value: unknown) =>
        typeof value === "number"
          ? // Rates and durations arrive fractional; counts do not.
            Number.isInteger(value)
            ? String(value)
            : value.toFixed(2)
          : "—",
    })),
  ];
}

export const getGa4ReportTool = {
  name: "get_ga4_report",
  config: {
    title: "Get Google Analytics report",
    description:
      "Query the connected Google Analytics 4 property: sessions, users, page views, and key events, broken down by landing page, channel, event name, date, country or device. First-party behaviour data — use it for what visitors actually did after they arrived, which Search Console cannot tell you. Set organicOnly to isolate unpaid search. NOTE: GA4 does not store the search query, only the landing page, so a conversion can never be attributed to a specific query here; join to Search Console on the page URL instead. keyEvents is GA4's conversion metric and returns zero unless the property owner has marked events as key. Read-only.",
    inputSchema: reportInputSchema,
    outputSchema: {
      ok: z.boolean(),
      reason: z.string().optional(),
      connectUrl: z.string().optional(),
      setupDocsUrl: z.string().optional(),
      propertyId: z.string().optional(),
      propertyDisplayName: z.string().nullable().optional(),
      startDate: z.string().optional(),
      endDate: z.string().optional(),
      dimensions: z.array(z.string()).optional(),
      metrics: z.array(z.string()).optional(),
      organicOnly: z.boolean().optional(),
      rowCount: z.number().optional(),
      totalRowCount: z.number().optional(),
      rows: z
        .array(
          z
            .object({
              dimensions: z.array(z.string()),
              metrics: z.array(z.number()),
            })
            .passthrough(),
        )
        .optional(),
      hasMore: z.boolean().optional(),
      nextOffset: z.number().optional(),
      ...optionalMetaOutputSchema,
    },
    annotations: {
      readOnlyHint: true,
      openWorldHint: true,
      destructiveHint: false,
    },
  },
  handler: withMcpProjectAuth(async (args: ReportArgs, context) => {
    const blocked = await missingSelfHostedGoogleClientResponse(
      context,
      args.projectId,
    );
    if (blocked) return blocked;

    const connectUrl = connectGa4Url(context.baseUrl, args.projectId);
    const meta = buildProjectMeta(
      context,
      args.projectId,
      `/p/${args.projectId}/settings`,
    );

    // A half-specified explicit range would silently fall back to a default
    // window, which reads as data rather than as a mistake.
    if (Boolean(args.startDate) !== Boolean(args.endDate)) {
      return invalidRequest(
        meta,
        "Provide both startDate and endDate, or neither (use dateRange instead).",
      );
    }
    if (args.startDate && args.endDate && args.startDate > args.endDate) {
      return invalidRequest(meta, "startDate must not be after endDate.");
    }

    try {
      const result = await Ga4Service.getReport(args satisfies Ga4ReportInput);
      const { report, request } = result;
      const requestedLimit = request.limit ?? GA4_DEFAULT_ROW_LIMIT;
      const hasMore = report.rows.length >= requestedLimit;
      const nextOffset = (request.offset ?? 0) + report.rows.length;

      const label =
        result.propertyDisplayName ?? `property ${result.propertyId}`;
      const header =
        `${label} · ${report.dimensionHeaders.join("+")} by ${report.metricHeaders.join("+")} · ` +
        `${request.startDate}→${request.endDate}${args.organicOnly ? " · organic only" : ""} · ` +
        `${report.rows.length} row${report.rows.length === 1 ? "" : "s"}${hasMore ? " (more available — paginate with offset)" : ""}`;

      // An empty key-events report is the normal state for a property whose
      // owner never marked any event as key, so say that instead of leaving the
      // agent to report the property as broken.
      const asksForKeyEvents = report.metricHeaders.includes("keyEvents");
      const emptyNote =
        asksForKeyEvents && report.rows.length === 0
          ? "No rows. This property may have no key events configured — key events are GA4's conversions, and they only appear once someone marks events as key in the GA4 admin."
          : "No rows for this query and date range.";

      const text =
        report.rows.length > 0
          ? `${header}\n${formatMcpTable(report.rows, columnsFor(report.dimensionHeaders, report.metricHeaders))}`
          : `${header}\n${emptyNote}`;

      return mcpResponse({
        text,
        meta,
        structuredContent: {
          ok: true,
          propertyId: result.propertyId,
          propertyDisplayName: result.propertyDisplayName,
          startDate: request.startDate,
          endDate: request.endDate,
          dimensions: report.dimensionHeaders,
          metrics: report.metricHeaders,
          organicOnly: Boolean(args.organicOnly),
          rowCount: report.rows.length,
          totalRowCount: report.rowCount,
          rows: report.rows,
          hasMore,
          nextOffset: hasMore ? nextOffset : undefined,
        },
      });
    } catch (error) {
      const isNotConnected = error instanceof Ga4NotConnectedError;
      return mcpResponse({
        text: `${describeGa4Error(error)}${isNotConnected ? ` Connect it here: ${connectUrl}` : ` (reconnect at ${connectUrl})`}`,
        meta,
        structuredContent: {
          ok: false,
          reason: isNotConnected ? "not_connected" : "api_error",
          connectUrl,
        },
      });
    }
  }),
};

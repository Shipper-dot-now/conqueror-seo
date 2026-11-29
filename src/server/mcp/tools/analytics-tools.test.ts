import { beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import type { ToolExtra } from "@/server/mcp/context";

const mocks = vi.hoisted(() => ({
  getReport: vi.fn(),
  isHostedServerAuthMode: vi.fn(),
  hasSelfHostedGscConfig: vi.fn(),
}));

class Ga4NotConnectedError extends Error {}
class Ga4TokenError extends Error {}
class Ga4ApiError extends Error {}

vi.mock("cloudflare:workers", () => ({ env: {} }));
vi.mock("@/server/lib/runtime-env", () => ({
  isHostedServerAuthMode: mocks.isHostedServerAuthMode,
}));
vi.mock("@/server/features/gsc/oauth-config", () => ({
  hasSelfHostedGscConfig: mocks.hasSelfHostedGscConfig,
}));
vi.mock("@/server/features/ga4/services/Ga4Service", () => ({
  Ga4Service: { getReport: mocks.getReport },
  Ga4NotConnectedError,
}));
vi.mock("@/server/lib/ga4Client", () => ({ Ga4ApiError, Ga4TokenError }));

const authContext = vi.hoisted(() => ({
  auth: {
    userId: "user-1",
    userEmail: "dana@example.com",
    organizationId: "org-1",
    scopes: [],
    clientId: null,
    audience: "aud",
    subject: "sub",
  },
  baseUrl: "https://app.conqueror.test",
  billing: {},
  project: { id: "proj-1", domain: null },
}));

vi.mock("@/server/mcp/project-auth", () => ({
  withMcpProjectAuth:
    <TArgs, TResult>(
      handler: (args: TArgs, context: typeof authContext) => TResult,
    ) =>
    (args: TArgs) =>
      handler(args, authContext),
}));

const { getGa4ReportTool } = await import("@/server/mcp/tools/analytics-tools");

// oxlint-disable-next-line typescript/no-unsafe-type-assertion -- inert placeholder for the ignored MCP extra parameter
const extra = {} as ToolExtra;

function textOf(result: CallToolResult): string {
  const part = result.content[0];
  return part?.type === "text" ? part.text : "";
}

function matchesOutputSchema(result: CallToolResult) {
  return z
    .object(getGa4ReportTool.config.outputSchema)
    .safeParse(result.structuredContent).success;
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.isHostedServerAuthMode.mockResolvedValue(true);
  mocks.hasSelfHostedGscConfig.mockResolvedValue(false);
  mocks.getReport.mockResolvedValue({
    propertyId: "123",
    propertyDisplayName: "Acme",
    request: { startDate: "2026-10-28", endDate: "2026-11-24", limit: 50 },
    report: {
      dimensionHeaders: ["landingPage"],
      metricHeaders: ["sessions", "engagementRate"],
      rowCount: 1,
      rows: [{ dimensions: ["/pricing"], metrics: [120, 0.5432] }],
    },
  });
});

describe("get_ga4_report", () => {
  it("returns the report as a table that fits the output schema", async () => {
    const result = await getGa4ReportTool.handler(
      { projectId: "proj-1", organicOnly: true },
      extra,
    );

    expect(matchesOutputSchema(result)).toBe(true);
    expect(result.structuredContent).toMatchObject({ ok: true, rowCount: 1 });
    expect(textOf(result)).toContain("Acme");
    expect(textOf(result)).toContain("organic only");
    expect(textOf(result)).toContain("/pricing");
    expect(textOf(result)).toContain("0.54");
  });

  it("says how to connect when Analytics isn't connected", async () => {
    mocks.getReport.mockRejectedValue(new Ga4NotConnectedError());

    const result = await getGa4ReportTool.handler(
      { projectId: "proj-1" },
      extra,
    );

    expect(matchesOutputSchema(result)).toBe(true);
    expect(result.structuredContent).toMatchObject({
      ok: false,
      reason: "not_connected",
    });
    expect(textOf(result)).toContain(
      "Google Analytics is not connected for this project.",
    );
    expect(textOf(result)).toContain(
      "https://app.conqueror.test/p/proj-1/settings",
    );
  });

  it("rejects a half-specified date range without calling Google", async () => {
    const result = await getGa4ReportTool.handler(
      { projectId: "proj-1", startDate: "2026-11-01" },
      extra,
    );

    expect(mocks.getReport).not.toHaveBeenCalled();
    expect(textOf(result)).toContain("Provide both startDate and endDate");
  });
});

import type { AuthInfo } from "@modelcontextprotocol/sdk/server/auth/types.js";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ToolExtra } from "@/server/mcp/context";
import { MCP_AUTH_CONTEXT_PROP } from "@/server/mcp/context";

const mocks = vi.hoisted(() => ({
  getProjectForOrganization: vi.fn(),
  isHostedServerAuthMode: vi.fn(),
  hasSelfHostedGscConfig: vi.fn(),
  GscService: {
    getPerformance: vi.fn(),
    inspectUrls: vi.fn(),
  },
}));

class GscNotConnectedError extends Error {
  constructor(public readonly projectId: string) {
    super("not connected");
    this.name = "GscNotConnectedError";
  }
}
class GscApiError extends Error {
  constructor(
    public readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = "GscApiError";
  }
}
class GscTokenError extends Error {}

vi.mock("cloudflare:workers", () => ({ env: {} }));
vi.mock("@/server/lib/runtime-env", () => ({
  isHostedServerAuthMode: mocks.isHostedServerAuthMode,
}));
vi.mock("@/server/features/gsc/oauth-config", () => ({
  hasSelfHostedGscConfig: mocks.hasSelfHostedGscConfig,
}));
vi.mock("@/server/features/projects/services/ProjectService", () => ({
  ProjectService: {
    getProjectForOrganization: mocks.getProjectForOrganization,
  },
}));
vi.mock("@/server/features/gsc/services/GscService", () => ({
  GscService: mocks.GscService,
  GscNotConnectedError,
}));
vi.mock("@/server/lib/gscClient", () => ({ GscApiError, GscTokenError }));

const authContext = {
  userId: "user_123",
  userEmail: "alice@example.com",
  organizationId: "org_123",
  clientId: "client_123",
  scopes: ["mcp"],
  audience: "https://conqueror.test/mcp",
  subject: "user_123",
  baseUrl: "https://conqueror.test",
};

const toolExtra: ToolExtra = {
  signal: new AbortController().signal,
  requestId: 1,
  sendNotification: vi.fn(),
  sendRequest: vi.fn(),
  authInfo: {
    token: "token",
    clientId: "client_123",
    scopes: ["mcp"],
    resource: new URL("https://conqueror.test/mcp"),
    extra: { [MCP_AUTH_CONTEXT_PROP]: authContext },
  } satisfies AuthInfo,
};

// get_search_console_performance with scope generativeAi: Google's AI
// Overviews and AI Mode. Split from search-console-tools.test.ts for length.
describe("search console MCP tools: Google AI scope", () => {
  beforeEach(() => {
    mocks.getProjectForOrganization.mockReset();
    mocks.getProjectForOrganization.mockResolvedValue({
      id: "project_1",
      locationCode: 2840,
      languageCode: "en",
    });
    mocks.isHostedServerAuthMode.mockReset();
    mocks.isHostedServerAuthMode.mockResolvedValue(true);
    mocks.hasSelfHostedGscConfig.mockReset();
    mocks.hasSelfHostedGscConfig.mockResolvedValue(false);
    mocks.GscService.getPerformance.mockReset();
    mocks.GscService.inspectUrls.mockReset();
  });

  it("answers Google AI requests without a position column", async () => {
    mocks.GscService.getPerformance.mockResolvedValue({
      siteUrl: "https://example.com/",
      connectedBy: "alice@example.com",
      request: {
        dimensions: ["page"],
        startDate: "2026-06-01",
        endDate: "2026-06-28",
        rowLimit: 1000,
        scope: "generativeAi",
      },
      rows: [
        {
          keys: ["https://example.com/guide"],
          clicks: 9,
          impressions: 410,
          ctr: 0.022,
          position: 0,
        },
      ],
    });
    const { getSearchConsolePerformanceTool } =
      await import("./search-console-tools");

    const result = await getSearchConsolePerformanceTool.handler(
      { projectId: "project_1", scope: "generativeAi" },
      toolExtra,
    );

    expect(mocks.GscService.getPerformance).toHaveBeenCalledWith(
      expect.objectContaining({ scope: "generativeAi" }),
    );
    expect(result.structuredContent).toMatchObject({
      ok: true,
      scope: "generativeAi",
      rowCount: 1,
      rows: [
        {
          keys: ["https://example.com/guide"],
          clicks: 9,
          impressions: 410,
          ctr: 0.022,
        },
      ],
    });
    expect(result.structuredContent).not.toHaveProperty([
      "rows",
      0,
      "position",
    ]);
    const text = result.content?.[0];
    const body = text?.type === "text" ? text.text : "";
    expect(body).toContain("Google AI (AI Overviews, AI Mode)");
    expect(body).toContain("key | clicks | impressions | CTR");
    expect(body).not.toContain("position");
    // Found on a real site: with the rows in hand, the agent offered to find
    // "which queries drive this AI traffic", which Google never shares.
    expect(body).toContain("Google does not share the searches behind AI");
    expect(body).toContain("do not offer to find which queries");
  });

  it("explains an empty Google AI answer instead of a bare no-rows", async () => {
    mocks.GscService.getPerformance.mockResolvedValue({
      siteUrl: "https://example.com/",
      connectedBy: "alice@example.com",
      request: {
        dimensions: ["page"],
        startDate: "2026-06-01",
        endDate: "2026-06-28",
        rowLimit: 1000,
      },
      rows: [],
    });
    const { getSearchConsolePerformanceTool } =
      await import("./search-console-tools");

    const result = await getSearchConsolePerformanceTool.handler(
      { projectId: "project_1", scope: "generativeAi" },
      toolExtra,
    );

    const text = result.content?.[0];
    expect(text?.type === "text" && text.text).toContain(
      "No Google AI appearances",
    );
  });

  it("rejects a Google AI request Google can't answer, before calling it", async () => {
    const { getSearchConsolePerformanceTool } =
      await import("./search-console-tools");

    for (const args of [
      { dimensions: ["query" as const] },
      { type: "image" as const },
      {
        filters: [
          {
            dimension: "query" as const,
            operator: "contains" as const,
            expression: "seo",
          },
        ],
      },
    ]) {
      const result = await getSearchConsolePerformanceTool.handler(
        { projectId: "project_1", scope: "generativeAi", ...args },
        toolExtra,
      );
      expect(result.structuredContent).toMatchObject({
        reason: "invalid_request",
      });
    }
    expect(mocks.GscService.getPerformance).not.toHaveBeenCalled();
  });
});

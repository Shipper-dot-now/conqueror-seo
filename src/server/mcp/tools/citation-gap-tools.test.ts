import type { AuthInfo } from "@modelcontextprotocol/sdk/server/auth/types.js";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import type { ToolExtra } from "@/server/mcp/context";
import { MCP_AUTH_CONTEXT_PROP } from "@/server/mcp/context";
import type { BrandLookupResult } from "@/types/schemas/ai-search";

const mocks = vi.hoisted(() => ({
  getProjectForOrganization: vi.fn(),
  getBrandLookup: vi.fn(),
}));

vi.mock("cloudflare:workers", () => ({ env: {} }));
vi.mock("@/server/features/projects/services/ProjectService", () => ({
  ProjectService: {
    getProjectForOrganization: mocks.getProjectForOrganization,
  },
}));
vi.mock("@/server/features/ai-search/services/brandLookup", () => ({
  getBrandLookup: mocks.getBrandLookup,
}));
vi.mock("@/server/features/ai-search/services/promptExplorer", () => ({
  explorePrompt: vi.fn(),
}));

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

function prompt(
  question: string,
  aiSearchVolume: number | null,
  citedDomains: Array<string | null>,
  urls?: string[],
): BrandLookupResult["topQueries"][number] {
  return {
    question,
    platform: "chat_gpt",
    aiSearchVolume,
    firstSeenAt: null,
    lastSeenAt: null,
    citedSources: citedDomains.map((domain, i) => ({
      url: urls?.[i] ?? `https://${domain ?? "unknown.example"}/page`,
      domain,
      title: null,
    })),
    brandsMentioned: ["acme"],
  };
}

function lookupResult(
  topQueries: BrandLookupResult["topQueries"],
): BrandLookupResult {
  return {
    query: "acme",
    detectedTargetType: "keyword",
    resolvedTarget: "acme",
    fetchedAt: "2026-08-01T00:00:00.000Z",
    hasData: true,
    totalMentions: 10,
    totalAiSearchVolume: 500,
    perPlatform: [],
    shareOfVoice: null,
    topPages: [],
    topQueries,
    monthlyVolume: [],
  };
}

describe("find_citation_gaps", () => {
  beforeEach(() => {
    mocks.getProjectForOrganization.mockReset();
    mocks.getProjectForOrganization.mockResolvedValue({
      id: "project_1",
      domain: "acme.com",
    });
    mocks.getBrandLookup.mockReset();
  });

  it("returns only prompts that do not cite the target, highest volume first", async () => {
    mocks.getBrandLookup.mockResolvedValue(
      lookupResult([
        prompt("cited via subdomain", 10, ["docs.acme.com"]),
        prompt("low volume gap", 5, ["rival.io"]),
        prompt("high volume gap", 400, ["rival.io", "other.dev"]),
        prompt("cited directly", 900, ["www.acme.com"]),
        prompt("no volume gap", null, ["rival.io"]),
      ]),
    );
    const { findCitationGapsTool } = await import("./citation-gap-tools");

    const result = await findCitationGapsTool.handler(
      { projectId: "project_1", query: "acme" },
      toolExtra,
    );

    // Zod-narrow the untrusted tool output instead of asserting its type.
    const content = z
      .object({
        ok: z.boolean(),
        targetDomain: z.string(),
        promptsSampled: z.number(),
        gaps: z.array(z.object({ question: z.string() })),
      })
      .parse(result.structuredContent);
    expect(content.ok).toBe(true);
    expect(content.targetDomain).toBe("acme.com");
    expect(content.promptsSampled).toBe(5);
    expect(content.gaps.map((g) => g.question)).toEqual([
      "high volume gap",
      "low volume gap",
      "no volume gap",
    ]);
    const text = result.content?.[0];
    expect(text?.type === "text" && text.text).toContain(
      "3 of 5 sampled prompts",
    );
    expect(text?.type === "text" && text.text).toContain("rival.io");
  });

  it("falls back to the URL hostname when a cited source has no domain field", async () => {
    mocks.getBrandLookup.mockResolvedValue(
      lookupResult([
        prompt("cited by url only", 10, [null], ["https://www.acme.com/blog"]),
      ]),
    );
    const { findCitationGapsTool } = await import("./citation-gap-tools");

    const result = await findCitationGapsTool.handler(
      { projectId: "project_1", query: "acme" },
      toolExtra,
    );

    expect(result.structuredContent).toMatchObject({ ok: true, gaps: [] });
  });

  it("reports no gaps when every prompt already cites the target", async () => {
    mocks.getBrandLookup.mockResolvedValue(
      lookupResult([prompt("all good", 10, ["acme.com"])]),
    );
    const { findCitationGapsTool } = await import("./citation-gap-tools");

    const result = await findCitationGapsTool.handler(
      { projectId: "project_1", query: "acme" },
      toolExtra,
    );

    expect(result.structuredContent).toMatchObject({ ok: true, gaps: [] });
    const text = result.content?.[0];
    expect(text?.type === "text" && text.text).toContain("No citation gaps");
  });

  it("defaults the query to the project's domain", async () => {
    mocks.getBrandLookup.mockResolvedValue(lookupResult([]));
    const { findCitationGapsTool } = await import("./citation-gap-tools");

    await findCitationGapsTool.handler({ projectId: "project_1" }, toolExtra);

    expect(mocks.getBrandLookup).toHaveBeenCalledWith(
      expect.objectContaining({ query: "acme.com" }),
      expect.objectContaining({ organizationId: "org_123" }),
    );
  });

  it("refuses a keyword query when the project has no domain to match against", async () => {
    mocks.getProjectForOrganization.mockResolvedValue({
      id: "project_1",
      domain: null,
    });
    const { findCitationGapsTool } = await import("./citation-gap-tools");

    const result = await findCitationGapsTool.handler(
      { projectId: "project_1", query: "acme brand" },
      toolExtra,
    );

    expect(result.structuredContent).toMatchObject({
      ok: false,
      reason: "no_target_domain",
    });
    expect(mocks.getBrandLookup).not.toHaveBeenCalled();
  });

  it("uses a domain query as the target when the project has no domain", async () => {
    mocks.getProjectForOrganization.mockResolvedValue({
      id: "project_1",
      domain: null,
    });
    mocks.getBrandLookup.mockResolvedValue(
      lookupResult([prompt("gap", 10, ["rival.io"])]),
    );
    const { findCitationGapsTool } = await import("./citation-gap-tools");

    const result = await findCitationGapsTool.handler(
      { projectId: "project_1", query: "acme.com" },
      toolExtra,
    );

    expect(result.structuredContent).toMatchObject({
      ok: true,
      targetDomain: "acme.com",
    });
  });
});

import { beforeEach, describe, expect, it, vi } from "vitest";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { AppError } from "@/server/lib/errors";

const mocks = vi.hoisted(() => ({
  startAudit: vi.fn(),
}));

vi.mock("cloudflare:workers", () => ({ env: {} }));
vi.mock("@/server/features/audit/services/AuditService", () => ({
  AuditService: {
    startAudit: mocks.startAudit,
  },
}));
vi.mock("@/server/features/audit/repositories/AuditRepository", () => ({
  AuditRepository: {},
}));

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

const { runSiteAuditTool } =
  await import("@/server/mcp/tools/site-audit-tools");

// Through a real server and client, so the SDK's own output-schema check runs:
// that check is what turned a plain message into an opaque protocol error.
async function callRunSiteAudit(): Promise<CallToolResult> {
  const server = new McpServer({ name: "test", version: "0.0.0" });
  server.registerTool(
    runSiteAuditTool.name,
    runSiteAuditTool.config,
    runSiteAuditTool.handler,
  );
  const client = new Client({ name: "test-client", version: "0.0.0" });
  const [clientTransport, serverTransport] =
    InMemoryTransport.createLinkedPair();
  await Promise.all([
    server.connect(serverTransport),
    client.connect(clientTransport),
  ]);
  try {
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- callTool's union includes the legacy toolResult shape this server never sends
    return (await client.callTool({
      name: runSiteAuditTool.name,
      arguments: { projectId: "proj-1", url: "https://acme.test" },
    })) as CallToolResult;
  } finally {
    await client.close();
  }
}

function textOf(result: CallToolResult): string {
  const part = result.content[0];
  return part?.type === "text" ? part.text : "";
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.startAudit.mockResolvedValue({ auditId: "audit-1" });
});

describe("run_site_audit", () => {
  it("starts the audit and returns its id", async () => {
    const result = await callRunSiteAudit();

    expect(result.isError).toBeFalsy();
    expect(result.structuredContent).toMatchObject({ auditId: "audit-1" });
    expect(textOf(result)).toContain("Poll get_audit_status");
    expect(mocks.startAudit).toHaveBeenCalledWith(
      expect.objectContaining({
        projectId: "proj-1",
        startUrl: "https://acme.test",
        lighthouseStrategy: "auto",
      }),
    );
  });

  it("tells the client plainly when audit capacity is full", async () => {
    mocks.startAudit.mockRejectedValue(
      new AppError("AUDIT_CAPACITY_REACHED", "full"),
    );

    const result = await callRunSiteAudit();

    expect(result.isError).toBe(true);
    expect(textOf(result)).toContain("Audit capacity reached");
  });
});

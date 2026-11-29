import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import {
  runWithMcpToolAuthContext,
  type McpToolAuthContext,
  type ToolExtra,
} from "@/server/mcp/context";
import { AppError } from "@/server/lib/errors";

const mocks = vi.hoisted(() => ({
  recordExternalMcpToolCall: vi.fn(),
}));

// The real module pulls in @/db (cloudflare:workers env) — mock it out and
// assert the milestone hook at this boundary instead.
vi.mock("@/server/features/activation/mcpActivation", () => ({
  recordExternalMcpToolCall: mocks.recordExternalMcpToolCall,
}));

const toolExtra: ToolExtra = {
  signal: new AbortController().signal,
  requestId: 1,
  sendNotification: vi.fn(),
  sendRequest: vi.fn(),
};

const outputSchema = { items: z.array(z.object({}).passthrough()) };

function okResult(structuredContent: Record<string, unknown>): CallToolResult {
  return { content: [{ type: "text", text: "ok" }], structuredContent };
}

const authContext: McpToolAuthContext = {
  userId: "user-1",
  userEmail: "user@example.com",
  organizationId: "org-1",
  clientId: "client-1",
  scopes: ["mcp"],
  audience: "https://conqueror.test/mcp",
  subject: "user-1",
  baseUrl: "https://conqueror.test",
};

describe("instrumentMcpToolHandler", () => {
  let consoleError: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    mocks.recordExternalMcpToolCall.mockReset();
    consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    consoleError.mockRestore();
  });

  it("passes a valid result through without reporting", async () => {
    const { instrumentMcpToolHandler } = await import("./instrumentation");
    const wrapped = instrumentMcpToolHandler("demo", outputSchema, async () =>
      okResult({ items: [{ domain: "example.com" }] }),
    );

    const result = await wrapped({}, toolExtra);

    expect(result.structuredContent).toEqual({
      items: [{ domain: "example.com" }],
    });
    expect(consoleError).not.toHaveBeenCalled();
  });

  it("reports an output schema mismatch the SDK would silently reject", async () => {
    const { instrumentMcpToolHandler } = await import("./instrumentation");
    const wrapped = instrumentMcpToolHandler("demo", outputSchema, async () =>
      okResult({ items: "not-an-array" }),
    );

    await wrapped({}, toolExtra);

    expect(consoleError).toHaveBeenCalledTimes(1);
    expect(String(consoleError.mock.calls[0][0])).toContain(
      "output schema mismatch (demo)",
    );
  });

  it("reports and rethrows a reportable handler error", async () => {
    const { instrumentMcpToolHandler } = await import("./instrumentation");
    const boom = new Error("upstream exploded");
    const wrapped = instrumentMcpToolHandler("demo", outputSchema, async () => {
      throw boom;
    });

    await expect(wrapped({}, toolExtra)).rejects.toThrow("upstream exploded");
    expect(consoleError).toHaveBeenCalledTimes(1);
    expect(consoleError.mock.calls[0][1]).toBe(boom);
  });

  it("rethrows expected errors without reporting them", async () => {
    const { instrumentMcpToolHandler } = await import("./instrumentation");
    const wrapped = instrumentMcpToolHandler("demo", outputSchema, async () => {
      throw new AppError("NOT_FOUND");
    });

    await expect(wrapped({}, toolExtra)).rejects.toThrow("NOT_FOUND");
    expect(consoleError).not.toHaveBeenCalled();
  });

  it("skips the activation milestone when auth context is missing", async () => {
    const { instrumentMcpToolHandler } = await import("./instrumentation");
    const wrapped = instrumentMcpToolHandler("demo", outputSchema, async () =>
      okResult({ items: [] }),
    );

    await wrapped({}, toolExtra);

    expect(mocks.recordExternalMcpToolCall).not.toHaveBeenCalled();
  });

  it("records the activation milestone for a successful external call", async () => {
    const { instrumentMcpToolHandler } = await import("./instrumentation");
    const wrapped = instrumentMcpToolHandler("demo", outputSchema, async () =>
      okResult({ items: [] }),
    );

    await runWithMcpToolAuthContext(authContext, () => wrapped({}, toolExtra));

    expect(mocks.recordExternalMcpToolCall).toHaveBeenCalledExactlyOnceWith(
      "org-1",
    );
  });

  it("skips the activation milestone for first-party (null clientId) calls", async () => {
    const { instrumentMcpToolHandler } = await import("./instrumentation");
    const wrapped = instrumentMcpToolHandler("demo", outputSchema, async () =>
      okResult({ items: [] }),
    );

    await runWithMcpToolAuthContext({ ...authContext, clientId: null }, () =>
      wrapped({}, toolExtra),
    );

    expect(mocks.recordExternalMcpToolCall).not.toHaveBeenCalled();
  });

  it("skips the activation milestone when the call fails", async () => {
    const { instrumentMcpToolHandler } = await import("./instrumentation");
    const wrapped = instrumentMcpToolHandler("demo", outputSchema, async () => {
      throw new AppError("NOT_FOUND");
    });

    await expect(
      runWithMcpToolAuthContext(authContext, () => wrapped({}, toolExtra)),
    ).rejects.toThrow("NOT_FOUND");

    expect(mocks.recordExternalMcpToolCall).not.toHaveBeenCalled();
  });
});

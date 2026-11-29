import { beforeEach, describe, expect, it, vi } from "vitest";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { z } from "zod";
import { AppError } from "@/server/lib/errors";
import {
  MCP_AUTH_CONTEXT_PROP,
  requireMcpToolAuthContext,
  type ToolExtra,
} from "@/server/mcp/context";
import type { ApiV1Route, RouteInput } from "@/server/api-v1/routes";

const apiKeyMocks = vi.hoisted(() => ({
  authenticate: vi.fn(),
}));

vi.mock("@/server/features/api-keys/ApiKeyService", () => ({
  ApiKeyService: { authenticate: apiKeyMocks.authenticate },
  looksLikeApiKey: (token: string) => token.startsWith("cq_"),
}));

// The real table imports every tool module; these tests drive the router with
// their own routes (routes.test.ts covers the real table).
vi.mock("@/server/api-v1/routes", () => ({ API_V1_ROUTES: [] }));

const { handleApiV1Request } = await import("@/server/api-v1/router");

const identity = {
  keyId: "key-1",
  userId: "user-1",
  userEmail: "dana@example.com",
  organizationId: "org-1",
};

type Seen = { input: RouteInput; extra: ToolExtra };

function fakeRoute(
  method: ApiV1Route["method"],
  path: string,
  run: (input: RouteInput, extra: ToolExtra) => ReturnType<ApiV1Route["run"]>,
): ApiV1Route {
  return { method, path, tool: "fake_tool", run };
}

function okResult(structuredContent: Record<string, unknown>) {
  const result: CallToolResult = {
    content: [{ type: "text", text: "done" }],
    structuredContent,
  };
  return { ok: true as const, result };
}

function request(
  path: string,
  init: RequestInit & { key?: string | null } = {},
): Request {
  const { key = "cq_test", ...rest } = init;
  const headers = new Headers(rest.headers);
  if (key) headers.set("Authorization", `Bearer ${key}`);
  return new Request(`https://winwith.conquerorapp.com${path}`, {
    ...rest,
    headers,
  });
}

const errorBodySchema = z.object({
  error: z.object({ code: z.string(), message: z.string() }),
});

async function errorOf(response: Response) {
  return errorBodySchema.parse(await response.json());
}

beforeEach(() => {
  apiKeyMocks.authenticate.mockResolvedValue(identity);
});

describe("REST API v1 router", () => {
  describe("authentication", () => {
    it("asks for a key when there is none", async () => {
      const response = await handleApiV1Request(
        request("/api/v1/me", { key: null }),
        [],
      );
      expect(response.status).toBe(401);
      expect((await errorOf(response)).error.code).toBe("UNAUTHENTICATED");
      expect(apiKeyMocks.authenticate).not.toHaveBeenCalled();
    });

    it("ignores bearer tokens that aren't API keys", async () => {
      const response = await handleApiV1Request(
        request("/api/v1/me", { key: "user:grant:secret" }),
        [],
      );
      expect(response.status).toBe(401);
      expect((await errorOf(response)).error.code).toBe("UNAUTHENTICATED");
    });

    it("rejects an unknown or revoked key", async () => {
      apiKeyMocks.authenticate.mockResolvedValue(null);
      const response = await handleApiV1Request(request("/api/v1/me"), []);
      expect(response.status).toBe(401);
      expect(await errorOf(response)).toEqual({
        error: {
          code: "INVALID_API_KEY",
          message:
            "This API key is invalid or was revoked. Create a new one in Conqueror under Developers.",
        },
      });
      expect(apiKeyMocks.authenticate).toHaveBeenCalledWith("cq_test");
    });
  });

  describe("routing", () => {
    const routes = [
      fakeRoute("GET", "/api/v1/projects", async () => okResult({ a: 1 })),
      fakeRoute("POST", "/api/v1/projects", async () => okResult({ b: 2 })),
      fakeRoute("GET", "/api/v1/projects/:projectId/audits/:auditId", (input) =>
        Promise.resolve(okResult({ params: input.params })),
      ),
    ];

    it("returns 404 for an unknown path", async () => {
      const response = await handleApiV1Request(
        request("/api/v1/nope"),
        routes,
      );
      expect(response.status).toBe(404);
      expect((await errorOf(response)).error.code).toBe("NOT_FOUND");
    });

    it("returns 405 with Allow for a known path and wrong method", async () => {
      const response = await handleApiV1Request(
        request("/api/v1/projects", { method: "DELETE" }),
        routes,
      );
      expect(response.status).toBe(405);
      expect(response.headers.get("Allow")).toBe("GET, POST");
      expect((await errorOf(response)).error.code).toBe("METHOD_NOT_ALLOWED");
    });

    it("picks the route by method", async () => {
      const get = await handleApiV1Request(request("/api/v1/projects"), routes);
      const post = await handleApiV1Request(
        request("/api/v1/projects", { method: "POST" }),
        routes,
      );
      expect(await get.json()).toEqual({ a: 1 });
      expect(await post.json()).toEqual({ b: 2 });
    });

    it("decodes path parameters and accepts a trailing slash", async () => {
      const response = await handleApiV1Request(
        request("/api/v1/projects/proj%201/audits/latest/"),
        routes,
      );
      expect(response.status).toBe(200);
      expect(await response.json()).toEqual({
        params: { projectId: "proj 1", auditId: "latest" },
      });
    });

    it("doesn't match an empty path parameter", async () => {
      const response = await handleApiV1Request(
        request("/api/v1/projects//audits/a1"),
        routes,
      );
      expect(response.status).toBe(404);
    });
  });

  describe("request body", () => {
    let seen: Seen | undefined;
    const routes = [
      fakeRoute("POST", "/api/v1/things", (input, extra) => {
        seen = { input, extra };
        return Promise.resolve(okResult({ ok: true }));
      }),
    ];

    beforeEach(() => {
      seen = undefined;
    });

    it("passes a JSON object body and the query to the route", async () => {
      const response = await handleApiV1Request(
        request("/api/v1/things?x=1", {
          method: "POST",
          body: JSON.stringify({ seeds: [{ seed: "seo" }] }),
        }),
        routes,
      );
      expect(response.status).toBe(200);
      expect(seen?.input.body).toEqual({ seeds: [{ seed: "seo" }] });
      expect(seen?.input.query.get("x")).toBe("1");
    });

    it("treats an empty body as an empty object", async () => {
      await handleApiV1Request(
        request("/api/v1/things", { method: "POST" }),
        routes,
      );
      expect(seen?.input.body).toEqual({});
    });

    it("rejects a body that isn't JSON", async () => {
      const response = await handleApiV1Request(
        request("/api/v1/things", { method: "POST", body: "{nope" }),
        routes,
      );
      expect(response.status).toBe(400);
      expect((await errorOf(response)).error.message).toBe(
        "The body must be valid JSON.",
      );
      expect(seen).toBeUndefined();
    });

    it("rejects a JSON body that isn't an object", async () => {
      const response = await handleApiV1Request(
        request("/api/v1/things", { method: "POST", body: "[1,2]" }),
        routes,
      );
      expect(response.status).toBe(400);
      expect((await errorOf(response)).error.message).toBe(
        "The body must be a JSON object.",
      );
    });

    it("runs the tool as the key's owner, as an external API-key caller", async () => {
      let ambient: unknown;
      const route = fakeRoute("POST", "/api/v1/things", (_input, extra) => {
        seen = { input: _input, extra };
        ambient = requireMcpToolAuthContext(extra);
        return Promise.resolve(okResult({}));
      });
      await handleApiV1Request(request("/api/v1/things", { method: "POST" }), [
        route,
      ]);

      const expected = {
        userId: "user-1",
        userEmail: "dana@example.com",
        organizationId: "org-1",
        clientId: "api_key:key-1",
        baseUrl: "https://winwith.conquerorapp.com",
      };
      expect(ambient).toMatchObject(expected);
      expect(
        seen?.extra.authInfo?.extra?.[MCP_AUTH_CONTEXT_PROP],
      ).toMatchObject(expected);
    });
  });

  describe("results and errors", () => {
    function routeReturning(
      run: () => ReturnType<ApiV1Route["run"]>,
    ): ApiV1Route[] {
      return [fakeRoute("GET", "/api/v1/x", run)];
    }

    it("returns the tool's structured content", async () => {
      const response = await handleApiV1Request(
        request("/api/v1/x"),
        routeReturning(() => Promise.resolve(okResult({ projects: [] }))),
      );
      expect(response.status).toBe(200);
      expect(response.headers.get("Content-Type")).toBe("application/json");
      expect(await response.json()).toEqual({ projects: [] });
    });

    it("lists invalid input as a 400 with the issues", async () => {
      const response = await handleApiV1Request(
        request("/api/v1/x"),
        routeReturning(() =>
          Promise.resolve({
            ok: false,
            issues: [
              {
                code: "too_small",
                origin: "array",
                minimum: 1,
                inclusive: true,
                path: ["seeds"],
                message: "Too small: expected array to have >=1 items",
                input: [],
              },
            ],
          }),
        ),
      );
      expect(response.status).toBe(400);
      expect(await response.json()).toEqual({
        error: {
          code: "VALIDATION_ERROR",
          message:
            "Invalid request: seeds: Too small: expected array to have >=1 items",
          issues: [
            {
              path: "seeds",
              message: "Too small: expected array to have >=1 items",
            },
          ],
        },
      });
    });

    it("turns a tool's isError result into a 409 with its text", async () => {
      const response = await handleApiV1Request(
        request("/api/v1/x"),
        routeReturning(() =>
          Promise.resolve({
            ok: true,
            result: {
              content: [{ type: "text", text: "Audit capacity reached." }],
              isError: true,
            },
          }),
        ),
      );
      expect(response.status).toBe(409);
      expect(await errorOf(response)).toEqual({
        error: { code: "TOOL_ERROR", message: "Audit capacity reached." },
      });
    });

    it.each([
      ["FORBIDDEN", undefined, 403],
      ["NOT_FOUND", "Audit a1 not found in this project.", 404],
      ["BACKLINKS_BILLING_ISSUE", undefined, 402],
      ["AUDIT_ALREADY_RUNNING", undefined, 409],
      ["RATE_LIMITED", undefined, 429],
      ["UPSTREAM_UNAVAILABLE", undefined, 503],
      ["VALIDATION_ERROR", "Unsupported language code.", 400],
      ["INTERNAL_ERROR", undefined, 500],
    ] as const)("maps %s to its HTTP status", async (code, message, status) => {
      const response = await handleApiV1Request(
        request("/api/v1/x"),
        routeReturning(() => Promise.reject(new AppError(code, message))),
      );
      expect(response.status).toBe(status);
      const body = await errorOf(response);
      expect(body.error.code).toBe(code);
      expect(body.error.message).toBeTruthy();
    });

    it("forwards the message of an expected error", async () => {
      const response = await handleApiV1Request(
        request("/api/v1/x"),
        routeReturning(() =>
          Promise.reject(
            new AppError("VALIDATION_ERROR", "Unsupported language code."),
          ),
        ),
      );
      expect((await errorOf(response)).error.message).toBe(
        "Unsupported language code.",
      );
    });

    it("keeps internal error messages out of the response", async () => {
      const forbidden = await handleApiV1Request(
        request("/api/v1/x"),
        routeReturning(() =>
          Promise.reject(
            new AppError("UPSTREAM_UNAVAILABLE", "upstream said 5xx: {secret}"),
          ),
        ),
      );
      expect((await errorOf(forbidden)).error.message).not.toContain("secret");

      const crash = await handleApiV1Request(
        request("/api/v1/x"),
        routeReturning(() => Promise.reject(new Error("db password=hunter2"))),
      );
      expect(crash.status).toBe(500);
      const body = await errorOf(crash);
      expect(body.error.code).toBe("INTERNAL_ERROR");
      expect(body.error.message).not.toContain("hunter2");
    });
  });
});

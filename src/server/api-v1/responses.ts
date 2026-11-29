import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import type { z } from "zod";
import { asAppError } from "@/server/lib/errors";
import {
  shouldCaptureAppErrorCode,
  type ErrorCode,
} from "@/shared/error-codes";

// Every error body is { error: { code, message } } (plus `issues` for invalid
// input), so a client can branch on `code` and show `message` as is.
type ErrorBody = {
  error: {
    code: string;
    message: string;
    issues?: { path: string; message: string }[];
  };
};

function json(
  status: number,
  body: unknown,
  headers?: Record<string, string>,
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", ...headers },
  });
}

export function errorResponse(
  status: number,
  code: string,
  message: string,
  headers?: Record<string, string>,
): Response {
  const body: ErrorBody = { error: { code, message } };
  return json(status, body, headers);
}

export function invalidInputResponse(issues: z.ZodError["issues"]): Response {
  const listed = issues.map((issue) => ({
    path: issue.path.map(String).join("."),
    message: issue.message,
  }));
  const body: ErrorBody = {
    error: {
      code: "VALIDATION_ERROR",
      message: `Invalid request: ${listed
        .map((issue) =>
          issue.path ? `${issue.path}: ${issue.message}` : issue.message,
        )
        .join("; ")}`,
      issues: listed,
    },
  };
  return json(400, body);
}

function textOf(result: CallToolResult): string {
  return result.content
    .flatMap((part) => (part.type === "text" ? [part.text] : []))
    .join("\n");
}

export function toolResultResponse(result: CallToolResult): Response {
  // A tool reports an expected failure as a result instead of throwing (today
  // only run_site_audit, when the account's audit capacity is used up). It
  // carries no structuredContent; its text says what to do.
  if (result.isError) {
    return errorResponse(
      409,
      "TOOL_ERROR",
      textOf(result) || "The request failed.",
    );
  }
  // Every tool exposed here declares an output schema, so this is the data.
  return json(200, result.structuredContent ?? { text: textOf(result) });
}

function statusForCode(code: ErrorCode): number {
  switch (code) {
    case "UNAUTHENTICATED":
      return 401;
    case "BACKLINKS_BILLING_ISSUE":
    case "AI_SEARCH_BILLING_ISSUE":
      return 402;
    case "FORBIDDEN":
      return 403;
    case "NOT_FOUND":
      return 404;
    case "AUDIT_CAPACITY_REACHED":
    case "AUDIT_ALREADY_RUNNING":
    case "CONFLICT":
      return 409;
    case "VALIDATION_ERROR":
    case "AUDIT_PAGE_LIMIT_EXCEEDED":
    case "CRAWL_TARGET_BLOCKED":
      return 400;
    case "RATE_LIMITED":
      return 429;
    case "UPSTREAM_UNAVAILABLE":
      return 503;
    default:
      return 500;
  }
}

// Messages for codes whose error carries no text written for the user.
const DEFAULT_MESSAGES: Partial<Record<ErrorCode, string>> = {
  FORBIDDEN:
    "This project doesn't exist, or this API key's workspace can't access it. List your projects with GET /api/v1/projects.",
  NOT_FOUND: "Not found.",
  RATE_LIMITED:
    "Too many requests to the SEO data provider. Try again shortly.",
  UPSTREAM_UNAVAILABLE:
    "The SEO data provider is unavailable right now. Try again shortly.",
};

/**
 * A thrown tool error as a response. The tool wrapper has already logged and
 * reported it. Like toClientError: user-facing messages of expected errors
 * pass through; anything else stays code-only, because internal messages can
 * leak upstream payloads or configuration.
 */
export function thrownErrorResponse(error: unknown): Response {
  const appError = asAppError(error);
  if (!appError) {
    return errorResponse(
      500,
      "INTERNAL_ERROR",
      "Something went wrong on Conqueror's side. Try again later.",
    );
  }
  const userMessage =
    !shouldCaptureAppErrorCode(appError.code) &&
    appError.message !== appError.code
      ? appError.message
      : undefined;
  return errorResponse(
    statusForCode(appError.code),
    appError.code,
    userMessage ?? DEFAULT_MESSAGES[appError.code] ?? appError.code,
  );
}

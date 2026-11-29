import {
  AiOptimizationApi,
  AppendixApi,
  BacklinksApi,
  BusinessDataApi,
  DataforseoLabsApi,
  KeywordsDataApi,
  OnPageApi,
  SerpApi,
} from "dataforseo-client";
import { AppError } from "@/server/lib/errors";
import { ownKeyRejection } from "@/server/lib/dataforseo/envelope";
import { getOptionalEnvValue } from "@/server/lib/runtime-env";
import type { ErrorCode } from "@/shared/error-codes";

const API_BASE = "https://api.dataforseo.com";
const MAX_DATAFORSEO_ERROR_PAYLOAD_LENGTH = 1600;
// Safety ceiling on any live call (Lighthouse is the slowest, ~tens of seconds).
const DATAFORSEO_REQUEST_TIMEOUT_MS = 60_000;
// Retry idempotent reads on transient 5xx. Total attempts = retries + 1; the
// shared request-timeout signal still caps overall wall time.
const DATAFORSEO_MAX_RETRIES = 2;
const DATAFORSEO_RETRY_BACKOFF_MS = 250;

/**
 * Translates a DataForSEO HTTP/task failure into a product-specific AppError
 * (e.g. "billing issue", "backlinks not enabled"). Returns null when the
 * failure isn't one this classifier recognises, so the caller can fall back to
 * a generic error. See {@link createDataforseoAccountClassifier}.
 */
export type DataforseoErrorClassifier = (
  status: number | undefined,
  details: string,
  path: string,
) => AppError | null;

function formatDataforseoErrorPayload(value: unknown): string {
  const text =
    typeof value === "string"
      ? value
      : (() => {
          try {
            return JSON.stringify(value);
          } catch {
            return String(value);
          }
        })();

  return text.length > MAX_DATAFORSEO_ERROR_PAYLOAD_LENGTH
    ? `${text.slice(0, MAX_DATAFORSEO_ERROR_PAYLOAD_LENGTH)}... [truncated]`
    : text;
}

// DataForSEO error bodies are JSON with a human-readable `status_message`.
function readDataforseoStatusMessage(rawText: string): string | undefined {
  try {
    const body: unknown = JSON.parse(rawText);
    if (
      typeof body === "object" &&
      body !== null &&
      "status_message" in body &&
      typeof body.status_message === "string"
    ) {
      return body.status_message;
    }
  } catch {
    // Not JSON — fall through.
  }
  return undefined;
}

function formatDataforseoRequestPath(url: RequestInfo): string {
  const rawUrl = typeof url === "string" ? url : url.url;
  try {
    return new URL(rawUrl).pathname;
  } catch {
    return rawUrl;
  }
}

/**
 * Google SERP parameters DataForSEO retired: from 2026-11-30 12:00 UTC a task
 * carrying any of them is rejected with a validation error. We no longer set
 * them, but dataforseo-client 2.0.x still writes `"stop_crawl_on_match": null`
 * into every Google organic request (live and task_post), so they are removed
 * from every SERP body on the way out.
 */
const RETIRED_SERP_PARAMS = new Set([
  "stop_crawl_on_match",
  "target_search_mode",
  "find_targets_in",
  "ignore_targets_in",
]);

/**
 * A SERP request body (a JSON array of task objects) without the retired
 * parameters. Anything else, or a body with none of them, is returned as is.
 */
function withoutRetiredSerpParams(
  path: string,
  body: BodyInit | null | undefined,
): BodyInit | null | undefined {
  if (!path.startsWith("/v3/serp/") || typeof body !== "string") return body;
  let tasks: unknown;
  try {
    tasks = JSON.parse(body);
  } catch {
    return body;
  }
  if (!Array.isArray(tasks)) return body;
  let removed = false;
  const cleaned = tasks.map((task: unknown) => {
    if (typeof task !== "object" || task === null) return task;
    const entries = Object.entries(task);
    const kept = entries.filter(([key]) => !RETIRED_SERP_PARAMS.has(key));
    if (kept.length === entries.length) return task;
    removed = true;
    return Object.fromEntries(kept);
  });
  return removed ? JSON.stringify(cleaned) : body;
}

/**
 * The single authenticated `fetch` used by every DataForSEO SDK call. Throws on
 * non-2xx so the SDK's own `ApiException` path never fires; task-level failures
 * (which return HTTP 200) are handled downstream by {@link assertOk}. An
 * optional classifier maps recognised HTTP failures to product errors.
 */
function createAuthenticatedFetch(classify?: DataforseoErrorClassifier) {
  return async (url: RequestInfo, init?: RequestInit): Promise<Response> => {
    // The env key is already stored base64-encoded (login:password).
    const apiKey = await getOptionalEnvValue("DATAFORSEO_API_KEY");
    if (!apiKey) {
      throw new AppError(
        "DATAFORSEO_AUTH_FAILED",
        "No DataForSEO credentials configured. Set DATAFORSEO_API_KEY to the base64 of your DataForSEO login:password.",
      );
    }
    const headers = new Headers(init?.headers);
    headers.set("Authorization", `Basic ${apiKey}`);
    // Resolve the signal once so retries share the overall request timeout
    // rather than restarting a fresh 60s budget on each attempt.
    const signal =
      init?.signal ?? AbortSignal.timeout(DATAFORSEO_REQUEST_TIMEOUT_MS);
    const body = withoutRetiredSerpParams(
      formatDataforseoRequestPath(url),
      init?.body,
    );

    for (let attempt = 0; ; attempt++) {
      const response = await fetch(url, { ...init, body, headers, signal });
      if (response.ok) return response;

      // Transient upstream 5xx on an idempotent read -> back off and retry.
      if (response.status >= 500 && attempt < DATAFORSEO_MAX_RETRIES) {
        await new Promise((resolve) =>
          setTimeout(resolve, DATAFORSEO_RETRY_BACKOFF_MS * (attempt + 1)),
        );
        continue;
      }

      const rawText = await response.text();
      const path = formatDataforseoRequestPath(url);
      const classified = classify?.(response.status, rawText, path);
      if (classified) throw classified;

      // 401 keeps its own code so a bad key gets its own message. 429 and 5xx
      // already say the right thing.
      if (
        response.status !== 401 &&
        response.status !== 429 &&
        response.status < 500
      ) {
        throw ownKeyRejection(
          readDataforseoStatusMessage(rawText) ?? `HTTP ${response.status}`,
        );
      }

      const code: ErrorCode =
        response.status >= 500
          ? "UPSTREAM_UNAVAILABLE"
          : response.status === 429
            ? "RATE_LIMITED"
            : response.status === 401
              ? "DATAFORSEO_AUTH_FAILED"
              : "INTERNAL_ERROR";
      const error = new AppError(
        code,
        `DataForSEO HTTP ${response.status} on ${path}`,
        {
          provider: "dataforseo",
          providerStatus: String(response.status),
          providerPath: path,
          responseBody: formatDataforseoErrorPayload(rawText),
        },
      );
      error.name = "DataForSEOHttpError";
      throw error;
    }
  };
}

function http(classify?: DataforseoErrorClassifier) {
  return { fetch: createAuthenticatedFetch(classify) };
}

// Per-section API factories. Each is created per-request so the auth secret is
// read lazily (it lives in the Worker env, not in module scope).
export const labsApi = () => new DataforseoLabsApi(API_BASE, http());
export const keywordsDataApi = () => new KeywordsDataApi(API_BASE, http());
export const serpApi = () => new SerpApi(API_BASE, http());
export const businessDataApi = () => new BusinessDataApi(API_BASE, http());
export const onPageApi = () => new OnPageApi(API_BASE, http());
// Account/appendix data (spend, balance, rates). userData() is FREE ($0) and
// read-only — do NOT wire it through metering.
export const appendixApi = () => new AppendixApi(API_BASE, http());
export const backlinksApi = (classify?: DataforseoErrorClassifier) =>
  new BacklinksApi(API_BASE, http(classify));
export const aiOptimizationApi = (classify?: DataforseoErrorClassifier) =>
  new AiOptimizationApi(API_BASE, http(classify));

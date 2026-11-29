import { MAX_AUDIT_PAGES } from "@/shared/audit-limits";
import { isErrorCode, type ErrorCode } from "@/shared/error-codes";

const STANDARD_MESSAGES: Record<ErrorCode, string> = {
  UNAUTHENTICATED: "Please sign in and try again.",
  AUTH_CONFIG_MISSING:
    "Conqueror auth is not configured. Follow the README setup steps for Cloudflare Access.",
  FORBIDDEN: "You do not have access to this resource.",
  NOT_FOUND: "The requested resource was not found.",
  AUDIT_CAPACITY_REACHED:
    "You've reached audit capacity for your account. Delete old audits from your projects to start a new one.",
  AUDIT_PAGE_LIMIT_EXCEEDED: `Audits are limited to ${MAX_AUDIT_PAGES.toLocaleString()} pages.`,
  AUDIT_ALREADY_RUNNING:
    "You already have an audit running. Wait for it to finish or delete it before starting another.",
  VALIDATION_ERROR: "Please check your input and try again.",
  CRAWL_TARGET_BLOCKED: "This crawl target is blocked by security policy.",
  BACKLINKS_BILLING_ISSUE:
    "The configured DataForSEO account has a billing or balance issue. Check its balance in your DataForSEO dashboard.",
  BACKLINKS_NOT_ENABLED:
    "Your DataForSEO account doesn't have Backlinks activated. Activate it in your DataForSEO dashboard.",
  AI_SEARCH_BILLING_ISSUE:
    "The configured DataForSEO account has a billing or balance issue. Check its balance in your DataForSEO dashboard.",
  AI_SEARCH_NOT_ENABLED:
    "Your DataForSEO account doesn't have AI Optimization activated. Activate it in your DataForSEO dashboard.",
  DATAFORSEO_AUTH_FAILED:
    "DataForSEO rejected the API key. Check that DATAFORSEO_API_KEY is the base64 of your DataForSEO login:password.",
  DATAFORSEO_REQUEST_REJECTED: "Your DataForSEO account rejected the request.",
  RATE_LIMITED: "Too many requests. Please wait and try again.",
  UPSTREAM_UNAVAILABLE:
    "The data provider is temporarily unavailable. Please retry in a moment.",
  CONFLICT: "This request conflicts with existing data.",
  INTERNAL_ERROR:
    "An unexpected error occurred. Please check server logs and try again.",
};

// Server errors arrive as a bare "CODE", or as "CODE: reason" when the code is
// an expected user error whose message is safe to show (see toClientError).
function parseCodedMessage(
  message: string,
): { code: ErrorCode; reason?: string } | null {
  const sep = message.indexOf(": ");
  const head = sep === -1 ? message : message.slice(0, sep);
  if (!isErrorCode(head)) return null;
  return {
    code: head,
    reason: sep === -1 ? undefined : message.slice(sep + 2),
  };
}

export function getStandardErrorMessage(
  error: unknown,
  fallback: string = STANDARD_MESSAGES.INTERNAL_ERROR,
): string {
  if (!(error instanceof Error)) return fallback;
  const coded = parseCodedMessage(error.message);
  if (coded) return coded.reason || STANDARD_MESSAGES[coded.code];
  if (error.message) return error.message;
  return fallback;
}

export function getErrorCode(error: unknown): ErrorCode | null {
  if (!(error instanceof Error)) return null;
  return parseCodedMessage(error.message)?.code ?? null;
}

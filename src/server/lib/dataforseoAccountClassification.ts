import { AppError } from "@/server/lib/errors";
import type { ErrorCode } from "@/shared/error-codes";

const BILLING_SIGNALS = [
  "insufficient funds",
  "balance is too low",
  "payment required",
  "billing",
  "balance",
  "problem billing",
  "recharged",
];

const BILLING_STATUS_CODES = new Set([40200, 40210, 402]);

// DataForSEO's 40204 reads "Access denied. Visit Plans and Subscriptions to
// activate your subscription and get access to this API". Kept narrow on
// purpose: broad words like "plan" also turn up in unrelated messages.
const ACCESS_SIGNALS = [
  "access denied",
  "activate your subscription",
  "plans and subscriptions",
];

const ACCESS_STATUS_CODES = new Set([40204, 403]);

type DataforseoAccountClassifier = (
  status: number | undefined,
  details: string,
  path: string,
) => AppError | null;

/**
 * Maps DataForSEO account-level failures for a given API section to typed
 * errors: a depleted balance, or the section not being activated on the
 * account. A shared deployment-wide account is expected to have every
 * section, but an org's own DataForSEO account may not — Backlinks is a
 * separate subscription there. So "not activated" is only classified on an
 * org's own key; on the shared key it stays an unrecognised failure, which the
 * operator should investigate.
 */
export function createDataforseoAccountClassifier(config: {
  pathPrefix: string;
  billingIssueCode: ErrorCode;
  billingIssueMessage: string;
  notEnabledCode: ErrorCode;
  notEnabledMessage: string;
}): DataforseoAccountClassifier {
  return (status, details, path) => {
    if (!path.includes(config.pathPrefix)) return null;

    const text = details.toLowerCase();
    const matchesBillingStatus =
      status != null && BILLING_STATUS_CODES.has(status);
    const matchesBillingText = BILLING_SIGNALS.some((signal) =>
      text.includes(signal),
    );
    if (matchesBillingStatus || matchesBillingText) {
      return new AppError(config.billingIssueCode, config.billingIssueMessage);
    }

    const matchesAccessStatus =
      status != null && ACCESS_STATUS_CODES.has(status);
    const matchesAccessText = ACCESS_SIGNALS.some((signal) =>
      text.includes(signal),
    );
    if (matchesAccessStatus || matchesAccessText) {
      return new AppError(config.notEnabledCode, config.notEnabledMessage);
    }

    return null;
  };
}

/** Better Auth providerId for the Google connection behind BOTH Search Console
 *  and Analytics. Kept in `shared` so both server (auth config, API clients) and
 *  client (connect button) can reference it without importing the server-only
 *  auth config.
 *
 *  The value still reads "google-search-console" because every existing grant is
 *  stored against that string — renaming it would orphan each connected account
 *  and silently break the integration. It covers Analytics too, via the scopes
 *  below. */
export const GSC_OAUTH_PROVIDER_ID = "google-search-console";

/** Identity scopes. Always requested: the connected account's email is shown on
 *  the card and used to group properties by Google account. */
const GOOGLE_IDENTITY_SCOPES = ["openid", "email", "profile"] as const;

export const SEARCH_CONSOLE_SCOPE =
  "https://www.googleapis.com/auth/webmasters.readonly";
export const ANALYTICS_SCOPE =
  "https://www.googleapis.com/auth/analytics.readonly";

/**
 * Everything the provider may ever ask for.
 *
 * Google treats Search Console and Analytics as separate sensitive scopes but
 * grants them together, so one approval can connect both. This is the ceiling,
 * not what every request asks for — a single connect button narrows it with
 * {@link googleScopesFor}, so "Connect Search Console" does not quietly ask for
 * Analytics as well.
 *
 * A grant issued before a scope was added simply lacks it until the user
 * connects that integration, which is why each card offers to connect rather
 * than assuming the grant already covers it.
 */
export const GSC_OAUTH_SCOPES = [
  ...GOOGLE_IDENTITY_SCOPES,
  SEARCH_CONSOLE_SCOPE,
  ANALYTICS_SCOPE,
] as const;

/** Which Google integrations a single connect button asks for. */
export type GoogleConnectTarget = "search-console" | "analytics" | "both";

/**
 * The scopes one connect button should request.
 *
 * Narrowing matters for honesty as much as privilege: a button labelled
 * "Connect Search Console" that also asked for Analytics would be asking for
 * more than it says. Connecting the second integration later adds its scope to
 * the same grant, so nothing is lost by starting narrow.
 */
export function googleScopesFor(target: GoogleConnectTarget): string[] {
  const identity = [...GOOGLE_IDENTITY_SCOPES];
  if (target === "search-console") return [...identity, SEARCH_CONSOLE_SCOPE];
  if (target === "analytics") return [...identity, ANALYTICS_SCOPE];
  return [...identity, SEARCH_CONSOLE_SCOPE, ANALYTICS_SCOPE];
}

/**
 * A Search Console property as a user thinks of it: "example.com".
 *
 * Google verifies each protocol separately and a domain property on top, so one
 * site is listed as "http://example.com/", "https://example.com/" and
 * "sc-domain:example.com". Those three share a label, which is what lets the
 * picker collapse them to a single row. The path is kept — "example.com/blog"
 * really is a different property — and so is the host, since www and apex are
 * separate properties with separate data.
 *
 * Display only: the stored siteUrl stays verbatim, because the API matches it
 * byte-for-byte.
 */
export function gscSiteLabel(siteUrl: string): string {
  if (siteUrl.startsWith("sc-domain:")) {
    return siteUrl.slice("sc-domain:".length).trim().toLowerCase();
  }
  try {
    const url = new URL(siteUrl);
    return `${url.host}${url.pathname}`.replace(/\/$/, "").toLowerCase();
  } catch {
    return siteUrl.toLowerCase();
  }
}

export const GSC_SELF_HOSTED_SETUP_DOCS_URL =
  "https://github.com/Shipper-dot-now/conqueror-seo/blob/main/docs/SELF_HOSTING_GOOGLE_SEARCH_CONSOLE.md";

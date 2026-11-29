const OAUTH_AUTHORIZE_PATH = "/api/auth/oauth2/authorize";
const OAUTH_SIGNED_QUERY_END = "sig";
const OAUTH_AUTHORIZE_MARKERS = ["response_type", "client_id", "redirect_uri"];

// Any absolute origin works here; it is never emitted, only compared against.
const ORIGIN_PROBE = "https://auth-redirect.invalid";

/**
 * Reduces a caller-supplied redirect to a path we are willing to send a browser
 * to, or "/" when it isn't one. Attacker-controlled in the cases that matter —
 * it arrives as the `redirect` query param on the auth routes and reaches
 * `window.location.replace` (verify-email) and Better Auth's `callbackURL`.
 *
 * The leading-slash checks alone are not enough. WHATWG URL parsing treats
 * backslashes as slashes for special schemes, so "/\evil.test" has ONE leading
 * slash but resolves with host `evil.test` — it passes a `startsWith("//")`
 * test and then navigates off-origin. Rather than blocklisting backslashes
 * (which would also reject a legitimate one inside a query string, where the
 * parser leaves it alone), resolve the value and require the origin to survive.
 *
 * Returns the caller's string untouched when it is safe, so callers that
 * compare against their own input keep working.
 */
export function normalizeAuthRedirect(value: string | null | undefined) {
  if (!value || !value.startsWith("/") || value.startsWith("//")) {
    return "/";
  }

  let resolved: URL;
  try {
    resolved = new URL(value, ORIGIN_PROBE);
  } catch {
    return "/";
  }
  if (resolved.origin !== ORIGIN_PROBE) {
    return "/";
  }

  return value;
}

export function getOAuthSignedQuery(search: string | null | undefined) {
  if (!search) return null;

  const params = new URLSearchParams(search);
  if (
    !params.has(OAUTH_SIGNED_QUERY_END) ||
    !OAUTH_AUTHORIZE_MARKERS.every((marker) => params.has(marker))
  ) {
    return null;
  }

  // Better Auth signs the authorize params it appends to `loginPage`.
  // Preserve only the signed segment through `sig`; any later params belong to
  // the app page URL and must not be folded into the OAuth continuation.
  const signedParams = new URLSearchParams();
  for (const [key, value] of params.entries()) {
    signedParams.append(key, value);
    if (key === OAUTH_SIGNED_QUERY_END) break;
  }

  return signedParams.toString();
}

export function getOAuthAuthorizeRedirectFromSearch(
  search: string | null | undefined,
) {
  const signedQuery = getOAuthSignedQuery(search);
  return signedQuery ? `${OAUTH_AUTHORIZE_PATH}?${signedQuery}` : null;
}

export function getAuthRedirectFromSearch(
  search: string | null | undefined,
  redirect: string | null | undefined,
) {
  return (
    getOAuthAuthorizeRedirectFromSearch(search) ??
    normalizeAuthRedirect(redirect)
  );
}

export function getCurrentAuthRedirect(
  redirect: string | null | undefined,
  location: Pick<Location, "search"> | null | undefined = typeof window !==
  "undefined"
    ? window.location
    : null,
) {
  return getAuthRedirectFromSearch(location?.search, redirect);
}

export function getCurrentAuthRedirectFromHref(href: string) {
  const url = new URL(href, "https://conqueror.local");
  return normalizeAuthRedirect(`${url.pathname}${url.search}${url.hash}`);
}

export function getSignInSearch(redirectTo: string) {
  return redirectTo === "/" ? {} : { redirect: redirectTo };
}

export function getVerifyEmailSearch(
  email: string | undefined,
  redirectTo: string,
) {
  const search: { email?: string; redirect?: string } = {};
  if (email) search.email = email;
  if (redirectTo !== "/") search.redirect = redirectTo;
  return search;
}

export function getSignInHref(redirectTo: string) {
  const search = getSignInSearch(redirectTo);
  if (!("redirect" in search)) {
    return "/sign-in";
  }

  return `/sign-in?redirect=${encodeURIComponent(search.redirect ?? "/")}`;
}

export function getSignInHrefForLocation(location: {
  pathname: string;
  search: string;
  hash?: string;
}) {
  return getSignInHref(
    normalizeAuthRedirect(
      `${location.pathname}${location.search}${location.hash ?? ""}`,
    ),
  );
}

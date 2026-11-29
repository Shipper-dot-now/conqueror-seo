/**
 * Analytics rides on the same Google grant as Search Console.
 *
 * It used to be its own provider, on the assumption Google would insist on a
 * separate consent for the Analytics scope. It does not — both scopes can be
 * requested together — so one approval now connects both, and a user who
 * connects either gets the other for free.
 *
 * Re-exported rather than redefined so the two can never drift apart: the
 * stored grant is keyed by this string, and a second copy that fell out of sync
 * would read tokens that do not exist.
 */
export { GSC_OAUTH_PROVIDER_ID as GOOGLE_OAUTH_PROVIDER_ID } from "@/shared/gsc";

/**
 * A GA4 property as the API addresses it: the bare numeric id.
 *
 * The Admin API returns properties as the resource name "properties/123456789"
 * while the Data API wants the id on its own in the path. We store the bare id
 * and add the prefix at call time, so nothing downstream has to remember which
 * shape it is holding.
 */
export function ga4PropertyIdFromResourceName(resourceName: string): string {
  return resourceName.startsWith("properties/")
    ? resourceName.slice("properties/".length)
    : resourceName;
}

/**
 * A property as a user thinks of it: "Acme Marketing Site (123456789)".
 *
 * Display names are not unique — an account can hold several properties called
 * "Website" — so the id stays in the label to keep the picker unambiguous.
 */
export function ga4PropertyLabel(
  displayName: string | null,
  propertyId: string,
): string {
  const name = displayName?.trim();
  return name ? `${name} (${propertyId})` : `Property ${propertyId}`;
}

export const GA4_SELF_HOSTED_SETUP_DOCS_URL =
  "https://github.com/Shipper-dot-now/conqueror-seo/blob/main/docs/SELF_HOSTING_GOOGLE_ANALYTICS.md";

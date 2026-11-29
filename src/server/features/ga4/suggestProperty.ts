import { createGa4Client } from "@/server/lib/ga4Client";
import { isSameSite } from "@/shared/site-match";

// Finding the Analytics property that IS the project's site, so the picker can
// open with it already chosen.
//
// Unlike Search Console, where a property is literally a domain, a GA4 property
// listing carries only an id and a display name. The site URL lives on the
// property's web data stream, which is a separate call each — so this costs one
// request per property and is bounded and skipped accordingly.

/**
 * Above this many properties we do not go looking.
 *
 * An agency grant can hold hundreds, and a pre-selection is a convenience: it
 * is not worth hundreds of requests, nor the wait before the picker renders.
 * They pick from the list, exactly as they do today.
 */
const MAX_PROPERTIES_TO_PROBE = 30;

type PropertyRef = { accountId: string; propertyId: string };

/**
 * The property whose web stream is `projectDomain`, or null.
 *
 * Null is a perfectly good answer and the common one: a project with no domain
 * yet, a site nobody has a property for, a Firebase-made property carrying no
 * URL at all. The picker then opens empty, which is what it does today.
 *
 * Failures are swallowed per property rather than aborting: this decides a
 * default selection, and a picker that fails to render because one property in
 * a list of twelve was deleted an hour ago would be far worse than a picker
 * with nothing pre-selected.
 */
export async function findPropertyForDomain(input: {
  userId: string;
  projectDomain: string | null;
  candidates: PropertyRef[];
}): Promise<PropertyRef | null> {
  if (!input.projectDomain) return null;
  if (input.candidates.length === 0) return null;
  if (input.candidates.length > MAX_PROPERTIES_TO_PROBE) return null;

  const matches = await Promise.all(
    input.candidates.map(async (candidate) => {
      try {
        const client = createGa4Client({
          userId: input.userId,
          ga4AccountId: candidate.accountId,
        });
        const urls = await client.listWebStreamUrls(candidate.propertyId);
        return urls.some((url) => isSameSite(url, input.projectDomain))
          ? candidate
          : null;
      } catch {
        return null;
      }
    }),
  );

  // First in the order the picker shows them, so the suggestion is predictable
  // when a domain somehow appears on two properties (a staging duplicate, or a
  // property somebody rebuilt).
  return matches.find((match) => match !== null) ?? null;
}

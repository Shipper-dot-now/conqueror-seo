// Deciding whether a Search Console property or an Analytics stream is the
// site a project is about.
//
// Used to PRE-SELECT, never to bind. A wrong guess costs the user a change in a
// dropdown; a wrong bind costs them a connection to somebody else's data. So
// this leans strict, and answers "no idea" rather than guessing.

/**
 * The comparable host of anything that names a site.
 *
 * Handles the three shapes this has to eat: a Search Console domain property
 * ("sc-domain:example.com"), a URL-prefix property or stream URL
 * ("https://www.example.com/"), and a bare domain as typed into project
 * settings ("Example.com "). `www` goes because nobody means it as a
 * distinction, and a trailing dot because a fully-qualified name is the same
 * host.
 */
export function siteHost(value: string | null | undefined): string | null {
  const trimmed = value?.trim().toLowerCase();
  if (!trimmed) return null;

  const withoutPrefix = trimmed.startsWith("sc-domain:")
    ? trimmed.slice("sc-domain:".length)
    : trimmed;

  const withScheme = /^[a-z][a-z\d+.-]*:\/\//.test(withoutPrefix)
    ? withoutPrefix
    : `https://${withoutPrefix}`;

  try {
    const host = new URL(withScheme).hostname.replace(/\.$/, "");
    const bare = host.startsWith("www.") ? host.slice(4) : host;
    // A host with no dot is not a site anyone means here (localhost, a typo,
    // an empty-ish value that still parsed).
    return bare.includes(".") ? bare : null;
  } catch {
    return null;
  }
}

/**
 * Whether `candidate` is the project's site.
 *
 * Exact host only. A Search Console domain property does cover its subdomains,
 * so blog.example.com's data lives under sc-domain:example.com — but "covers"
 * is not "is", and pre-selecting example.com for a project about
 * blog.example.com would quietly point every report at the wrong scope. The
 * user picks in that case, which is the right outcome for an ambiguous one.
 */
export function isSameSite(
  candidate: string | null | undefined,
  projectDomain: string | null | undefined,
): boolean {
  const a = siteHost(candidate);
  const b = siteHost(projectDomain);
  return a !== null && b !== null && a === b;
}

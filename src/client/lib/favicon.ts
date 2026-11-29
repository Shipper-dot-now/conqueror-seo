interface FaviconData {
  logoUrl: string;
  colors?: string;
}

export async function getProjectLogoAndColors(
  domain: string,
): Promise<FaviconData> {
  if (!domain) {
    return {
      logoUrl: "",
      // colors: generateFallbackColors("default"),
    };
  }

  // Ensure domain format
  let normalizedDomain = domain;
  if (
    !normalizedDomain.startsWith("http://") &&
    !normalizedDomain.startsWith("https://")
  ) {
    normalizedDomain = `https://${normalizedDomain}`;
  }

  const domainHost = new URL(normalizedDomain).hostname;

  // Try multiple favicon sources
  const faviconUrls = [
    `https://${domainHost}/favicon.ico`,
    `https://${domainHost}/favicon.png`,
    `https://${domainHost}/apple-touch-icon.png`,
    `https://www.google.com/s2/favicons?domain=${domainHost}&sz=128`,
  ];

  for (const url of faviconUrls) {
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(3000) });
      if (
        response.ok &&
        response.headers.get("content-type")?.includes("image")
      ) {
        // const colors = await extractDominantColor(url);
        return {
          logoUrl: url,
          // colors,
        };
      }
    } catch {
      continue;
    }
  }

  // Fallback to Google's favicon API
  const fallbackUrl = `https://www.google.com/s2/favicons?domain=${domainHost}&sz=128`;
  // const colors = generateFallbackColors(domainHost);

  return {
    logoUrl: fallbackUrl,
    // colors,
  };
}

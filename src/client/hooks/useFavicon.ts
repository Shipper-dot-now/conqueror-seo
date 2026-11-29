import { useQuery } from "@tanstack/react-query";
import { getProjectLogoAndColors } from "@/client/lib/favicon";

export function useFavicon(domain: string | null | undefined) {
  const normalizedDomain = domain || "";
  return useQuery({
    queryKey: ["favicon", normalizedDomain],
    queryFn: () => getProjectLogoAndColors(normalizedDomain),
    enabled: !!domain,
    staleTime: 1000 * 60 * 60 * 24, // 24 hours
    gcTime: 1000 * 60 * 60 * 24 * 7, // 7 days
  });
}

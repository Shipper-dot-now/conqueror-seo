import { useQuery } from "@tanstack/react-query";
import { getProjects } from "@/serverFunctions/projects";
import type { ProjectMarket } from "./types";

/** The project's default market, or undefined until the projects query resolves. */
export function useProjectMarket(projectId: string): ProjectMarket | undefined {
  const projectsQuery = useQuery({
    queryKey: ["projects"],
    queryFn: () => getProjects(),
  });

  return projectsQuery.data?.find((project) => project.id === projectId);
}

/**
 * The site this project is about, for pages that search any domain and can
 * offer the user's own as a starting point. Null when the project has none —
 * the field is optional. Shares the `projects` query with useProjectMarket, so
 * it costs no extra request.
 */
export function useProjectDomain(projectId: string): string | null {
  const projectsQuery = useQuery({
    queryKey: ["projects"],
    queryFn: () => getProjects(),
  });

  const domain = projectsQuery.data?.find(
    (project) => project.id === projectId,
  )?.domain;
  return domain?.trim() ? domain.trim() : null;
}

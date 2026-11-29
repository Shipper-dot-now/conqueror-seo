import { Link, useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { Check, ChevronsUpDown, Plus, Search, Settings } from "lucide-react";
import { useState, useMemo } from "react";
import { getProjects } from "@/serverFunctions/projects";
import { setLastProjectId } from "@/client/lib/active-project";
import { closeDropdown } from "@/client/lib/dropdown";
import { useSession } from "@/lib/auth-client";
import { ProjectLogo } from "@/client/components/ProjectLogo";
import type { ProjectSummary } from "./types";

// Shared empty list so `projects` keeps a stable identity while the query has
// no data — a fresh `[]` each render would defeat the filtering memo below.
const noProjects: ProjectSummary[] = [];

export function ProjectSwitcher({
  activeProjectId,
  onCloseDrawer,
}: {
  activeProjectId: string | null;
  onCloseDrawer?: () => void;
}) {
  const [searchQuery, setSearchQuery] = useState("");
  const navigate = useNavigate();
  const { data: session } = useSession();
  const email = session?.user?.email;

  const projectsQuery = useQuery({
    queryKey: ["projects"],
    queryFn: () => getProjects(),
  });

  const projects = projectsQuery.data ?? noProjects;
  const activeProject = projects.find((p) => p.id === activeProjectId) ?? null;

  const filteredProjects = useMemo(() => {
    if (!searchQuery.trim()) return projects;
    const query = searchQuery.toLowerCase();
    return projects.filter(
      (p) =>
        p.name.toLowerCase().includes(query) ||
        p.domain?.toLowerCase().includes(query),
    );
  }, [projects, searchQuery]);

  const handleSelect = (project: ProjectSummary) => {
    closeDropdown();
    onCloseDrawer?.();
    if (project.id === activeProjectId) return;
    setLastProjectId(project.id);
    void navigate({
      to: "/p/$projectId",
      params: { projectId: project.id },
    });
  };

  return (
    <div className="dropdown w-full">
      <button
        type="button"
        tabIndex={0}
        aria-label="Switch project"
        className="flex w-full items-center gap-2 rounded-lg border border-base-300 bg-base-100 px-3 py-1.5 text-left transition-colors hover:border-base-content/25"
      >
        <ProjectLogo domain={activeProject?.domain} size="md" />
        <span className="min-w-0 flex-1">
          <span className="truncate text-sm font-medium text-base-content block">
            {activeProject?.name ?? "Select project"}
          </span>
          {activeProject?.domain ? (
            <span className="truncate text-xs font-normal text-base-content/50 block">
              {activeProject.domain}
            </span>
          ) : null}
        </span>
        <ChevronsUpDown className="size-3.5 shrink-0 text-base-content/40" />
      </button>

      <div
        tabIndex={0}
        className="dropdown-content z-30 w-full overflow-hidden rounded-box border border-base-300 bg-base-100 shadow-lg"
      >
        <div className="border-b border-base-300 p-2">
          <div className="flex items-center gap-2 rounded-lg bg-base-200 px-2.5 py-1.5">
            <Search className="size-3.5 text-base-content/40 shrink-0" />
            <input
              type="text"
              placeholder="Find website..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-base-content/40"
              autoFocus
            />
          </div>
        </div>

        <div className="space-y-0.5 p-2">
          {filteredProjects.map((project) => {
            const isActive = project.id === activeProjectId;
            return (
              <button
                key={project.id}
                type="button"
                onClick={() => handleSelect(project)}
                className={`flex w-full items-center gap-3 rounded-lg px-2 py-2 text-sm transition-colors ${
                  isActive ? "bg-primary/10" : "hover:bg-base-200"
                }`}
              >
                <ProjectLogo domain={project.domain} size="md" />
                <span
                  className={`flex-1 truncate text-left ${isActive ? "font-semibold text-primary" : ""}`}
                >
                  {project.name}
                </span>
                {isActive ? (
                  <Check className="size-4 text-primary shrink-0" />
                ) : null}
              </button>
            );
          })}

          {filteredProjects.length === 0 && (
            <p className="px-2 py-3 text-center text-sm text-base-content/50">
              No websites found
            </p>
          )}
        </div>

        <div className="border-t border-base-300 p-2">
          <button
            type="button"
            onClick={() => {
              closeDropdown();
              onCloseDrawer?.();
              void navigate({ to: "/projects" });
            }}
            className="flex w-full items-center gap-2 rounded-lg px-2 py-2 text-sm font-semibold text-primary transition-colors hover:bg-primary/10"
          >
            <Plus className="size-4" />
            Add website
          </button>

          <Link
            to="/projects"
            onClick={() => {
              closeDropdown();
              onCloseDrawer?.();
            }}
            className="flex items-center gap-2 rounded-lg px-2 py-2 text-sm text-base-content/70 transition-colors hover:bg-base-200"
          >
            <Settings className="size-4" />
            Manage websites
          </Link>
        </div>

        {email && (
          <div className="flex items-center gap-2 border-t border-base-300 px-4 py-3 text-sm text-base-content/60">
            <div className="size-6 rounded-full bg-base-content shrink-0" />
            <span className="truncate text-xs">{email}</span>
          </div>
        )}
      </div>
    </div>
  );
}

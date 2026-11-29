import { useMutation, useQuery } from "@tanstack/react-query";
import { Check, ChevronsUpDown, Plus } from "lucide-react";
import { useState } from "react";
import { closeDropdown } from "@/client/lib/dropdown";
import { getStandardErrorMessage } from "@/client/lib/error-messages";
import { getWorkspaces, switchWorkspace } from "@/serverFunctions/workspaces";
import {
  canWrite,
  ORGANIZATION_ROLE_LABELS,
} from "@/shared/organization-roles";

type Workspace = Awaited<ReturnType<typeof getWorkspaces>>[number];

/**
 * A workspace's logo, or its initial when it has none.
 *
 * Circular, matching Vercel's team switcher. An earlier version used a square
 * to separate org from person; Vercel uses circles for both and relies on
 * position instead, and following the reference beats inventing a convention.
 */
function WorkspaceAvatar({
  name,
  logo,
}: {
  name: string;
  logo?: string | null;
}) {
  if (logo) {
    return (
      <img
        src={logo}
        alt=""
        className="size-6 shrink-0 rounded-full object-cover"
      />
    );
  }

  return (
    <div className="flex size-6 shrink-0 items-center justify-center rounded-full bg-primary/10 text-[11px] font-semibold uppercase text-primary">
      {name.trim().charAt(0) || "W"}
    </div>
  );
}

// Stable identity while the query has no data, so the render below doesn't
// churn on a fresh [] each pass.
const noWorkspaces: Workspace[] = [];

// A full reload rather than a router navigation. The active workspace is
// server-side session state, and every cached query in memory — websites,
// billing, keywords — belongs to the workspace being left. Reloading is the one
// cheap way to be sure none of it leaks across the boundary.
function reloadIntoWorkspace() {
  window.location.assign("/");
}

/**
 * Switches which workspace (organization) the whole app is scoped to.
 *
 * Deliberately shaped like an account control — square monogram, no border —
 * rather than like the website switcher below it, which is a bordered pill.
 * Two identically-styled dropdowns stacked up read as siblings, and nobody
 * could tell which scope they were changing; Notion and shadcn's sidebar both
 * put the workspace control at the top of the sidebar in this account-level
 * shape, with the inner navigation styled differently.
 *
 * Rendered only for people who actually have somewhere to switch to. Creating a
 * workspace lives in the account menu at the foot of the sidebar, so anyone
 * with just one workspace never sees a second dropdown at all.
 */
export function WorkspaceSwitcher({
  onCloseDrawer,
  onCreateWorkspace,
}: {
  onCloseDrawer?: () => void;
  /**
   * Opens the create-workspace modal, which the sidebar owns rather than this
   * component: daisyUI holds a dropdown open while focus is inside it, so a
   * modal rendered in here would keep the menu open underneath itself.
   */
  onCreateWorkspace: () => void;
}) {
  const [error, setError] = useState<string>();

  const workspacesQuery = useQuery({
    queryKey: ["workspaces"],
    queryFn: () => getWorkspaces(),
  });

  const workspaces = workspacesQuery.data ?? noWorkspaces;
  const activeWorkspace = workspaces.find((workspace) => workspace.isActive);

  const switchMutation = useMutation({
    mutationFn: (organizationId: string) =>
      switchWorkspace({ data: { organizationId } }),
    onSuccess: reloadIntoWorkspace,
    onError: (mutationError) =>
      setError(getStandardErrorMessage(mutationError)),
  });

  const isBusy = switchMutation.isPending;

  // A read-only seat in someone else's workspace still can't spend, and a new
  // workspace is billable — so the affordance follows the same gate the server
  // function does rather than offering an action that will be refused.
  const canCreate = canWrite(activeWorkspace?.role ?? "client");

  // Rendered even with a single workspace: the dropdown is where creating one
  // lives, so hiding it would make that undiscoverable — Vercel shows the team
  // switcher to solo accounts for the same reason. Nothing renders before the
  // list arrives, to avoid a flash of the fallback name.
  if (workspaces.length === 0) {
    return null;
  }

  const activeName = activeWorkspace?.name ?? "Workspace";

  return (
    <div className="dropdown w-full">
      <button
        type="button"
        tabIndex={0}
        aria-label="Switch workspace"
        className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left transition-colors hover:bg-base-200"
      >
        <WorkspaceAvatar name={activeName} logo={activeWorkspace?.logo} />
        <span className="min-w-0 flex-1 truncate text-sm font-semibold text-base-content">
          {activeName}
        </span>
        <ChevronsUpDown className="size-3.5 shrink-0 text-base-content/40" />
      </button>

      <div
        tabIndex={0}
        className="dropdown-content z-30 w-full overflow-hidden rounded-box border border-base-300 bg-base-100 shadow-lg"
      >
        {error ? (
          <p className="border-b border-base-300 px-3 py-2 text-xs text-error">
            {error}
          </p>
        ) : null}

        <div className="space-y-0.5 p-2">
          {workspaces.map((workspace) => (
            <button
              key={workspace.id}
              type="button"
              disabled={isBusy}
              onClick={() => {
                setError(undefined);
                closeDropdown();
                onCloseDrawer?.();
                if (workspace.isActive) return;
                switchMutation.mutate(workspace.id);
              }}
              className={`flex w-full items-center gap-3 rounded-lg px-2 py-2 text-sm transition-colors ${
                workspace.isActive ? "bg-primary/10" : "hover:bg-base-200"
              }`}
            >
              <WorkspaceAvatar name={workspace.name} logo={workspace.logo} />
              <span className="min-w-0 flex-1 text-left">
                <span
                  className={`block truncate ${workspace.isActive ? "font-semibold text-primary" : ""}`}
                >
                  {workspace.name}
                </span>
                <span className="block truncate text-xs font-normal text-base-content/50">
                  {ORGANIZATION_ROLE_LABELS[workspace.role]}
                </span>
              </span>
              {workspace.isActive ? (
                <Check className="size-4 shrink-0 text-primary" />
              ) : null}
            </button>
          ))}
        </div>

        {canCreate ? (
          <div className="border-t border-base-300 p-2">
            <button
              type="button"
              onClick={() => {
                // Close the menu explicitly rather than relying on the click's
                // focus change to do it, so the state is the same whether or
                // not the browser focuses a clicked button.
                closeDropdown();
                onCloseDrawer?.();
                onCreateWorkspace();
              }}
              className="flex w-full items-start gap-3 rounded-lg px-2 py-2 text-left transition-colors hover:bg-base-200"
            >
              <Plus className="mt-0.5 size-4 shrink-0 text-base-content/60" />
              <span className="min-w-0">
                <span className="block text-sm font-medium">
                  Create workspace
                </span>
                <span className="block text-xs text-base-content/50">
                  A separate client or team, billed on its own.
                </span>
              </span>
            </button>
          </div>
        ) : null}
      </div>
    </div>
  );
}

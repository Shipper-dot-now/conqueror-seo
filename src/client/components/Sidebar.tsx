import { Link } from "@tanstack/react-router";
import type { LinkOptions } from "@tanstack/react-router";
import { type ComponentType, type ReactNode, useState } from "react";
import { Code, LogOut, PanelLeftClose, Settings, X } from "lucide-react";
import { getProjectNavGroups } from "@/client/navigation/items";
import { ProjectSwitcher } from "@/client/features/projects/ProjectSwitcher";
import { WorkspaceSwitcher } from "@/client/features/workspaces/WorkspaceSwitcher";
import { CreateWorkspaceModal } from "@/client/features/workspaces/CreateWorkspaceModal";
import { ThemePreferenceMenuItems } from "@/client/components/ThemePreferenceMenuItems";
import { Avatar } from "@/client/components/Avatar";
import { closeDropdown } from "@/client/lib/dropdown";
import { signOutAndRedirect, useSession } from "@/lib/auth-client";
import { isHostedClientAuthMode } from "@/lib/auth-mode";

interface SidebarProps {
  projectId: string | null;
  onNavigate?: () => void;
  // Dismisses the mobile drawer. Mobile only.
  onClose?: () => void;
  // Hides the nav on desktop, leaving the shell's toggle gutter behind.
  onCollapse?: () => void;
}

const navItemBaseClass =
  "relative flex items-center gap-2.5 rounded-md px-3 py-1.5 text-sm text-base-content/70";

// Hover uses a lighter tint than the active background (bg-base-300/50) so a
// hovered item next to the active one stays visually distinct instead of
// merging into a single block.
const navItemClass = `${navItemBaseClass} transition-colors hover:bg-base-300/30 hover:text-base-content`;

const navItemActiveProps = {
  // Keep the active tint on hover so the active item does not fall back to the
  // lighter hover background of navItemClass.
  className:
    "bg-base-300/50 hover:bg-base-300/50 font-medium text-base-content",
};

function SidebarNavLink({
  icon: Icon,
  label,
  onNavigate,
  linkProps,
  badge,
  exact = false,
}: {
  icon: ComponentType<{ className?: string }>;
  label: string;
  onNavigate?: () => void;
  linkProps: LinkOptions;
  badge?: ReactNode;
  // Home is the project root: without exact it would stay active everywhere.
  exact?: boolean;
}) {
  return (
    <Link
      onClick={onNavigate}
      activeOptions={{ exact, includeSearch: false }}
      {...linkProps}
      className={navItemClass}
      activeProps={navItemActiveProps}
    >
      {({ isActive }: { isActive: boolean }) => (
        <>
          {isActive ? (
            <div className="absolute left-0 top-1 bottom-1 w-[3px] rounded-r-full bg-primary" />
          ) : null}
          <Icon className="h-4 w-4 shrink-0" />
          <span className="truncate">{label}</span>
          {badge}
        </>
      )}
    </Link>
  );
}

export function Sidebar({
  projectId,
  onNavigate,
  onClose,
  onCollapse,
}: SidebarProps) {
  const navGroups = [...(projectId ? getProjectNavGroups(projectId) : [])];
  // Owned here rather than inside the switcher: daisyUI holds a dropdown open
  // while focus sits anywhere inside it, so a modal rendered within the menu
  // would keep it open underneath and flash it back when the modal closes.
  const [isCreateWorkspaceOpen, setIsCreateWorkspaceOpen] = useState(false);

  return (
    <div className="flex h-full w-60 flex-col bg-base-200">
      <div className="flex items-center justify-between px-4 pb-2 pt-3">
        <Link to="/" onClick={onNavigate} className="flex items-center gap-2">
          <img src="/logo.png" alt="Conqueror" className="h-8 w-8 " />
          <span className="text-base font-semibold text-base-content pb-1">
            Conqueror
          </span>
        </Link>
        {onClose ? (
          <button
            type="button"
            onClick={onClose}
            className="btn btn-ghost btn-sm btn-circle"
            aria-label="Close sidebar"
          >
            <X className="h-5 w-5" />
          </button>
        ) : null}
        {onCollapse ? (
          <button
            type="button"
            onClick={onCollapse}
            className="btn btn-ghost btn-sm btn-circle hidden text-base-content/50 hover:text-base-content md:inline-flex"
            aria-label="Hide sidebar"
            aria-expanded
            title="Hide sidebar (Ctrl/⌘B)"
          >
            <PanelLeftClose className="h-5 w-5" />
          </button>
        ) : null}
      </div>

      {/* Workspace above website: the outer scope first. Switching workspace
          changes which websites exist, so the two read top-down. They are
          styled deliberately unalike — the workspace is an account-level
          control, the website a content selector — but share this gutter so
          their edges line up. */}
      <div className="space-y-1 px-3 pb-1">
        <WorkspaceSwitcher
          onCloseDrawer={onNavigate}
          onCreateWorkspace={() => setIsCreateWorkspaceOpen(true)}
        />
        <ProjectSwitcher
          activeProjectId={projectId}
          onCloseDrawer={onNavigate}
        />
      </div>

      {isCreateWorkspaceOpen ? (
        <CreateWorkspaceModal onClose={() => setIsCreateWorkspaceOpen(false)} />
      ) : null}

      <nav className="min-h-0 flex-1 overflow-y-auto px-2 py-2">
        {navGroups.map((group, index) => (
          <div key={group.label ?? index} className="mb-1">
            {group.label ? (
              <div className="px-3 pb-1 pt-3 text-xs font-semibold uppercase tracking-wider text-base-content/40">
                {group.label}
              </div>
            ) : null}
            {group.items.map((item) => {
              const { icon, label, ...linkProps } = item;
              return (
                <SidebarNavLink
                  key={linkProps.to}
                  icon={icon}
                  label={label}
                  onNavigate={onNavigate}
                  linkProps={linkProps}
                  exact={linkProps.to === "/p/$projectId"}
                />
              );
            })}
          </div>
        ))}

        {/* Developers shares the toolbox row geometry so the icon rail lines up,
            but a hairline separates it so it does not read as another tool. */}
        <div className="mt-3 border-t border-base-300 pt-2">
          <SidebarNavLink
            icon={Code}
            label="Developers"
            onNavigate={onNavigate}
            linkProps={{ to: "/ai" }}
          />
        </div>
      </nav>

      <SidebarFooter onNavigate={onNavigate} />
    </div>
  );
}

function SidebarFooter({ onNavigate }: { onNavigate?: () => void }) {
  const { data: session } = useSession();
  const isHostedMode = isHostedClientAuthMode();
  const email = session?.user?.email;
  const image = session?.user?.image;

  const closeMenu = () => {
    closeDropdown();
    onNavigate?.();
  };

  return (
    <div className="shrink-0 border-t border-base-300 px-2 py-2 pb-safe">
      {email ? (
        <div className="dropdown dropdown-top w-full">
          <button
            type="button"
            tabIndex={0}
            className={`${navItemClass} w-full`}
            aria-label="Open account menu"
          >
            <Avatar src={image} alt={email} size="sm" />
            <span className="truncate text-sm" data-ph-mask>
              {email}
            </span>
          </button>
          <ul
            tabIndex={0}
            className="dropdown-content z-30 menu mb-1 w-56 rounded-box border border-base-300 bg-base-100 p-2 shadow-lg"
          >
            <li>
              <Link to="/settings" onClick={closeMenu}>
                <Settings className="h-4 w-4" />
                Settings
              </Link>
            </li>
            <ThemePreferenceMenuItems />
            {isHostedMode ? (
              <>
                <li
                  aria-hidden
                  className="pointer-events-none my-1 h-px bg-base-300 p-0"
                />
                <li>
                  <button
                    type="button"
                    className="text-error"
                    onClick={() => signOutAndRedirect()}
                  >
                    <LogOut className="h-4 w-4" />
                    Sign out
                  </button>
                </li>
              </>
            ) : null}
          </ul>
        </div>
      ) : (
        <SidebarNavLink
          icon={Settings}
          label="Settings"
          onNavigate={onNavigate}
          linkProps={{ to: "/settings" }}
        />
      )}
    </div>
  );
}

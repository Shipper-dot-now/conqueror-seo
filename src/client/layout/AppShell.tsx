import * as React from "react";
import { Link, useLocation } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { Menu, PanelLeft } from "lucide-react";
import {
  MissingSeoSetupModal,
  MobileSidebarDrawer,
  SeoApiStatusBanners,
} from "@/client/layout/AppShellParts";
import { Sidebar } from "@/client/components/Sidebar";
import { getSeoApiKeyStatus } from "@/serverFunctions/config";
import { getProjects } from "@/serverFunctions/projects";
import { getLastProjectId } from "@/client/lib/active-project";
import { getNavCollapsed, setNavCollapsed } from "@/client/lib/nav-collapse";

const DATAFORSEO_HELP_PATH = "/help/dataforseo-api-key";

export function AuthenticatedAppLayout({
  children,
  projectId,
  banner,
}: {
  children: React.ReactNode;
  projectId?: string;
  banner?: React.ReactNode;
}) {
  const location = useLocation();
  const [drawerOpen, setDrawerOpen] = React.useState(false);
  // Desktop nav collapse. Read synchronously on first render for the same
  // reason as the remembered project id below — the tree is client-only, so
  // this avoids painting a 240px nav that immediately disappears.
  const [navCollapsed, setNavCollapsedState] = React.useState(() =>
    getNavCollapsed(),
  );
  const toggleNav = React.useCallback(() => {
    const next = !navCollapsed;
    setNavCollapsedState(next);
    setNavCollapsed(next);
  }, [navCollapsed]);
  const setupModalRef = React.useRef<HTMLDivElement | null>(null);
  const [showMissingSeoApiKeyModal, setShowMissingSeoApiKeyModal] =
    React.useState(false);
  // On non-project pages (e.g. /settings) there's no projectId in the URL, so
  // derive one for the nav/switcher: prefer the last-visited project, else the
  // most recent. The whole app tree is client-only (see root ClientOnly), so we
  // can read localStorage synchronously during the first render — this lets the
  // sidebar show the full project nav on the very first paint instead of briefly
  // flashing only the always-visible Connect group while projects load.
  const projectsQuery = useQuery({
    queryKey: ["projects"],
    queryFn: () => getProjects(),
    enabled: !projectId,
  });
  const [rememberedProjectId] = React.useState<string | null>(() =>
    getLastProjectId(),
  );
  const fallbackProjects = projectsQuery.data ?? [];
  const fallbackProjectId =
    fallbackProjects.find((project) => project.id === rememberedProjectId)
      ?.id ??
    fallbackProjects[0]?.id ??
    null;
  // Once the projects list loads, fallbackProjectId is the validated choice
  // (remembered-if-valid, else most recent). Before it loads, fall back to the
  // remembered id so the project nav renders immediately; a stale id here only
  // builds links that self-correct via the route guard once data arrives.
  const sidebarProjectId =
    projectId ?? fallbackProjectId ?? rememberedProjectId;
  const seoApiKeyStatusQuery = useQuery({
    queryKey: ["seoApiKeyStatus"],
    queryFn: () => getSeoApiKeyStatus(),
  });
  const isSeoApiKeyConfigured = seoApiKeyStatusQuery.data?.configured ?? null;
  const seoApiKeyStatusError = seoApiKeyStatusQuery.isError;

  React.useEffect(() => {
    if (seoApiKeyStatusQuery.isError) {
      setShowMissingSeoApiKeyModal(false);
      return;
    }

    if (!seoApiKeyStatusQuery.isSuccess) return;
    setShowMissingSeoApiKeyModal(!seoApiKeyStatusQuery.data.configured);
  }, [
    location.pathname,
    seoApiKeyStatusQuery.data,
    seoApiKeyStatusQuery.isError,
    seoApiKeyStatusQuery.isSuccess,
  ]);

  // Cmd/Ctrl+B toggles the nav, the convention in Codex, VS Code and Linear.
  // Skipped while typing so it never fires mid-message in the Agent composer.
  React.useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "b" && event.key !== "B") return;
      if (!(event.metaKey || event.ctrlKey) || event.altKey || event.shiftKey) {
        return;
      }
      const target = event.target;
      if (
        target instanceof HTMLElement &&
        (target.isContentEditable ||
          target instanceof HTMLInputElement ||
          target instanceof HTMLTextAreaElement)
      ) {
        return;
      }
      event.preventDefault();
      toggleNav();
    };

    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [toggleNav]);

  const shouldShowMissingSeoApiKeyModal =
    showMissingSeoApiKeyModal && location.pathname !== DATAFORSEO_HELP_PATH;

  const shouldShowSeoApiWarning =
    !seoApiKeyStatusError &&
    isSeoApiKeyConfigured === false &&
    !shouldShowMissingSeoApiKeyModal;

  React.useEffect(() => {
    if (!shouldShowMissingSeoApiKeyModal) return;

    setupModalRef.current?.focus();

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setShowMissingSeoApiKeyModal(false);
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [shouldShowMissingSeoApiKeyModal]);

  return (
    <div className="flex h-[100dvh] bg-base-200">
      {/* Collapsing slides the nav out rather than dropping it: the column
          animates 240px → 36px while the nav keeps its full width inside and
          gets clipped, so its contents slide left instead of reflowing into a
          narrower box. What's left is the shell background continuing past the
          content panel's edge, holding the way back — a column of its own
          rather than a button floating over the panel, because every page puts
          a heading (or, on the Agent route, the new-chat button) in exactly
          that corner. The hidden side is `inert` at each end, so tabbing never
          reaches whichever control is faded out. */}
      <div
        className={`relative hidden shrink-0 overflow-hidden transition-[width] duration-200 ease-out motion-reduce:transition-none md:block ${
          navCollapsed ? "w-9" : "w-60"
        }`}
      >
        <div
          className={`h-full w-60 transition-opacity duration-150 motion-reduce:transition-none ${
            navCollapsed ? "opacity-0" : "opacity-100"
          }`}
          inert={navCollapsed}
        >
          <Sidebar projectId={sidebarProjectId} onCollapse={toggleNav} />
        </div>

        {/* Fades in only after the column has finished narrowing, so the two
            controls never overlap mid-animation. */}
        <div
          className={`absolute left-0 top-3 flex w-9 justify-center transition-opacity duration-150 motion-reduce:transition-none ${
            navCollapsed ? "opacity-100 delay-150" : "opacity-0"
          }`}
          inert={!navCollapsed}
        >
          {/* A native title rather than the daisyUI tooltip: the clipping that
              makes the slide work would cut the tooltip bubble off too. */}
          <button
            type="button"
            onClick={toggleNav}
            className="btn btn-ghost btn-sm btn-square text-base-content/50 hover:text-base-content"
            aria-label="Show sidebar"
            aria-expanded={false}
            title="Show sidebar (Ctrl/⌘B)"
          >
            <PanelLeft className="h-5 w-5" />
          </button>
        </div>
      </div>

      <div className="flex min-w-0 flex-1 flex-col">
        <MobileTopBar
          drawerOpen={drawerOpen}
          onOpenDrawer={() => setDrawerOpen(true)}
        />

        {/* PostHog-style cutout: the main content sits on a raised panel with a
            thin strip of the sidebar background above it and a hairline border. */}
        <div className="flex min-h-0 flex-1 flex-col md:pt-2">
          <div className="flex min-h-0 flex-1 flex-col overflow-hidden bg-base-100 md:rounded-tl-lg md:border-l md:border-t md:border-base-300">
            <SeoApiStatusBanners
              shouldShowSeoApiWarning={shouldShowSeoApiWarning}
              seoApiKeyStatusError={seoApiKeyStatusError}
            />

            {banner}

            <div className="min-h-0 flex-1 overflow-auto">{children}</div>
          </div>
        </div>
      </div>

      <MobileSidebarDrawer
        open={drawerOpen}
        projectId={sidebarProjectId}
        onClose={() => setDrawerOpen(false)}
      />

      <MissingSeoSetupModal
        ref={setupModalRef}
        isOpen={shouldShowMissingSeoApiKeyModal}
        onClose={() => setShowMissingSeoApiKeyModal(false)}
      />
    </div>
  );
}

function MobileTopBar({
  drawerOpen,
  onOpenDrawer,
}: {
  drawerOpen: boolean;
  onOpenDrawer: () => void;
}) {
  return (
    <div className="flex shrink-0 items-center gap-1 border-b border-base-300 bg-base-100 px-2 py-1.5 md:hidden">
      <button
        type="button"
        className="btn btn-square btn-ghost btn-sm"
        aria-label="Toggle sidebar"
        aria-expanded={drawerOpen}
        onClick={onOpenDrawer}
      >
        <Menu className="h-5 w-5" />
      </button>
      <Link to="/" className="ml-1 font-semibold text-base-content">
        Conqueror
      </Link>
    </div>
  );
}

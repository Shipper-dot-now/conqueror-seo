import { Link } from "@tanstack/react-router";
import { Clock, Globe, History, Link2, Sparkles, X } from "lucide-react";
import { normalizeDomainTarget } from "@/client/features/domain/utils";
import { useProjectDomain } from "@/client/features/projects/useProjectMarket";
import type { BacklinksSearchHistoryItem } from "@/client/hooks/useBacklinksSearchHistory";

type Props = {
  projectId: string;
  history: BacklinksSearchHistoryItem[];
  historyLoaded: boolean;
  onRemoveHistoryItem: (timestamp: number) => void;
};

/** The project's own site as a one-click starting point, in its own card so it
 *  reads as an offer rather than a hint inside the empty prompt. Site-wide
 *  scope matches how the dashboard already links into this page. */
function StartWithYourSiteCard({
  projectId,
  domain,
}: {
  projectId: string;
  domain: string;
}) {
  return (
    <section
      data-testid="backlinks-start-with-your-site"
      className="rounded-2xl border border-base-300 bg-base-100 p-5 md:p-6"
    >
      <div className="mb-4 flex flex-wrap items-center gap-x-2 gap-y-1">
        <Sparkles className="size-4 text-primary" />
        <span className="text-sm font-medium text-base-content">
          Start with your site
        </span>
        <span className="text-sm text-base-content/50">
          or search any domain above
        </span>
      </div>
      <div className="flex items-center gap-3 rounded-lg border border-base-300 bg-base-100 p-3">
        <Globe className="size-4 shrink-0 text-base-content/40" />
        <div className="min-w-0 flex-1">
          <p className="truncate font-medium text-base-content">{domain}</p>
          <p className="truncate text-sm text-base-content/60">
            Backlinks and referring domains
          </p>
        </div>
        <Link
          to="/p/$projectId/backlinks"
          params={{ projectId }}
          search={(prev) => ({
            ...prev,
            target: domain,
            scope: "domain" as const,
            tab: undefined,
            page: undefined,
            sort: undefined,
            order: undefined,
          })}
          replace
          data-testid="backlinks-analyze-project-domain"
          className="btn btn-primary btn-sm shrink-0"
          aria-label={`Analyze ${domain}`}
        >
          Analyze
        </Link>
      </div>
    </section>
  );
}

export function BacklinksHistorySection({
  projectId,
  history,
  historyLoaded,
  onRemoveHistoryItem,
}: Props) {
  const projectDomain = useProjectDomain(projectId);

  if (!historyLoaded) {
    return null;
  }

  // The project's domain is stored under a loose schema and is never checked
  // against a real hostname, so it can be something no lookup can run on.
  // Offering it then would spend a click on a guaranteed error.
  const offerableDomain = projectDomain
    ? normalizeDomainTarget(projectDomain)
    : null;

  if (history.length === 0) {
    // The search box takes any target, so the project's own site is an offer,
    // not an assumption — one click, never run on their behalf. Only when
    // there is nothing to offer does the bare prompt stand alone.
    return offerableDomain ? (
      <StartWithYourSiteCard projectId={projectId} domain={offerableDomain} />
    ) : (
      <section className="rounded-2xl border border-dashed border-base-300 bg-base-100/70 p-6 text-center text-base-content/55 space-y-2">
        <Link2 className="size-9 mx-auto opacity-35" />
        <p className="text-base font-medium text-base-content/80">
          Enter a domain or URL to get started
        </p>
      </section>
    );
  }

  return (
    <section className="rounded-2xl border border-base-300 bg-base-100 p-5 md:p-6">
      <div className="flex items-center justify-between mb-4">
        <div className="flex items-center gap-2">
          <History className="size-4 text-base-content/45" />
          <span className="text-sm text-base-content/60">
            {history.length} recent search{history.length !== 1 ? "es" : ""}
          </span>
        </div>
      </div>

      <div className="grid gap-2">
        {history.map((item) => (
          <div
            key={item.timestamp}
            className="group flex items-center gap-2 rounded-lg border border-base-300 bg-base-100 p-2"
          >
            <Link
              to="/p/$projectId/backlinks"
              params={{ projectId }}
              search={(prev) => ({
                ...prev,
                target: item.target,
                scope: item.scope,
                tab: undefined,
                page: undefined,
                sort: undefined,
                order: undefined,
              })}
              replace
              className="flex min-w-0 flex-1 items-center gap-3 rounded-md px-1 py-1 text-left transition-colors hover:bg-base-200"
            >
              <Clock className="size-4 text-base-content/40 shrink-0" />
              <div className="min-w-0">
                <p className="font-medium text-base-content truncate">
                  {item.target}
                </p>
                <p className="text-sm text-base-content/60 truncate">
                  {item.scope === "domain" ? "Site-wide" : "Exact page"}
                </p>
              </div>
            </Link>
            <div className="flex items-center gap-2 shrink-0">
              <span className="text-xs text-base-content/40">
                {new Date(item.timestamp).toLocaleDateString(undefined, {
                  month: "short",
                  day: "numeric",
                })}
              </span>
              <button
                type="button"
                className="btn btn-ghost btn-xs opacity-0 group-hover:opacity-100 p-1"
                onClick={() => onRemoveHistoryItem(item.timestamp)}
              >
                <X className="size-3" />
              </button>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}

import { Clock, History, Sparkles, X } from "lucide-react";
import { Globe } from "lucide-react";
import { normalizeDomainTarget } from "@/client/features/domain/utils";
import type { DomainHistoryItem } from "@/client/features/domain/types";

type Props = {
  history: DomainHistoryItem[];
  historyLoaded: boolean;
  /** The project's own site, offered as a starting point. Null when unset. */
  projectDomain: string | null;
  onRemoveHistoryItem: (timestamp: number) => void;
  onSelectHistoryItem: (item: DomainHistoryItem) => void;
  onAnalyzeDomain: (domain: string) => void;
};

/** The project's own site as a one-click starting point, in its own card so it
 *  reads as an offer rather than a hint inside the empty prompt. */
function StartWithYourSiteCard({
  domain,
  onAnalyzeDomain,
}: {
  domain: string;
  onAnalyzeDomain: (domain: string) => void;
}) {
  return (
    <section
      data-testid="domain-start-with-your-site"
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
            Traffic, keywords, and top pages
          </p>
        </div>
        <button
          type="button"
          data-testid="domain-analyze-project-domain"
          className="btn btn-primary btn-sm shrink-0"
          aria-label={`Analyze ${domain}`}
          onClick={() => onAnalyzeDomain(domain)}
        >
          Analyze
        </button>
      </div>
    </section>
  );
}

export function DomainHistorySection({
  history,
  historyLoaded,
  projectDomain,
  onRemoveHistoryItem,
  onSelectHistoryItem,
  onAnalyzeDomain,
}: Props) {
  if (!historyLoaded) {
    return null;
  }

  // The project's domain is stored under a loose schema and is never checked
  // against a real hostname, so it can be something no search can run on.
  // Offering it then would render a button that silently does nothing.
  const offerableDomain = projectDomain
    ? normalizeDomainTarget(projectDomain)
    : null;

  if (history.length === 0) {
    // The search box takes any domain, so the project's own site is an offer,
    // not an assumption — one click, never run on their behalf. Only when
    // there is nothing to offer does the bare prompt stand alone.
    return offerableDomain ? (
      <StartWithYourSiteCard
        domain={offerableDomain}
        onAnalyzeDomain={onAnalyzeDomain}
      />
    ) : (
      <section className="rounded-2xl border border-dashed border-base-300 bg-base-100/70 p-6 text-center text-base-content/55 space-y-2">
        <Globe className="size-9 mx-auto opacity-35" />
        <p className="text-base font-medium text-base-content/80">
          Enter a domain to get started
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
            <button
              type="button"
              className="flex min-w-0 flex-1 items-center gap-3 rounded-md px-1 py-1 text-left transition-colors hover:bg-base-200"
              onClick={() => onSelectHistoryItem(item)}
            >
              <Clock className="size-4 text-base-content/40 shrink-0" />
              <div className="min-w-0">
                <p className="font-medium text-base-content truncate">
                  {item.domain}
                </p>
                <p className="text-sm text-base-content/60 truncate">
                  {item.subdomains ? "Include subdomains" : "Root domain only"}
                </p>
              </div>
            </button>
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

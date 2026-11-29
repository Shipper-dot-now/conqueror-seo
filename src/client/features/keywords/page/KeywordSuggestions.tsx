import { useMemo } from "react";
import { Link } from "@tanstack/react-router";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Bookmark, Globe, LineChart, Search, Sparkles } from "lucide-react";
import { formatCompactNumber } from "@/client/features/keywords/utils";
import { getKeywordSuggestions } from "@/serverFunctions/keywords";
import { getDomainKeywordSuggestions } from "@/serverFunctions/domain";
import type {
  KeywordSuggestion,
  KeywordSuggestionSource,
} from "@/server/features/keywords/services/research/suggestions";

// Suggestions come from Search Console and the project's own data, neither of
// which changes more than daily.
const SUGGESTIONS_STALE_TIME_MS = 30 * 60 * 1000;
// Matches SUGGESTION_TARGET on the server: asking for more than is rendered
// would offer the paid domain lookup to fill rows nobody ever sees.
const VISIBLE_LIMIT = 5;

const SOURCE_ICONS: Record<KeywordSuggestionSource, typeof Search> = {
  "search-console": Search,
  tracked: LineChart,
  saved: Bookmark,
  domain: Globe,
};

type KeywordSuggestionsPanelState = ReturnType<
  typeof useKeywordSuggestionsPanel
>;

/**
 * The suggestions the research page offers before the user types. The caller
 * owns the query so it can tell whether the panel has anything to show — an
 * empty-state card underneath a full list would read as a contradiction.
 *
 * `enabled` is false once the user has a recent-searches list of their own:
 * that list is the better starting point, and asking for suggestions nobody
 * will see is a wasted round trip.
 */
export function useKeywordSuggestionsPanel(
  projectId: string,
  enabled: boolean,
) {
  const suggestionsQuery = useQuery({
    queryKey: ["keywordSuggestions", projectId],
    queryFn: () => getKeywordSuggestions({ data: { projectId } }),
    enabled,
    staleTime: SUGGESTIONS_STALE_TIME_MS,
    retry: false,
    refetchOnWindowFocus: false,
  });

  // The paid path, and the only one on this panel: a ranked-keywords lookup the
  // user asked for by clicking. Everything else here is free.
  const domainLookup = useMutation({
    mutationFn: (domain: string) =>
      getDomainKeywordSuggestions({ data: { projectId, domain } }),
  });

  const data = suggestionsQuery.data;

  const suggestions = useMemo<KeywordSuggestion[]>(() => {
    const fromDomainLookup: KeywordSuggestion[] = (domainLookup.data ?? []).map(
      (row) => ({
        keyword: row.keyword,
        locationCode: data?.locationCode ?? 2840,
        source: "domain",
        position: row.position,
        impressions: null,
        searchVolume: row.searchVolume,
      }),
    );

    // The server dedupes its own sources; the lookup's rows have never met
    // them, and a repeat would also collide on the React key.
    const seen = new Set<string>();
    return [...(data?.suggestions ?? []), ...fromDomainLookup]
      .filter((suggestion) => {
        const key = suggestion.keyword.toLowerCase();
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      })
      .slice(0, VISIBLE_LIMIT);
  }, [data, domainLookup.data]);

  const domain = data?.domain ?? null;
  // isSuccess, not data: a lookup that found nothing still counts as done, or
  // the button would sit there inviting a second identical charge.
  const showDomainLookup = Boolean(
    data?.canSuggestFromDomain && domain && !domainLookup.isSuccess,
  );
  const domainLookupFoundNothing =
    domainLookup.isSuccess && domainLookup.data.length === 0;

  return {
    projectId,
    // isLoading, not isPending: a disabled query stays pending forever, which
    // would leave the skeleton on screen for good.
    isLoading: suggestionsQuery.isLoading,
    suggestions,
    domain,
    showDomainLookup,
    domainLookupFoundNothing,
    domainLookup,
    // A failed query is not worth an error card — the search bar above still
    // works — so it simply means no panel.
    hasPanel:
      enabled &&
      (suggestionsQuery.isLoading ||
        suggestions.length > 0 ||
        showDomainLookup ||
        // The panel must not vanish on the click that emptied it: the user
        // paid for that answer and is owed the result, even a null one.
        domainLookupFoundNothing),
  };
}

/** Why this keyword is being offered, in the fewest words that stay true. */
function describeSuggestion(suggestion: KeywordSuggestion): string {
  const volume =
    suggestion.searchVolume == null
      ? null
      : `${formatCompactNumber(suggestion.searchVolume)}/mo`;
  const position =
    suggestion.position == null
      ? null
      : `Ranks #${Math.round(suggestion.position)}`;

  switch (suggestion.source) {
    case "search-console": {
      const impressions =
        suggestion.impressions == null
          ? null
          : `${formatCompactNumber(suggestion.impressions)} impressions`;
      return [position, impressions].filter(Boolean).join(" · ");
    }
    case "tracked":
      return ["Tracked", volume].filter(Boolean).join(" · ");
    case "saved":
      return ["Saved", volume].filter(Boolean).join(" · ");
    case "domain":
      return [position ?? "Your site ranks for this", volume]
        .filter(Boolean)
        .join(" · ");
  }
}

export function KeywordSuggestions({
  state,
}: {
  state: KeywordSuggestionsPanelState;
}) {
  const { projectId, domain, domainLookup, showDomainLookup, suggestions } =
    state;

  if (!state.hasPanel) return null;
  if (state.isLoading) return <SuggestionsSkeleton />;

  return (
    <section
      data-testid="keyword-suggestions"
      className="rounded-2xl border border-base-300 bg-base-100 p-5 md:p-6"
    >
      <div className="mb-4 flex flex-wrap items-center gap-x-2 gap-y-1">
        <Sparkles className="size-4 text-primary" />
        <span className="text-sm font-medium text-base-content">
          Start with these
        </span>
        <span className="text-sm text-base-content/50">
          based on how your site already performs
        </span>
      </div>

      <div className="grid gap-2">
        {suggestions.map((suggestion) => {
          const Icon = SOURCE_ICONS[suggestion.source];
          return (
            <Link
              key={`${suggestion.source}:${suggestion.keyword}`}
              from="/p/$projectId/keywords"
              to="/p/$projectId/keywords"
              params={{ projectId }}
              search={{ q: suggestion.keyword, loc: suggestion.locationCode }}
              replace
              className="flex items-center gap-3 rounded-lg border border-base-300 bg-base-100 p-3 text-left transition-colors hover:border-primary/40 hover:bg-base-200"
            >
              <Icon className="size-4 shrink-0 text-base-content/40" />
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium text-base-content">
                  {suggestion.keyword}
                </p>
                <p className="truncate text-sm text-base-content/60">
                  {describeSuggestion(suggestion)}
                </p>
              </div>
            </Link>
          );
        })}
      </div>

      {showDomainLookup && domain ? (
        <div className={suggestions.length > 0 ? "mt-4" : ""}>
          <p className="text-sm text-base-content/60">
            {suggestions.length > 0
              ? `Want more? We can look up what ${domain} already ranks for.`
              : `Connect Search Console for suggestions from your own traffic, or look up what ${domain} already ranks for.`}
          </p>
          <button
            type="button"
            className="btn btn-sm btn-outline mt-2"
            onClick={() => domainLookup.mutate(domain)}
            disabled={domainLookup.isPending}
          >
            {domainLookup.isPending ? (
              <span className="loading loading-spinner loading-xs" />
            ) : (
              <Globe className="size-4" />
            )}
            Suggest keywords from {domain}
          </button>
          {domainLookup.isError ? (
            <p className="mt-2 text-sm text-error">
              Could not read keywords for {domain}. Try again in a moment.
            </p>
          ) : null}
        </div>
      ) : null}

      {state.domainLookupFoundNothing ? (
        <div className={suggestions.length > 0 ? "mt-4" : ""}>
          <p className="text-sm text-base-content/60">
            No ranking keywords found for {domain} yet. Search for a keyword
            above to get started.
          </p>
        </div>
      ) : null}
    </section>
  );
}

function SuggestionsSkeleton() {
  return (
    <section className="rounded-2xl border border-base-300 bg-base-100 p-5 md:p-6">
      <div className="mb-4 flex items-center gap-2">
        <Sparkles className="size-4 text-base-content/30" />
        <span className="text-sm text-base-content/50">Start with these</span>
      </div>
      <div className="grid gap-2">
        {Array.from({ length: 3 }, (_, index) => (
          <div
            key={index}
            className="h-14.5 animate-pulse rounded-lg border border-base-300 bg-base-200/60"
          />
        ))}
      </div>
    </section>
  );
}

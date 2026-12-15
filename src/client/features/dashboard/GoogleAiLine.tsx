import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import {
  moreDetailsClass,
  PercentDelta,
} from "@/client/features/dashboard/cardParts";
import { formatCount } from "@/client/features/search-performance/SearchPerformanceColumns";
import { getSearchPerformanceReport } from "@/serverFunctions/searchPerformance";

/** "1 impression", "12 impressions". */
function countLabel(value: number, noun: string): string {
  return `${formatCount(value)} ${noun}${Math.round(value) === 1 ? "" : "s"}`;
}

/**
 * Google's AI answers (AI Overviews, AI Mode) for the same 28 days, from the
 * same Search Console property. Its own query so a slow or failed AI call
 * never holds up the main numbers above it.
 */
export function GoogleAiLine({ projectId }: { projectId: string }) {
  const aiQuery = useQuery({
    queryKey: ["dashboardGscGoogleAi", projectId],
    queryFn: () =>
      getSearchPerformanceReport({
        data: { projectId, dateRange: "last_28_days", scope: "generativeAi" },
      }),
  });
  const ai = aiQuery.data;
  if (aiQuery.isError || (ai && !ai.connected)) return null;

  return (
    <div className="mt-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-t border-base-300 pt-3 text-sm">
      <span className="font-medium">
        Google AI{" "}
        <span className="font-normal text-base-content/60">
          (AI Overviews, AI Mode)
        </span>
      </span>
      {aiQuery.isPending ? (
        <span className="skeleton h-4 w-40" aria-busy />
      ) : ai?.connected && ai.totals.impressions > 0 ? (
        <span className="flex flex-wrap items-center gap-x-3 tabular-nums">
          <span>
            {countLabel(ai.totals.impressions, "impression")}{" "}
            <PercentDelta
              current={ai.totals.impressions}
              previous={ai.prevTotals.impressions}
            />
          </span>
          <span>{countLabel(ai.totals.clicks, "click")}</span>
          <Link
            to="/p/$projectId/search-performance"
            params={{ projectId }}
            search={{ gscScope: "ai" }}
            className={moreDetailsClass}
          >
            Pages
          </Link>
        </span>
      ) : (
        <span className="text-base-content/60">
          Not seen in Google&apos;s AI answers yet
        </span>
      )}
    </div>
  );
}

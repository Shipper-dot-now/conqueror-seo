import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import {
  keepPreviousData,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { Download, Loader2, Sheet } from "lucide-react";
import { toast } from "sonner";
import { TableExportMenu } from "@/client/components/table/TableBulkActionBar";
import { TablePagination } from "@/client/components/table/TablePagination";
import { SearchConsoleConnectionCard } from "@/client/features/gsc/SearchConsoleConnectionCard";
import { SearchPerformanceLoadingState } from "@/client/features/search-performance/SearchPerformanceLoadingState";
import { ScopeSwitch } from "@/client/features/search-performance/SearchScopeSwitch";
import {
  ALL,
  buildFilterInput,
  DEVICE_OPTIONS,
  isDateRange,
  isDevice,
  RANGE_OPTIONS,
  tableQueryOptions,
} from "@/client/features/search-performance/searchPerformanceFilterOptions";
import {
  DimensionTable,
  exportDimensionRows,
  exportStriking,
  StrikingDistanceTable,
  TabButton,
  TotalsCards,
  type ExportTarget,
  type Tab,
} from "@/client/features/search-performance/SearchPerformanceParts";
import { getStandardErrorMessage } from "@/client/lib/error-messages";
import { countryNameFromAlpha3 } from "@/shared/country-names";
import {
  exportSearchPerformanceTable,
  getSearchPerformanceReport,
} from "@/serverFunctions/searchPerformance";
import {
  SEARCH_PERFORMANCE_DEFAULT_PAGE_SIZE,
  SEARCH_PERFORMANCE_PAGE_SIZES,
  type SearchPerformanceDateRange,
  type SearchPerformanceDevice,
  type SearchPerformanceScope,
  type SearchPerformanceTableDimension,
} from "@/types/schemas/search-performance";

function tabDimension(tab: Tab): SearchPerformanceTableDimension {
  return tab === "pages" ? "page" : "query";
}

export function SearchPerformancePage({
  projectId,
  initialScope = "overall",
}: {
  projectId: string;
  /** "generativeAi" opens the Google AI view (the dashboard links to it). */
  initialScope?: SearchPerformanceScope;
}) {
  const queryClient = useQueryClient();
  const [scope, setScope] = useState<SearchPerformanceScope>(initialScope);
  // Google AI data has pages but no queries or positions.
  const googleAi = scope === "generativeAi";
  const [range, setRange] =
    useState<SearchPerformanceDateRange>("last_28_days");
  const [device, setDevice] = useState<SearchPerformanceDevice | typeof ALL>(
    ALL,
  );
  const [country, setCountry] = useState<string>(ALL);
  const [tab, setTab] = useState<Tab>(googleAi ? "pages" : "striking");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState<number>(
    SEARCH_PERFORMANCE_DEFAULT_PAGE_SIZE,
  );

  const changeScope = (next: SearchPerformanceScope) => {
    setScope(next);
    // Google AI has only the Pages view, and its own country list.
    setTab(next === "generativeAi" ? "pages" : "striking");
    setCountry(ALL);
  };

  // Any change to the query set (tab, filters, page size) restarts at page 1.
  useEffect(() => {
    setPage(1);
  }, [tab, range, device, country, pageSize]);

  const filterInput = buildFilterInput(range, device, country, scope);
  // Zero totals under a filter mean the slice is empty, not that Search Console
  // has yet to report — the two need different words.
  const isFiltered = device !== ALL || country !== ALL;

  const reportQuery = useQuery({
    queryKey: ["searchPerformance", projectId, range, device, country, scope],
    queryFn: () =>
      getSearchPerformanceReport({ data: { projectId, ...filterInput } }),
    placeholderData: keepPreviousData,
  });
  const report = reportQuery.data;

  const isTableTab = tab === "queries" || tab === "pages";
  const dimension = tabDimension(tab);
  const tableQuery = useQuery({
    ...tableQueryOptions(projectId, dimension, page, pageSize, filterInput),
    enabled: report?.connected === true && isTableTab,
    placeholderData: keepPreviousData,
  });
  const tableData = tableQuery.data;
  const tableRows = tableData?.connected ? tableData.rows : [];
  const hasNextPage = tableData?.connected ? tableData.hasNextPage : false;

  // Warm the Queries tab (first page) as soon as the report connects so the tab
  // opens instantly instead of showing a spinner. Free first-party GSC data.
  useEffect(() => {
    if (report?.connected !== true) return;
    void queryClient.prefetchQuery(
      tableQueryOptions(
        projectId,
        scope === "generativeAi" ? "page" : "query",
        1,
        SEARCH_PERFORMANCE_DEFAULT_PAGE_SIZE,
        buildFilterInput(range, device, country, scope),
      ),
    );
  }, [
    report?.connected,
    projectId,
    range,
    device,
    country,
    scope,
    queryClient,
  ]);

  const handleExport = async (target: ExportTarget) => {
    if (!report?.connected) return;
    try {
      if (tab === "striking") {
        exportStriking(report, target);
        return;
      }
      const data = await exportSearchPerformanceTable({
        data: { projectId, dimension, ...filterInput },
      });
      exportDimensionRows(dimension, data.rows, report.range, target, googleAi);
    } catch (error) {
      toast.error(getStandardErrorMessage(error, "Export failed"));
    }
  };

  return (
    <div className="px-4 py-4 pb-24 overflow-auto md:px-6 md:py-6 md:pb-8">
      <div className="mx-auto max-w-7xl space-y-4">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <h1 className="text-2xl font-semibold">Search Performance</h1>
            <p className="text-sm text-base-content/70">
              {googleAi
                ? "Clicks, impressions and CTR from Google's AI answers (AI Overviews and AI Mode), from Google Search Console. Google doesn't share the searches or positions for AI answers."
                : "See your site's clicks, impressions, CTR, and position from Google Search Console."}
            </p>
            {report?.connected ? (
              <div className="mt-3">
                <ScopeSwitch scope={scope} onChange={changeScope} />
              </div>
            ) : null}
          </div>
          {report?.connected ? (
            <Link
              to="/p/$projectId/settings"
              params={{ projectId }}
              hash="search-console"
              className="link link-hover shrink-0 self-start text-sm font-medium text-base-content/60 transition-colors hover:text-base-content sm:mt-1"
            >
              Change property
            </Link>
          ) : null}
        </div>

        {reportQuery.isPending ? (
          <SearchPerformanceLoadingState />
        ) : reportQuery.isError ? (
          <div className="alert alert-error">
            <span className="text-sm">
              {getStandardErrorMessage(reportQuery.error)}
            </span>
          </div>
        ) : !report?.connected ? (
          <div className="max-w-2xl">
            <SearchConsoleConnectionCard
              projectId={projectId}
              disconnectedReason={report?.reason}
            />
          </div>
        ) : (
          <>
            <TotalsCards report={report} filtered={isFiltered} />
            <div className="overflow-hidden rounded-xl border border-base-300 bg-base-100">
              <div className="flex flex-col gap-3 border-b border-base-300 px-4 py-3 lg:flex-row lg:items-center lg:justify-between">
                <div role="tablist" className="tabs tabs-border w-fit">
                  {googleAi ? null : (
                    <>
                      <TabButton
                        active={tab === "striking"}
                        onClick={() => setTab("striking")}
                        label={`Striking distance (${report.strikingDistance.length})`}
                      />
                      <TabButton
                        active={tab === "queries"}
                        onClick={() => setTab("queries")}
                        label="Queries"
                      />
                    </>
                  )}
                  <TabButton
                    active={tab === "pages"}
                    onClick={() => setTab("pages")}
                    label="Pages"
                  />
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {reportQuery.isFetching && !reportQuery.isPending ? (
                    <Loader2 className="size-4 animate-spin text-base-content/40" />
                  ) : null}
                  <select
                    className="select select-bordered select-sm w-36"
                    value={device}
                    onChange={(event) => {
                      setDevice(
                        isDevice(event.target.value) ? event.target.value : ALL,
                      );
                    }}
                    aria-label="Device filter"
                  >
                    <option value={ALL}>All devices</option>
                    {DEVICE_OPTIONS.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                  <select
                    className="select select-bordered select-sm w-40"
                    value={country}
                    onChange={(event) => setCountry(event.target.value)}
                    aria-label="Country filter"
                  >
                    <option value={ALL}>All countries</option>
                    {report.countries.map((row) => (
                      <option key={row.key} value={row.key}>
                        {countryNameFromAlpha3(row.key)}
                      </option>
                    ))}
                  </select>
                  <select
                    className="select select-bordered select-sm w-36"
                    value={range}
                    onChange={(event) => {
                      if (isDateRange(event.target.value)) {
                        setRange(event.target.value);
                      }
                    }}
                    aria-label="Date range"
                  >
                    {RANGE_OPTIONS.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                  <TableExportMenu
                    buttonClassName="btn btn-ghost btn-sm gap-1"
                    actions={[
                      {
                        label: "Export to Sheets",
                        icon: <Sheet className="size-4" />,
                        onClick: () => void handleExport("sheets"),
                      },
                      {
                        label: "Download CSV",
                        icon: <Download className="size-4" />,
                        onClick: () => void handleExport("csv"),
                      },
                    ]}
                  />
                </div>
              </div>

              {tab === "striking" ? (
                <StrikingDistanceTable
                  projectId={projectId}
                  rows={report.strikingDistance}
                  hasAnyData={isFiltered || report.totals.impressions > 0}
                />
              ) : tableQuery.isPending ? (
                <div className="flex items-center gap-2 p-8 text-sm text-base-content/60">
                  <Loader2 className="size-4 animate-spin" /> Loading…
                </div>
              ) : tableQuery.isError ? (
                <div className="p-4">
                  <div className="alert alert-error">
                    <span className="text-sm">
                      {getStandardErrorMessage(tableQuery.error)}
                    </span>
                  </div>
                </div>
              ) : (
                <>
                  <div className="p-4">
                    <DimensionTable
                      rows={tableRows}
                      keyLabel={tab === "queries" ? "Query" : "Page"}
                      googleAi={googleAi}
                    />
                  </div>
                  <TablePagination
                    page={page}
                    pageSize={pageSize}
                    pageSizes={SEARCH_PERFORMANCE_PAGE_SIZES}
                    totalCount={null}
                    hasNextPage={hasNextPage}
                    isLoading={tableQuery.isFetching}
                    onPageChange={setPage}
                    onPageSizeChange={setPageSize}
                  />
                </>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}

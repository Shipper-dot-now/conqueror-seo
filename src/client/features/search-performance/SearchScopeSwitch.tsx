import type { SearchPerformanceScope } from "@/types/schemas/search-performance";

/** All Google Search, or only Google's AI answers (AI Overviews, AI Mode). */
export function ScopeSwitch({
  scope,
  onChange,
}: {
  scope: SearchPerformanceScope;
  onChange: (scope: SearchPerformanceScope) => void;
}) {
  return (
    <div role="tablist" className="tabs tabs-box tabs-sm w-fit">
      {(
        [
          ["overall", "All search"],
          ["generativeAi", "Google AI"],
        ] as const
      ).map(([id, label]) => (
        <button
          key={id}
          type="button"
          role="tab"
          aria-selected={scope === id}
          className={`tab ${scope === id ? "tab-active" : ""}`}
          onClick={() => onChange(id)}
        >
          {label}
        </button>
      ))}
    </div>
  );
}

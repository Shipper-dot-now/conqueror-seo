/**
 * Google Analytics' product mark: a dot and two ascending rounded bars, in the
 * amber and orange the product uses.
 *
 * Paired with SearchConsoleGlyph — the two sit next to each other wherever both
 * integrations are offered, and their whole job is to be distinguishable
 * without reading the label.
 */
export function AnalyticsGlyph({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 48 48"
      aria-hidden="true"
      focusable="false"
    >
      <rect x="32" y="6" width="10" height="36" rx="5" fill="#F9AB00" />
      <rect x="19" y="18" width="10" height="24" rx="5" fill="#E37400" />
      <circle cx="11" cy="37" r="5" fill="#E37400" />
    </svg>
  );
}

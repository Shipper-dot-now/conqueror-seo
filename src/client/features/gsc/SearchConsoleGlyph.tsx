/**
 * Google Search Console's product mark: a magnifying glass over two ascending
 * bars.
 *
 * Its own mark rather than the generic Google "G" because a card headed
 * "Google Search Console" sitting beside one headed "Google Analytics" has to
 * be tellable apart at a glance, and the same logo on both does the opposite.
 */
export function SearchConsoleGlyph({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 48 48"
      aria-hidden="true"
      focusable="false"
    >
      {/* Bars first: the glass overlaps them, so it has to paint on top. */}
      <rect x="34" y="10" width="10" height="26" rx="5" fill="#4285F4" />
      <rect x="22" y="18" width="10" height="18" rx="5" fill="#34A853" />

      {/* Handle, running down-left from the lens. */}
      <rect
        x="3.5"
        y="33"
        width="12"
        height="4.6"
        rx="2.3"
        transform="rotate(-45 3.5 33)"
        fill="#FBBC04"
      />

      {/* The lens. The red wedge is the part of it that overlaps the green bar,
          clipped to the lens circle so it cannot bleed past the rim. */}
      <circle cx="18" cy="28" r="8" fill="#FBBC04" />
      <clipPath id="conqueror-gsc-lens">
        <circle cx="18" cy="28" r="8" />
      </clipPath>
      <rect
        x="22"
        y="18"
        width="10"
        height="18"
        rx="5"
        fill="#EA4335"
        clipPath="url(#conqueror-gsc-lens)"
      />
    </svg>
  );
}

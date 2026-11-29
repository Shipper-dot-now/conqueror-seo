import { APP_NAME } from "@/shared/brand";

/**
 * The product mark shown on the pre-app screens (auth, onboarding, subscribe,
 * OAuth consent): the engraved medallion with the name stacked beneath it, set
 * in EB Garamond, the brand's display face.
 *
 * One stacked lockup at two sizes rather than separate stacked and inline
 * marks, so the brand reads the same on every screen. Every screen that uses it
 * is already a centred column, so the vertical lockup drops in without extra
 * layout. Rendering the name as text instead of baking it into the image keeps
 * it crisp at any size and readable to screen readers; the medallion is
 * decorative and hidden from them.
 */
export function Wordmark({
  className = "",
  hero = false,
}: {
  className?: string;
  /** The larger lockup used on the centred pre-app screens. */
  hero?: boolean;
}) {
  return (
    <span
      className={`inline-flex flex-col items-center ${hero ? "gap-2.5" : "gap-1.5"} ${className}`}
    >
      <img
        src="/logo.png"
        alt=""
        aria-hidden="true"
        className={`${hero ? "size-16" : "size-10"} shrink-0`}
      />
      <span
        className={`${hero ? "text-2xl" : "text-lg"} font-medium tracking-tight text-base-content`}
        style={{ fontFamily: '"EB Garamond", Georgia, serif' }}
      >
        {APP_NAME}
      </span>
    </span>
  );
}

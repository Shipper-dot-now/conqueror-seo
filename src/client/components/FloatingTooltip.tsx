import type {
  KeyboardEvent as ReactKeyboardEvent,
  PointerEvent as ReactPointerEvent,
  ReactNode,
} from "react";
import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";

type Position = { top: number; left: number; placement: "above" | "below" };

// Fallbacks for the first positioning pass, before the tooltip has mounted and
// can be measured: max-w-64 is 256px, and a 280-char hint measures ~124px tall.
// Once it is on screen the real box wins — see updatePosition.
const FALLBACK_WIDTH = 256;
const FALLBACK_HEIGHT = 130;
// Gap between tooltip and trigger, and the margin it keeps from the viewport
// edge so it never sits flush against the side of the screen.
const GAP = 8;
const EDGE = 8;

export function FloatingTooltip({
  id,
  position,
  measureRef,
  children,
}: {
  id: string;
  position: Position;
  /** Lets the hook measure the rendered box so it can keep it on screen. */
  measureRef?: React.Ref<HTMLSpanElement>;
  children: ReactNode;
}) {
  return (
    <span
      id={id}
      ref={measureRef}
      role="tooltip"
      // wrap-break-word (Tailwind v4's break-words) matters here: tool errors
      // carry URLs and unbroken tokens, which `w-max` would otherwise run past
      // the border and off screen.
      className={`pointer-events-none fixed z-[1000] w-max max-w-64 -translate-x-1/2 wrap-break-word rounded-md border border-base-300 bg-base-100 px-2.5 py-2 text-[11px] font-normal normal-case leading-snug text-base-content shadow-md ${
        position.placement === "above" ? "-translate-y-full" : ""
      }`}
      style={{ left: position.left, top: position.top }}
    >
      {children}
    </span>
  );
}

// How long after a tap to ignore mouse and focus events. Touch fires a tap and
// then replays it as mouseenter/focus, which would re-open a tooltip the second
// tap was meant to dismiss. Long enough to swallow the echo, short enough that
// a later Tab still opens on focus.
const TOUCH_ECHO_MS = 500;

export function useFloatingTooltip<T extends HTMLElement>({
  delayMs = 150,
  enabled = true,
  tapToOpen = true,
}: {
  delayMs?: number;
  enabled?: boolean;
  /**
   * Whether a tap should reveal the tooltip. Pass false when the trigger
   * already does something on tap (sorting a column, say) — one tap doing two
   * jobs is worse than a hint that only desktop gets.
   */
  tapToOpen?: boolean;
} = {}) {
  const tooltipId = useId();
  const triggerRef = useRef<T | null>(null);
  const tooltipRef = useRef<HTMLSpanElement | null>(null);
  const timeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastTouchRef = useRef(0);
  const [isOpen, setIsOpen] = useState(false);
  const [position, setPosition] = useState<Position>({
    top: 0,
    left: 0,
    placement: "above",
  });

  const updatePosition = () => {
    const rect = triggerRef.current?.getBoundingClientRect();
    if (!rect) return;
    // Measure the real box once it exists; the constants only cover the first
    // pass, before the tooltip has mounted.
    const box = tooltipRef.current;
    const width = box?.offsetWidth || FALLBACK_WIDTH;
    const height = box?.offsetHeight || FALLBACK_HEIGHT;

    // Sit above the trigger, but drop below it when there isn't room — the
    // tooltip is `fixed` and `pointer-events-none`, so anything overflowing the
    // viewport is silently unreadable.
    const above = rect.top >= height + GAP;

    // `left` is the tooltip's centre (it is translated back by half its own
    // width), so keep that centre far enough from each edge for the whole box
    // to fit. Without this a badge near the left of the screen loses half its
    // tooltip off-screen. If the viewport is narrower than the tooltip there is
    // no satisfying answer, so centre it and let both sides overflow evenly.
    const half = width / 2;
    const min = EDGE + half;
    const max = window.innerWidth - EDGE - half;
    const centre = rect.left + rect.width / 2;

    setPosition({
      top: above ? rect.top - GAP : rect.bottom + GAP,
      left:
        min > max
          ? window.innerWidth / 2
          : Math.min(Math.max(centre, min), max),
      placement: above ? "above" : "below",
    });
  };

  const clearOpenTimeout = () => {
    if (timeoutRef.current) {
      clearTimeout(timeoutRef.current);
      timeoutRef.current = null;
    }
  };

  const open = () => {
    if (!enabled) return;
    updatePosition();
    setIsOpen(true);
  };

  const scheduleOpen = () => {
    if (!enabled) return;
    clearOpenTimeout();
    timeoutRef.current = setTimeout(() => {
      open();
      timeoutRef.current = null;
    }, delayMs);
  };

  const close = () => {
    clearOpenTimeout();
    setIsOpen(false);
  };

  const isTouchEcho = () => Date.now() - lastTouchRef.current < TOUCH_ECHO_MS;

  // Spread onto the trigger element. Owning the wiring here is the point: touch
  // support added to the hook alone would still need a new handler pasted into
  // every call site.
  const triggerProps = {
    ref: triggerRef,
    // Both directions are echo-guarded, not just opening. iOS replays a tap as
    // a full mouse sequence, so an unguarded mouseleave or blur can close the
    // tooltip the same tap just opened — tap-to-open then reads as dead. An
    // outside tap and a second tap still dismiss it, so nothing gets stuck.
    onMouseEnter: () => {
      if (!isTouchEcho()) scheduleOpen();
    },
    onMouseLeave: () => {
      if (!isTouchEcho()) close();
    },
    onFocus: () => {
      if (!isTouchEcho()) scheduleOpen();
    },
    onBlur: () => {
      if (!isTouchEcho()) close();
    },
    onPointerDown: (event: ReactPointerEvent<T>) => {
      if (event.pointerType !== "touch") return;
      lastTouchRef.current = Date.now();
      if (!tapToOpen) return;
      // A tap is deliberate, so it opens straight away — the delay exists to
      // stop hover flicker, which touch doesn't have. Tapping again dismisses.
      if (isOpen) close();
      else open();
    },
    onKeyDown: (event: ReactKeyboardEvent<T>) => {
      if (event.key === "Escape") close();
    },
    "aria-describedby": isOpen ? tooltipId : undefined,
  };

  useEffect(() => clearOpenTimeout, []);

  // Touch has no mouseleave, so an open tooltip needs somewhere to go: a tap
  // anywhere outside the trigger dismisses it. Registered from an effect, which
  // runs after the opening tap has finished dispatching, so it can't close the
  // tooltip it just opened.
  useEffect(() => {
    if (!isOpen) return;

    const handleOutside = (event: PointerEvent) => {
      const trigger = triggerRef.current;
      if (
        trigger &&
        event.target instanceof Node &&
        trigger.contains(event.target)
      )
        return;
      close();
    };

    document.addEventListener("pointerdown", handleOutside);
    return () => document.removeEventListener("pointerdown", handleOutside);
  }, [isOpen]);

  // Layout effect, not effect: `open()` positions with the fallback size, then
  // this re-runs with the mounted tooltip's real dimensions. Doing that before
  // paint means the corrected position is the only one ever drawn — as a plain
  // effect it would visibly jump.
  useLayoutEffect(() => {
    if (!isOpen) return;

    updatePosition();

    const handleReposition = () => updatePosition();
    window.addEventListener("resize", handleReposition);
    window.addEventListener("scroll", handleReposition, true);

    return () => {
      window.removeEventListener("resize", handleReposition);
      window.removeEventListener("scroll", handleReposition, true);
    };
  }, [isOpen]);

  return {
    close,
    isOpen,
    open,
    position,
    scheduleOpen,
    tooltipId,
    // Spread onto <FloatingTooltip>; carries the ref it measures itself with.
    tooltipProps: { id: tooltipId, position, measureRef: tooltipRef },
    triggerProps,
    triggerRef,
  };
}

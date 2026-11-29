import { useEffect, type ReactNode } from "react";

export function Modal({
  maxWidth = "max-w-sm",
  children,
  onClose,
  labelledBy,
}: {
  maxWidth?: string;
  children: ReactNode;
  onClose?: () => void;
  labelledBy?: string;
}) {
  useEffect(() => {
    if (!onClose) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      event.preventDefault();
      onClose();
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  return (
    // Padding on the backdrop keeps the card off the viewport edge on phones;
    // `max-h-full` plus a scrolling body keeps tall content reachable instead of
    // overflowing past the top of a centred, unscrollable overlay.
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 sm:p-6">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={labelledBy}
        className={`card bg-base-100 border border-base-300 max-h-full w-full ${maxWidth} shadow-xl`}
      >
        {/* min-h-0: a flex child won't shrink below its content without it, so
            the scroll would never engage. */}
        <div className="card-body min-h-0 gap-4 overflow-y-auto">
          {children}
        </div>
      </div>
    </div>
  );
}

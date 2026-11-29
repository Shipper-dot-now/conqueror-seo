import type * as React from "react";

type IntegrationStatus = "connected" | "disconnected" | "setup_required";

/**
 * Shell for a third-party connection card: titled header, status pill, body.
 * Shared so every integration reads as the same object on the settings page.
 *
 * Padding matches the dashboard's CardShell rather than being roomier than it.
 * These cards are embedded in the dashboard grid as well as stacked on the
 * settings page, so a card that is taller there than the ones beside it reads
 * as a different component — and on settings the extra height pushed the
 * integrations apart for nothing.
 *
 * `icon` is what lets two cards read as a pair: the Google integrations carry
 * the same mark, so Search Console and Analytics are visibly one family rather
 * than two unrelated rows.
 *
 * The header wraps rather than squeezing: side by side in a two-column grid
 * there is not always room for a full product name and a status pill on one
 * line, and letting the title absorb that pressure broke "Google Search
 * Console" across three lines. The title keeps its line and the pill moves
 * below it instead, which costs a line only when the column is genuinely
 * too narrow.
 */
export function IntegrationCard({
  title,
  icon,
  status,
  children,
}: {
  title: string;
  icon?: React.ReactNode;
  status?: IntegrationStatus;
  children: React.ReactNode;
}) {
  return (
    <div className="flex h-full flex-col overflow-hidden rounded-xl border border-base-300 bg-base-100 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-5 py-4">
        <h2 className="flex items-center gap-2 whitespace-nowrap text-base font-semibold leading-tight">
          {icon}
          {title}
        </h2>
        {status ? <StatusPill status={status} /> : null}
      </div>
      <div className="flex-1 border-t border-base-300 p-5">{children}</div>
    </div>
  );
}

function StatusPill({ status }: { status: IntegrationStatus }) {
  const connected = status === "connected";
  const setupRequired = status === "setup_required";
  return (
    <span
      className={[
        "inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2 py-0.5 text-xs font-medium",
        connected
          ? "border-success/30 bg-success/10 text-success"
          : setupRequired
            ? "border-warning/30 bg-warning/10 text-warning"
            : "border-base-300 bg-base-200 text-base-content/60",
      ].join(" ")}
    >
      <span
        className={[
          "size-1.5 rounded-full",
          connected
            ? "bg-success"
            : setupRequired
              ? "bg-warning"
              : "bg-base-content/40",
        ].join(" ")}
      />
      {connected
        ? "Connected"
        : setupRequired
          ? "Setup required"
          : "Not connected"}
    </span>
  );
}

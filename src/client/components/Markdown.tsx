import {
  Children,
  cloneElement,
  isValidElement,
  useState,
  type ComponentPropsWithoutRef,
  type ReactElement,
  type ReactNode,
} from "react";
import { ArrowDown, ArrowUp, ChevronsUpDown } from "lucide-react";

/**
 * Per-element Tailwind classes for react-markdown.
 *
 * Conqueror doesn't ship `@tailwindcss/typography`, so `prose` classes are
 * no-ops — every block element is styled here instead. Tables use daisyUI's
 * `table table-sm` so model-generated tables stay readable.
 *
 * Anchor URLs are sanitized to http(s) only — LLMs can be coaxed into
 * emitting `javascript:` payloads.
 */
type AnchorProps = ComponentPropsWithoutRef<"a">;

function SafeAnchor({ href, children, ...rest }: AnchorProps) {
  const safeHref = isHttpUrl(href) ? href : undefined;
  if (!safeHref) {
    return <span className="underline decoration-dotted">{children}</span>;
  }
  return (
    <a
      {...rest}
      href={safeHref}
      target="_blank"
      rel="noreferrer"
      className="link link-primary"
    >
      {children}
    </a>
  );
}

function isHttpUrl(value: string | undefined): value is string {
  if (!value) return false;
  try {
    const url = new URL(value);
    if (url.protocol !== "http:" && url.protocol !== "https:") return false;
    // Mirror server-side `safeHttpUrl` — a `user:pass@host` URL shows one
    // hostname in link text while auth hits another.
    if (url.username || url.password) return false;
    return true;
  } catch {
    return false;
  }
}

// `numeric` is decided once for the whole column when the sort starts, not per
// pair of cells — see compareCells.
type SortState = { column: number; dir: "asc" | "desc"; numeric: boolean };

function TableShell({ children }: { children?: ReactNode }) {
  return (
    <div className="my-4 overflow-x-auto">
      <table className="table table-sm border border-base-300 text-sm leading-5">
        {children}
      </table>
    </div>
  );
}

// Identity-compared below to pick the head and body out of the table's rendered
// children, so they have to be stable references rather than inline arrows.
function MarkdownThead({ children }: { children?: ReactNode }) {
  return <thead>{children}</thead>;
}

function MarkdownTbody({ children }: { children?: ReactNode }) {
  return <tbody>{children}</tbody>;
}

// React types a bare ReactElement's props as `unknown`, so the table walk below
// carries the shape it actually needs rather than asserting at each hop.
type TablePart = ReactElement<{
  children?: ReactNode;
  "aria-sort"?: "ascending" | "descending" | "none";
}>;

function elementChildren(node: ReactNode): TablePart[] {
  return Children.toArray(node).filter((child) =>
    isValidElement<{ children?: ReactNode }>(child),
  );
}

function childrenOf(element: TablePart): ReactNode {
  return element.props.children;
}

// Flatten a cell to plain text for comparison. Cells can hold links or bold
// runs, so this walks the tree instead of assuming a string.
function cellText(node: ReactNode): string {
  if (node === null || node === undefined || typeof node === "boolean")
    return "";
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(cellText).join("");
  if (isValidElement<{ children?: ReactNode }>(node))
    return cellText(node.props.children);
  return "";
}

function cellValue(row: TablePart, column: number): string {
  const cell = elementChildren(childrenOf(row))[column];
  return cell ? cellText(childrenOf(cell)).trim() : "";
}

// "1,300" → 1300, "$1.20" → 1.2, "26%" → 26. Null for anything else, which in a
// numeric column means the cell holds no readable number.
function numericValue(text: string): number | null {
  const cleaned = text.replace(/[,\s%$£€]/g, "");
  if (!cleaned) return null;
  const value = Number(cleaned);
  return Number.isFinite(value) ? value : null;
}

/**
 * Order two cells of the same column. `numeric` describes the column as a
 * whole (see columnIsNumeric) and must be the same for every comparison in one
 * sort: deciding it per pair makes the comparator non-transitive, so a column
 * of "1,300 | 110K | 880 | n/a | 260" sorts into a different scramble
 * depending on which order the rows arrived in.
 *
 * Values with nothing to compare sort last in both directions — a blank cell,
 * or a "110K" in a numeric column, is missing data rather than a low value,
 * and burying it under a reversed sort just hides rows.
 */
export function compareCells(
  a: string,
  b: string,
  dir: SortState["dir"],
  numeric: boolean,
): number {
  if (numeric) {
    const left = numericValue(a);
    const right = numericValue(b);
    if (left === null || right === null)
      return left === right ? 0 : left === null ? 1 : -1;
    return dir === "asc" ? left - right : right - left;
  }
  if (!a || !b) return !a && !b ? 0 : a ? -1 : 1;
  const ordered = a.localeCompare(b, undefined, {
    numeric: true,
    sensitivity: "base",
  });
  return dir === "asc" ? ordered : -ordered;
}

// A column is numeric when most of its filled cells read as numbers. Sampling
// only the first one is too weak: a leading "n/a" would type a volume column as
// text and sort its numbers as strings, while a lone year in a label column
// would type that one numeric and drop every real label to the bottom.
export function columnIsNumeric(cells: string[]): boolean {
  const filled = cells.filter((value) => value.length > 0);
  const parseable = filled.filter(
    (value) => numericValue(value) !== null,
  ).length;
  return parseable * 2 > filled.length;
}

/**
 * A Markdown table whose headers sort the rows. The model decides the order it
 * writes a table in (keyword research arrives sorted by volume), which leaves
 * no way to read it by any other column — so sorting is the reader's to choose.
 *
 * Works on the already-rendered children rather than the Markdown AST, so cells
 * keep their links and emphasis. Tables without a header row render untouched.
 */
function SortableTable({ children }: { children?: ReactNode }) {
  const [sort, setSort] = useState<SortState | null>(null);

  const sections = elementChildren(children);
  const head = sections.find((section) => section.type === MarkdownThead);
  const body = sections.find((section) => section.type === MarkdownTbody);
  const headRow = head ? elementChildren(childrenOf(head))[0] : undefined;
  const rows = body ? elementChildren(childrenOf(body)) : [];

  if (!head || !headRow || !body || rows.length < 2)
    return <TableShell>{children}</TableShell>;

  const sorted =
    sort === null
      ? rows
      : // Read each cell once up front. cellValue walks the rendered element
        // tree, so calling it from inside the comparator would re-walk every
        // row on every comparison.
        rows
          .map((row, index) => ({
            row,
            index,
            value: cellValue(row, sort.column),
          }))
          .toSorted(
            (a, b) =>
              compareCells(a.value, b.value, sort.dir, sort.numeric) ||
              a.index - b.index,
          )
          .map((entry) => entry.row);

  const headCells = elementChildren(childrenOf(headRow)).map((cell, column) => {
    const active = sort?.column === column;
    const Icon = !active
      ? ChevronsUpDown
      : sort.dir === "asc"
        ? ArrowUp
        : ArrowDown;
    return cloneElement(cell, {
      key: column,
      "aria-sort": active
        ? sort.dir === "asc"
          ? "ascending"
          : "descending"
        : "none",
      children: (
        <button
          type="button"
          // Matches the keyword table's SortHeader. cursor-pointer is explicit
          // because Tailwind v4's preflight no longer sets it on buttons, and
          // select-none stops repeated toggling from selecting the label.
          className="inline-flex cursor-pointer select-none items-center gap-1 transition-colors hover:text-primary"
          onClick={() =>
            setSort((current) => {
              if (current?.column === column)
                return {
                  ...current,
                  dir: current.dir === "asc" ? "desc" : "asc",
                };
              // Metric columns read best biggest-first, label columns A-Z.
              const numeric = columnIsNumeric(
                rows.map((row) => cellValue(row, column)),
              );
              return { column, numeric, dir: numeric ? "desc" : "asc" };
            })
          }
        >
          {childrenOf(cell)}
          <Icon
            className={`size-3 ${active ? "" : "text-base-content/30"}`}
            aria-hidden
          />
        </button>
      ),
    });
  });

  return (
    <TableShell>
      {cloneElement(head, {
        children: cloneElement(headRow, { children: headCells }),
      })}
      {cloneElement(body, { children: sorted })}
    </TableShell>
  );
}

export const MARKDOWN_COMPONENTS = {
  h1: ({ children }: { children?: ReactNode }) => (
    <h1 className="mt-5 mb-4 text-2xl leading-8 font-semibold first:mt-0">
      {children}
    </h1>
  ),
  h2: ({ children }: { children?: ReactNode }) => (
    <h2 className="mt-5 mb-3 text-xl leading-7 font-semibold first:mt-0">
      {children}
    </h2>
  ),
  h3: ({ children }: { children?: ReactNode }) => (
    <h3 className="mt-4 mb-2.5 text-base leading-6 font-semibold first:mt-0">
      {children}
    </h3>
  ),
  h4: ({ children }: { children?: ReactNode }) => (
    <h4 className="mt-3 mb-2 text-base leading-6 font-semibold first:mt-0">
      {children}
    </h4>
  ),
  p: ({ children }: { children?: ReactNode }) => (
    <p className="mb-4 text-base leading-6 first:mt-0 last:mb-0">{children}</p>
  ),
  ul: ({ children }: { children?: ReactNode }) => (
    <ul className="my-4 ml-6 list-disc space-y-2">{children}</ul>
  ),
  ol: ({ children }: { children?: ReactNode }) => (
    <ol className="my-4 ml-6 list-decimal space-y-2">{children}</ol>
  ),
  li: ({ children }: { children?: ReactNode }) => (
    <li className="text-base leading-6">{children}</li>
  ),
  a: SafeAnchor,
  strong: ({ children }: { children?: ReactNode }) => (
    <strong className="font-semibold">{children}</strong>
  ),
  em: ({ children }: { children?: ReactNode }) => (
    <em className="italic">{children}</em>
  ),
  blockquote: ({ children }: { children?: ReactNode }) => (
    <blockquote className="my-4 border-l-2 border-base-300 pl-4 text-base leading-6 text-base-content/75 italic">
      {children}
    </blockquote>
  ),
  hr: () => <hr className="my-4 border-base-300" />,
  // Constrained because the source is somebody else's content: a blog post's
  // screenshot is routinely wider than the column it lands in, and unstyled it
  // pushes the whole panel sideways. Lazy because a long post can carry dozens.
  img: ({ src, alt }: ComponentPropsWithoutRef<"img">) => (
    <img
      src={typeof src === "string" ? src : undefined}
      alt={alt ?? ""}
      loading="lazy"
      className="my-4 h-auto max-w-full rounded-box border border-base-300"
    />
  ),
  code: ({ children, className }: ComponentPropsWithoutRef<"code">) => {
    // Inline code (no `language-*` className from remark) gets the badge style;
    // block code is rendered by `pre` with a different shell.
    if (typeof className === "string" && className.startsWith("language-")) {
      return <code className={className}>{children}</code>;
    }
    return (
      <code className="rounded bg-base-200 px-1.5 py-0.5 text-sm leading-5 font-mono">
        {children}
      </code>
    );
  },
  pre: ({ children }: { children?: ReactNode }) => (
    <pre className="my-4 overflow-x-auto rounded-lg bg-base-200 p-4 text-sm leading-5 font-mono">
      {children}
    </pre>
  ),
  table: SortableTable,
  thead: MarkdownThead,
  tbody: MarkdownTbody,
  tr: ({ children }: { children?: ReactNode }) => (
    <tr className="border-b border-base-300 last:border-0">{children}</tr>
  ),
  th: ({ children }: { children?: ReactNode }) => (
    <th className="px-3 py-2 text-left font-semibold text-sm leading-5">
      {children}
    </th>
  ),
  td: ({ children }: { children?: ReactNode }) => (
    <td className="px-3 py-2 align-top text-sm leading-5">{children}</td>
  ),
};

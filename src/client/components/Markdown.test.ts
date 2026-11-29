import { describe, expect, it } from "vitest";
import { columnIsNumeric, compareCells } from "@/client/components/Markdown";

// Sorting a column = typing it once, then ordering its cell texts with that
// type held fixed — the same two steps SortableTable takes on a header click.
function order(values: string[], dir: "asc" | "desc" = "asc"): string[] {
  const numeric = columnIsNumeric(values);
  return values.toSorted((a, b) => compareCells(a, b, dir, numeric));
}

describe("compareCells", () => {
  it("orders numbers by value, not as strings", () => {
    expect(order(["880", "1,300", "260", "10"])).toEqual([
      "10",
      "260",
      "880",
      "1,300",
    ]);
  });

  it("reads formatted numbers", () => {
    expect(order(["26%", "2%", "17%"])).toEqual(["2%", "17%", "26%"]);
    expect(order(["$1.20", "$0.30", "$11.00"])).toEqual([
      "$0.30",
      "$1.20",
      "$11.00",
    ]);
  });

  it("reverses for descending", () => {
    expect(order(["880", "1,300", "260"], "desc")).toEqual([
      "1,300",
      "880",
      "260",
    ]);
  });

  it("falls back to text for non-numeric columns", () => {
    expect(order(["commercial", "Informational", "transactional"])).toEqual([
      "commercial",
      "Informational",
      "transactional",
    ]);
  });

  it("keeps blanks last in both directions", () => {
    expect(order(["880", "", "260"])).toEqual(["260", "880", ""]);
    expect(order(["880", "", "260"], "desc")).toEqual(["880", "260", ""]);
  });

  it("sorts a numeric column holding unreadable values", () => {
    expect(order(["1,300", "110K", "880", "n/a", "260"])).toEqual([
      "260",
      "880",
      "1,300",
      "110K",
      "n/a",
    ]);
    expect(order(["1,300", "110K", "880", "n/a", "260"], "desc")).toEqual([
      "1,300",
      "880",
      "260",
      "110K",
      "n/a",
    ]);
  });

  // The comparator used to decide numeric-vs-text per pair, which made it
  // non-transitive: the same five values scrambled differently depending on
  // which order they arrived in. Unreadable values still tie with each other
  // and hold their incoming order, which SortableTable breaks by row index.
  it("puts the readable values in one place whatever order the rows arrive in", () => {
    const readable = (values: string[]) =>
      order(values).filter((value) => value !== "110K" && value !== "n/a");

    expect(readable(["1,300", "110K", "880", "n/a", "260"])).toEqual([
      "260",
      "880",
      "1,300",
    ]);
    expect(readable(["n/a", "260", "880", "110K", "1,300"])).toEqual([
      "260",
      "880",
      "1,300",
    ]);
    expect(readable(["880", "1,300", "n/a", "260", "110K"])).toEqual([
      "260",
      "880",
      "1,300",
    ]);
  });

  it("sorts a text column holding a stray number", () => {
    expect(order(["transactional", "2020", "commercial"])).toEqual([
      "2020",
      "commercial",
      "transactional",
    ]);
  });
});

describe("columnIsNumeric", () => {
  it("types a column by its majority, not its first cell", () => {
    expect(columnIsNumeric(["n/a", "1,300", "880"])).toBe(true);
    expect(columnIsNumeric(["2020", "commercial", "transactional"])).toBe(
      false,
    );
  });

  it("ignores blanks when weighing the majority", () => {
    expect(columnIsNumeric(["", "", "880"])).toBe(true);
    expect(columnIsNumeric([])).toBe(false);
  });

  it("prefers text when a column splits evenly", () => {
    expect(columnIsNumeric(["880", "n/a"])).toBe(false);
  });
});

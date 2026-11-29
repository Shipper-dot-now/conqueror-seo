import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { z } from "zod";

// drizzle-kit's Postgres migrator applies a migration only when its `when` is
// newer than the newest one already applied, so an entry renumbered after a
// merge but keeping an older timestamp is skipped silently on every existing
// database ("migrations applied", tables missing). Pin the order on both.
const JOURNALS = [
  { dir: "drizzle", checkedFrom: 0 },
  { dir: "drizzle-pg", checkedFrom: 0 },
] as const;

const journalSchema = z.object({
  entries: z.array(
    z.object({ idx: z.number(), tag: z.string(), when: z.number() }),
  ),
});

describe.each(JOURNALS)("$dir migration journal", ({ dir, checkedFrom }) => {
  const journal = journalSchema.parse(
    JSON.parse(
      readFileSync(join(process.cwd(), dir, "meta/_journal.json"), "utf8"),
    ),
  );

  it("gives every new entry a timestamp newer than all before it", () => {
    for (let i = checkedFrom; i < journal.entries.length; i += 1) {
      const entry = journal.entries[i];
      const newestBefore = Math.max(
        ...journal.entries.slice(0, i).map((e) => e.when),
      );
      expect(
        entry.when,
        `${entry.tag} is older than an earlier migration`,
      ).toBeGreaterThan(newestBefore);
    }
  });

  it("has sequential indexes that match a migration file", () => {
    journal.entries.forEach((entry, index) => {
      expect(entry.idx).toBe(index);
      expect(
        existsSync(join(process.cwd(), dir, `${entry.tag}.sql`)),
        entry.tag,
      ).toBe(true);
    });
  });
});

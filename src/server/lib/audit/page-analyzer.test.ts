import { describe, expect, it } from "vitest";
import { analyzeHtml } from "@/server/lib/audit/page-analyzer";

const analyze = (body: string) =>
  analyzeHtml(
    `<html><head><title>T</title></head><body>${body}</body></html>`,
    "https://example.com/",
    200,
    100,
  );

describe("analyzeHtml script and sign-in signals", () => {
  it("counts only scripts that can draw content", () => {
    const page = analyze(`
      <div id="root"></div>
      <script src="/a.js"></script>
      <script type="module" src="/b.js"></script>
      <script type="text/javascript">1</script>
      <script type="application/ld+json">{"@type":"FAQPage"}</script>
      <script type="application/json">{"props":{}}</script>`);
    expect(page.scriptCount).toBe(3);
    expect(page.wordCount).toBe(0);
  });

  it("does not count noscript fallback text as page text", () => {
    const page = analyze("<noscript>Please turn on JavaScript</noscript>");
    expect(page.wordCount).toBe(0);
  });

  it("spots sign-in fields", () => {
    expect(analyze('<input type="password">').hasSignInField).toBe(true);
    expect(analyze('<input type="Email">').hasSignInField).toBe(true);
    expect(analyze('<input type="search">').hasSignInField).toBe(false);
  });
});

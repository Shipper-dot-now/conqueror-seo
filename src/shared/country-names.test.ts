import { describe, expect, it } from "vitest";
import { ALPHA3_TO_ALPHA2, countryNameFromAlpha3 } from "./country-names";

describe("countryNameFromAlpha3", () => {
  it("names the countries Search Console reports", () => {
    expect(countryNameFromAlpha3("rou")).toBe("Romania");
    expect(countryNameFromAlpha3("fra")).toBe("France");
    expect(countryNameFromAlpha3("usa")).toBe("United States");
    expect(countryNameFromAlpha3("gbr")).toBe("United Kingdom");
  });

  it("falls back to the code for one it cannot name", () => {
    expect(countryNameFromAlpha3("zzz")).toBe("ZZZ");
  });

  it("maps every code to a distinct country with a name", () => {
    const alpha2 = [...ALPHA3_TO_ALPHA2.values()];
    expect(new Set(alpha2).size).toBe(alpha2.length);
    const names = new Intl.DisplayNames(["en"], { type: "region" });
    for (const [alpha3, code] of ALPHA3_TO_ALPHA2) {
      expect(alpha3).toMatch(/^[A-Z]{3}$/);
      expect(names.of(code), alpha3).not.toBe(code);
    }
  });
});

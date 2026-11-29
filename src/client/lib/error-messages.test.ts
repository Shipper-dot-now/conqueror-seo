import { describe, expect, it } from "vitest";
import {
  getErrorCode,
  getStandardErrorMessage,
} from "@/client/lib/error-messages";

describe("getStandardErrorMessage", () => {
  it("maps known error codes to standard copy", () => {
    expect(getStandardErrorMessage(new Error("NOT_FOUND"))).toBe(
      "The requested resource was not found.",
    );
  });

  it("returns custom messages when the error is not a shared code", () => {
    expect(
      getStandardErrorMessage(
        new Error("DataForSEO task missing billing metadata. Response: {...}"),
      ),
    ).toBe("DataForSEO task missing billing metadata. Response: {...}");
  });

  it("shows the forwarded reason on a CODE: reason message", () => {
    expect(
      getStandardErrorMessage(
        new Error(
          "VALIDATION_ERROR: Could not connect to WordPress at https://example.com. Check the site URL, username, and application password.",
        ),
      ),
    ).toBe(
      "Could not connect to WordPress at https://example.com. Check the site URL, username, and application password.",
    );
  });

  it("falls back to standard copy for a bare code", () => {
    expect(getStandardErrorMessage(new Error("VALIDATION_ERROR"))).toBe(
      "Please check your input and try again.",
    );
  });
});

describe("getErrorCode", () => {
  it("parses both bare and CODE: reason messages", () => {
    expect(getErrorCode(new Error("VALIDATION_ERROR"))).toBe(
      "VALIDATION_ERROR",
    );
    expect(getErrorCode(new Error("VALIDATION_ERROR: some reason"))).toBe(
      "VALIDATION_ERROR",
    );
    expect(getErrorCode(new Error("not a code"))).toBeNull();
  });
});

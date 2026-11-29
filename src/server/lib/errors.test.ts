import { describe, expect, it } from "vitest";
import { AppError, toClientError } from "@/server/lib/errors";

describe("toClientError", () => {
  it("sanitizes detailed internal error messages", () => {
    const error = toClientError(
      new AppError(
        "INTERNAL_ERROR",
        "DataForSEO task missing billing metadata (path: Invalid input). Response: {...}",
      ),
    );

    expect(error.message).toBe("INTERNAL_ERROR");
  });

  it("keeps public error codes unchanged", () => {
    const error = toClientError(new AppError("NOT_FOUND"));

    expect(error.message).toBe("NOT_FOUND");
  });

  it("forwards user-facing messages on expected user-error codes", () => {
    const error = toClientError(
      new AppError(
        "VALIDATION_ERROR",
        "Could not connect to WordPress at https://example.com. Check the site URL, username, and application password.",
      ),
    );

    expect(error.message).toBe(
      "VALIDATION_ERROR: Could not connect to WordPress at https://example.com. Check the site URL, username, and application password.",
    );
  });

  it("sends the bare code when an expected user error has no message", () => {
    const error = toClientError(new AppError("VALIDATION_ERROR"));

    expect(error.message).toBe("VALIDATION_ERROR");
  });
});

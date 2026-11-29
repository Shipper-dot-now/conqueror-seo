import {
  isErrorCode,
  shouldCaptureAppErrorCode,
  type ErrorCode,
} from "@/shared/error-codes";

export class AppError extends Error {
  constructor(
    public readonly code: ErrorCode,
    message?: string,
    public readonly details?: Record<string, string>,
  ) {
    super(message ?? code);
    this.name = "AppError";
  }
}

export function asAppError(error: unknown): AppError | null {
  if (error instanceof AppError) return error;
  if (error instanceof Error && isErrorCode(error.message)) {
    return new AppError(error.message, error.message);
  }
  return null;
}

export function toClientError(error: unknown): Error {
  const appError = asAppError(error);
  if (!appError) return new Error("INTERNAL_ERROR");
  // Expected user errors (the non-reportable codes) carry messages written for
  // the user — forward them as "CODE: reason" so the UI can show the actual
  // problem. Everything else stays code-only: internal messages can leak
  // upstream payloads or configuration.
  if (
    !shouldCaptureAppErrorCode(appError.code) &&
    appError.message !== appError.code
  ) {
    return new Error(`${appError.code}: ${appError.message}`);
  }
  return new Error(appError.code);
}

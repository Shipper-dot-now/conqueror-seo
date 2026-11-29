import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import {
  getParseErrorMessage,
  normalizeObjectSchema,
  safeParseAsync,
  type AnySchema,
  type ZodRawShapeCompat,
} from "@modelcontextprotocol/sdk/server/zod-compat.js";
import { asAppError } from "@/server/lib/errors";
import { recordExternalMcpToolCall } from "@/server/features/activation/mcpActivation";
import { shouldCaptureAppErrorCode } from "@/shared/error-codes";
import { getAuth, type ToolExtra } from "@/server/mcp/context";

type ToolHandler<TArgs> = (
  args: TArgs,
  extra: ToolExtra,
) => CallToolResult | Promise<CallToolResult>;

/**
 * Wraps an MCP tool handler so failures reach the server log. Unlike TanStack
 * server functions (covered by errorHandlingMiddleware), the MCP route has no
 * error middleware, so tool failures are otherwise invisible.
 *
 * This logs two classes of failure:
 *  - Exceptions thrown by the handler (DataForSEO outages, auth failures, …),
 *    gated by shouldCaptureAppErrorCode to keep expected errors out of the log.
 *  - Output-schema validation failures. The SDK validates structuredContent
 *    against the output schema *after* the handler returns and converts a
 *    failure into a -32602 JSON-RPC error it never rethrows, so we re-run the
 *    same validation (via the SDK's own helpers) to surface the mismatch
 *    instead of shipping it silently.
 */
export function instrumentMcpToolHandler<TArgs>(
  toolName: string,
  outputSchema: AnySchema | ZodRawShapeCompat | undefined,
  handler: ToolHandler<TArgs>,
): (args: TArgs, extra: ToolExtra) => Promise<CallToolResult> {
  const normalizedOutputSchema = normalizeObjectSchema(outputSchema);

  return async (args, extra) => {
    try {
      const result = await handler(args, extra);
      // The SDK converts an output-schema mismatch into a client-visible
      // JSON-RPC error, so count it as a failed call, not a success.
      let outputValidationFailed = false;
      if (
        normalizedOutputSchema &&
        !result.isError &&
        result.structuredContent
      ) {
        const validation = await safeParseAsync(
          normalizedOutputSchema,
          result.structuredContent,
        );
        if (!validation.success) {
          outputValidationFailed = true;
          // getParseErrorMessage reports type-level mismatches (expected vs
          // received *types*), so it carries no row data. Keep it that way:
          // output schemas must not gain value-echoing refinements (enums on
          // user data, etc.) that would surface response values in the log.
          console.error(
            `mcp.tool output schema mismatch (${toolName}):`,
            getParseErrorMessage(validation.error),
          );
        }
      }
      // Dashboard activation milestone: a successful call from an external
      // MCP client (OAuth clientId; the Agent and the self-hosted transport are
      // first-party with clientId null). Awaited so the write stays inside
      // the request's DB scope; a per-isolate memo keeps this off the hot
      // path after the first call.
      if (!result.isError && !outputValidationFailed) {
        try {
          const auth = getAuth(extra);
          if (auth.clientId) {
            await recordExternalMcpToolCall(auth.organizationId);
          }
        } catch {
          // no auth context — skip milestone tracking
        }
      }
      return result;
    } catch (error) {
      const appError = asAppError(error);
      if (shouldCaptureAppErrorCode(appError?.code)) {
        console.error(`mcp.tool error (${toolName}):`, error);
      }
      throw error;
    }
  };
}

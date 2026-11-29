import { createServerFn } from "@tanstack/react-start";
import { getBrandLookup } from "@/server/features/ai-search/services/brandLookup";
import { explorePrompt as runExplorePrompt } from "@/server/features/ai-search/services/promptExplorer";
import { requireProjectWriteAccess } from "@/serverFunctions/middleware";
import {
  brandLookupInputSchema,
  promptExplorerInputSchema,
} from "@/types/schemas/ai-search";

export const lookupBrand = createServerFn({ method: "POST" })
  .middleware(requireProjectWriteAccess)
  .validator(brandLookupInputSchema)
  .handler(async ({ data, context }) => {
    // getBrandLookup self-gates on the paid plan and the allowance-covers
    // pre-check so MCP/Agent callers inherit the same guards; no need to
    // duplicate them here.
    return getBrandLookup({ ...data, projectId: context.projectId }, context);
  });

export const explorePrompt = createServerFn({ method: "POST" })
  .middleware(requireProjectWriteAccess)
  .validator(promptExplorerInputSchema)
  .handler(async ({ data, context }) => {
    // runExplorePrompt self-gates on the paid plan so MCP/Agent callers
    // inherit the same check; no need to duplicate it here.
    return runExplorePrompt({ ...data, projectId: context.projectId }, context);
  });

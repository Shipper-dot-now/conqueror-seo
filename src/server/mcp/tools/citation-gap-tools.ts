import { z } from "zod";
import { computeCitationGaps } from "@/server/features/ai-search/services/citationGaps";
import { fetchBrandLookup } from "@/server/mcp/tools/ai-search-tools";
import { buildProjectMeta } from "@/server/mcp/context";
import { mcpResponse } from "@/server/mcp/formatters";
import { optionalMetaOutputSchema } from "@/server/mcp/output-schemas";
import { withMcpProjectAuth } from "@/server/mcp/project-auth";
import { formatMcpTable } from "@/server/mcp/table";
import { projectIdSchema } from "@/server/mcp/schemas";
import { detectTarget } from "@/shared/targetDetection";
import {
  BRAND_LOOKUP_MAX_INPUT_LENGTH,
  brandLookupResultSchema,
} from "@/types/schemas/ai-search";

const findCitationGapsInputSchema = {
  projectId: projectIdSchema,
  query: z
    .string()
    .trim()
    .min(1)
    .max(BRAND_LOOKUP_MAX_INPUT_LENGTH)
    .optional()
    .describe(
      "Brand name, keyword, or domain whose AI answers to analyze (e.g. 'Acme' or 'acme.com'). Defaults to the project's domain.",
    ),
} as const;

type FindCitationGapsArgs = z.infer<
  z.ZodObject<typeof findCitationGapsInputSchema>
>;

export const findCitationGapsTool = {
  name: "find_citation_gaps",
  config: {
    title: "Find citation gaps",
    description:
      "Find prompts where AI assistants (ChatGPT, Google AI Overview) mention the brand but do NOT cite the project's site as a source — mention-without-citation gaps, the winnable kind. Returns each gap prompt with its AI search volume and the competitor URLs currently holding the citations, highest volume first. Domain matching is computed server-side (subdomain-aware) — trust the returned gaps rather than re-deriving them. Runs the same Brand Lookup as get_ai_search_cited_sources (fixed US/en market): charges credits on a cache miss, then shares its 24h cache, so calling both back-to-back costs one lookup.",
    inputSchema: findCitationGapsInputSchema,
    outputSchema: {
      ok: z.boolean(),
      reason: z.string().optional(),
      query: z.string().optional(),
      detectedTargetType: z.enum(["domain", "keyword"]).optional(),
      resolvedTarget: z.string().optional(),
      targetDomain: z.string().optional(),
      fetchedAt: z.string().optional(),
      hasData: z.boolean().optional(),
      promptsSampled: z.number().optional(),
      gaps: brandLookupResultSchema.shape.topQueries.optional(),
      ...optionalMetaOutputSchema,
    },
    annotations: {
      readOnlyHint: false,
      openWorldHint: false,
      destructiveHint: false,
    },
  },
  handler: withMcpProjectAuth(async (args: FindCitationGapsArgs, context) => {
    const meta = buildProjectMeta(
      context,
      args.projectId,
      `/p/${args.projectId}/brand-lookup`,
      args.query ? { q: args.query } : undefined,
    );

    const query = args.query ?? context.project.domain ?? null;
    if (!query) {
      return mcpResponse({
        text: "This project has no domain configured and no query was given. Pass a brand name or domain to analyze.",
        meta,
        structuredContent: { ok: false, reason: "no_query" },
      });
    }

    // Gaps are judged against the project's own site. When the project has no
    // domain, a domain-typed query is an acceptable stand-in; a keyword query
    // alone leaves nothing to match citations against.
    const detected = detectTarget(query);
    const targetDomain =
      context.project.domain ??
      (detected.type === "domain" ? detected.value : null);
    if (!targetDomain) {
      return mcpResponse({
        text: "This project has no domain configured, so there is no site to check citations against. Set the project's domain, or pass a domain as the query.",
        meta,
        structuredContent: { ok: false, reason: "no_target_domain" },
      });
    }

    const result = await fetchBrandLookup(
      { projectId: args.projectId, query },
      context.billing,
    );
    const gaps = computeCitationGaps(result, targetDomain);

    const lines = [
      `Query: ${result.query} (detected ${result.detectedTargetType}: ${result.resolvedTarget})`,
      `Target site: ${targetDomain}`,
      "",
    ];
    if (!result.hasData) {
      lines.push("No AI Search data found for this target.");
    } else if (gaps.length === 0) {
      lines.push(
        `No citation gaps: every one of the ${result.topQueries.length} sampled prompts that mentions the brand already cites ${targetDomain}.`,
      );
    } else {
      lines.push(
        `${gaps.length} of ${result.topQueries.length} sampled prompts mention the brand without citing ${targetDomain}:`,
        "",
        formatMcpTable(gaps, [
          { header: "question", value: (row) => row.question },
          { header: "platform", value: (row) => row.platform },
          { header: "AI search volume", value: (row) => row.aiSearchVolume },
          {
            header: "cited instead",
            value: (row) =>
              row.citedSources.map((s) => s.domain ?? s.url).join(", ") ||
              "(no sources cited)",
          },
        ]),
      );
    }

    return mcpResponse({
      text: lines.join("\n"),
      meta,
      structuredContent: {
        ok: true,
        query: result.query,
        detectedTargetType: result.detectedTargetType,
        resolvedTarget: result.resolvedTarget,
        targetDomain,
        fetchedAt: result.fetchedAt,
        hasData: result.hasData,
        promptsSampled: result.topQueries.length,
        gaps,
      },
    });
  }),
};

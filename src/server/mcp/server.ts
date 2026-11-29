import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { ToolAnnotations } from "@modelcontextprotocol/sdk/types.js";
import { instrumentMcpToolHandler } from "@/server/mcp/instrumentation";
import {
  getAiSearchCitedSourcesTool,
  getAiSearchPromptResultsTool,
  getAiSearchVisibilityTool,
} from "@/server/mcp/tools/ai-search-tools";
import { findCitationGapsTool } from "@/server/mcp/tools/citation-gap-tools";
import { getBacklinksOverviewTool } from "@/server/mcp/tools/get-backlinks-overview";
import { getBacklinksProfileTool } from "@/server/mcp/tools/get-backlinks-profile";
import { getDomainKeywordSuggestionsTool } from "@/server/mcp/tools/get-domain-keyword-suggestions";
import { getDomainOverviewTool } from "@/server/mcp/tools/get-domain-overview";
import { getRankTrackerTool } from "@/server/mcp/tools/get-rank-tracker";
import { getSerpResultsTool } from "@/server/mcp/tools/get-serp-results";
import { createProjectTool } from "@/server/mcp/tools/create-project";
import { listProjectsTool } from "@/server/mcp/tools/list-projects";
import { listSavedKeywordsTool } from "@/server/mcp/tools/list-saved-keywords";
import {
  findSerpCompetitorsTool,
  getGoogleBusinessQuestionsTool,
  getKeywordMetricsTool,
  getLocalSerpResultsTool,
  getRankedKeywordsTool,
  searchLocalBusinessesTool,
} from "@/server/mcp/tools/dataforseo-research-tools";
import { researchKeywordsTool } from "@/server/mcp/tools/research-keywords";
import { saveKeywordsTool } from "@/server/mcp/tools/save-keywords";
import {
  getSearchConsolePerformanceTool,
  inspectUrlsTool,
} from "@/server/mcp/tools/search-console-tools";
import { getGa4ReportTool } from "@/server/mcp/tools/analytics-tools";
import {
  getAuditIssuesTool,
  getAuditPagesTool,
  getAuditStatusTool,
  runSiteAuditTool,
} from "@/server/mcp/tools/site-audit-tools";
import { whoamiTool } from "@/server/mcp/tools/whoami";

// The Claude directory reads a tool's display name from annotations.title and
// flags every tool without one; clients that predate the top-level `title`
// read it there too. Copy it at registration so the two can't drift.
function withAnnotationTitle<
  TConfig extends { title: string; annotations: ToolAnnotations },
>(config: TConfig): TConfig {
  return {
    ...config,
    annotations: { ...config.annotations, title: config.title },
  };
}

// Each handler is wrapped with instrumentMcpToolHandler so failures reach
// the error reporter — the MCP route has no error middleware of its own. Tools are
// registered one explicit call at a time (not via a loop/helper) so each one's
// input/output schema types stay concrete, which the SDK's registerTool
// generics require to type the handler callback.
/* eslint-disable max-lines-per-function -- explicit per-tool registerTool calls */
export function registerConquerorMcpTools(server: McpServer) {
  server.registerTool(
    whoamiTool.name,
    withAnnotationTitle(whoamiTool.config),
    instrumentMcpToolHandler(
      whoamiTool.name,
      whoamiTool.config.outputSchema,
      whoamiTool.handler,
    ),
  );
  server.registerTool(
    listProjectsTool.name,
    withAnnotationTitle(listProjectsTool.config),
    instrumentMcpToolHandler(
      listProjectsTool.name,
      listProjectsTool.config.outputSchema,
      listProjectsTool.handler,
    ),
  );
  server.registerTool(
    createProjectTool.name,
    withAnnotationTitle(createProjectTool.config),
    instrumentMcpToolHandler(
      createProjectTool.name,
      createProjectTool.config.outputSchema,
      createProjectTool.handler,
    ),
  );
  server.registerTool(
    listSavedKeywordsTool.name,
    withAnnotationTitle(listSavedKeywordsTool.config),
    instrumentMcpToolHandler(
      listSavedKeywordsTool.name,
      listSavedKeywordsTool.config.outputSchema,
      listSavedKeywordsTool.handler,
    ),
  );
  server.registerTool(
    researchKeywordsTool.name,
    withAnnotationTitle(researchKeywordsTool.config),
    instrumentMcpToolHandler(
      researchKeywordsTool.name,
      researchKeywordsTool.config.outputSchema,
      researchKeywordsTool.handler,
    ),
  );
  server.registerTool(
    saveKeywordsTool.name,
    withAnnotationTitle(saveKeywordsTool.config),
    instrumentMcpToolHandler(
      saveKeywordsTool.name,
      saveKeywordsTool.config.outputSchema,
      saveKeywordsTool.handler,
    ),
  );
  server.registerTool(
    getDomainOverviewTool.name,
    withAnnotationTitle(getDomainOverviewTool.config),
    instrumentMcpToolHandler(
      getDomainOverviewTool.name,
      getDomainOverviewTool.config.outputSchema,
      getDomainOverviewTool.handler,
    ),
  );
  server.registerTool(
    getDomainKeywordSuggestionsTool.name,
    withAnnotationTitle(getDomainKeywordSuggestionsTool.config),
    instrumentMcpToolHandler(
      getDomainKeywordSuggestionsTool.name,
      getDomainKeywordSuggestionsTool.config.outputSchema,
      getDomainKeywordSuggestionsTool.handler,
    ),
  );
  server.registerTool(
    getBacklinksOverviewTool.name,
    withAnnotationTitle(getBacklinksOverviewTool.config),
    instrumentMcpToolHandler(
      getBacklinksOverviewTool.name,
      getBacklinksOverviewTool.config.outputSchema,
      getBacklinksOverviewTool.handler,
    ),
  );
  server.registerTool(
    getBacklinksProfileTool.name,
    withAnnotationTitle(getBacklinksProfileTool.config),
    instrumentMcpToolHandler(
      getBacklinksProfileTool.name,
      getBacklinksProfileTool.config.outputSchema,
      getBacklinksProfileTool.handler,
    ),
  );
  server.registerTool(
    getSerpResultsTool.name,
    withAnnotationTitle(getSerpResultsTool.config),
    instrumentMcpToolHandler(
      getSerpResultsTool.name,
      getSerpResultsTool.config.outputSchema,
      getSerpResultsTool.handler,
    ),
  );
  server.registerTool(
    getRankTrackerTool.name,
    withAnnotationTitle(getRankTrackerTool.config),
    instrumentMcpToolHandler(
      getRankTrackerTool.name,
      getRankTrackerTool.config.outputSchema,
      getRankTrackerTool.handler,
    ),
  );
  server.registerTool(
    getRankedKeywordsTool.name,
    withAnnotationTitle(getRankedKeywordsTool.config),
    instrumentMcpToolHandler(
      getRankedKeywordsTool.name,
      getRankedKeywordsTool.config.outputSchema,
      getRankedKeywordsTool.handler,
    ),
  );
  server.registerTool(
    findSerpCompetitorsTool.name,
    withAnnotationTitle(findSerpCompetitorsTool.config),
    instrumentMcpToolHandler(
      findSerpCompetitorsTool.name,
      findSerpCompetitorsTool.config.outputSchema,
      findSerpCompetitorsTool.handler,
    ),
  );
  server.registerTool(
    searchLocalBusinessesTool.name,
    withAnnotationTitle(searchLocalBusinessesTool.config),
    instrumentMcpToolHandler(
      searchLocalBusinessesTool.name,
      searchLocalBusinessesTool.config.outputSchema,
      searchLocalBusinessesTool.handler,
    ),
  );
  server.registerTool(
    getLocalSerpResultsTool.name,
    withAnnotationTitle(getLocalSerpResultsTool.config),
    instrumentMcpToolHandler(
      getLocalSerpResultsTool.name,
      getLocalSerpResultsTool.config.outputSchema,
      getLocalSerpResultsTool.handler,
    ),
  );
  server.registerTool(
    getGoogleBusinessQuestionsTool.name,
    withAnnotationTitle(getGoogleBusinessQuestionsTool.config),
    instrumentMcpToolHandler(
      getGoogleBusinessQuestionsTool.name,
      getGoogleBusinessQuestionsTool.config.outputSchema,
      getGoogleBusinessQuestionsTool.handler,
    ),
  );
  server.registerTool(
    getKeywordMetricsTool.name,
    withAnnotationTitle(getKeywordMetricsTool.config),
    instrumentMcpToolHandler(
      getKeywordMetricsTool.name,
      getKeywordMetricsTool.config.outputSchema,
      getKeywordMetricsTool.handler,
    ),
  );
  server.registerTool(
    getSearchConsolePerformanceTool.name,
    withAnnotationTitle(getSearchConsolePerformanceTool.config),
    instrumentMcpToolHandler(
      getSearchConsolePerformanceTool.name,
      getSearchConsolePerformanceTool.config.outputSchema,
      getSearchConsolePerformanceTool.handler,
    ),
  );
  server.registerTool(
    getGa4ReportTool.name,
    withAnnotationTitle(getGa4ReportTool.config),
    instrumentMcpToolHandler(
      getGa4ReportTool.name,
      getGa4ReportTool.config.outputSchema,
      getGa4ReportTool.handler,
    ),
  );
  server.registerTool(
    inspectUrlsTool.name,
    withAnnotationTitle(inspectUrlsTool.config),
    instrumentMcpToolHandler(
      inspectUrlsTool.name,
      inspectUrlsTool.config.outputSchema,
      inspectUrlsTool.handler,
    ),
  );
  server.registerTool(
    runSiteAuditTool.name,
    withAnnotationTitle(runSiteAuditTool.config),
    instrumentMcpToolHandler(
      runSiteAuditTool.name,
      runSiteAuditTool.config.outputSchema,
      runSiteAuditTool.handler,
    ),
  );
  server.registerTool(
    getAuditStatusTool.name,
    withAnnotationTitle(getAuditStatusTool.config),
    instrumentMcpToolHandler(
      getAuditStatusTool.name,
      getAuditStatusTool.config.outputSchema,
      getAuditStatusTool.handler,
    ),
  );
  server.registerTool(
    getAuditIssuesTool.name,
    withAnnotationTitle(getAuditIssuesTool.config),
    instrumentMcpToolHandler(
      getAuditIssuesTool.name,
      getAuditIssuesTool.config.outputSchema,
      getAuditIssuesTool.handler,
    ),
  );
  server.registerTool(
    getAuditPagesTool.name,
    withAnnotationTitle(getAuditPagesTool.config),
    instrumentMcpToolHandler(
      getAuditPagesTool.name,
      getAuditPagesTool.config.outputSchema,
      getAuditPagesTool.handler,
    ),
  );
  server.registerTool(
    getAiSearchVisibilityTool.name,
    withAnnotationTitle(getAiSearchVisibilityTool.config),
    instrumentMcpToolHandler(
      getAiSearchVisibilityTool.name,
      getAiSearchVisibilityTool.config.outputSchema,
      getAiSearchVisibilityTool.handler,
    ),
  );
  server.registerTool(
    getAiSearchCitedSourcesTool.name,
    withAnnotationTitle(getAiSearchCitedSourcesTool.config),
    instrumentMcpToolHandler(
      getAiSearchCitedSourcesTool.name,
      getAiSearchCitedSourcesTool.config.outputSchema,
      getAiSearchCitedSourcesTool.handler,
    ),
  );
  server.registerTool(
    getAiSearchPromptResultsTool.name,
    withAnnotationTitle(getAiSearchPromptResultsTool.config),
    instrumentMcpToolHandler(
      getAiSearchPromptResultsTool.name,
      getAiSearchPromptResultsTool.config.outputSchema,
      getAiSearchPromptResultsTool.handler,
    ),
  );
  server.registerTool(
    findCitationGapsTool.name,
    withAnnotationTitle(findCitationGapsTool.config),
    instrumentMcpToolHandler(
      findCitationGapsTool.name,
      findCitationGapsTool.config.outputSchema,
      findCitationGapsTool.handler,
    ),
  );
}

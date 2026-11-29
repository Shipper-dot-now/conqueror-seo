import {
  Search,
  TrendingUp,
  BarChart3,
  Bookmark,
  Download,
  Users,
  Lightbulb,
  Link,
  MapPin,
  MessageSquare,
  Eye,
  Globe,
  Sparkles,
} from "lucide-react";

type McpTool = {
  name: string;
  title: string;
  description: string;
};

type ToolCategory = {
  label: string;
  tools: McpTool[];
};

const toolCategories: ToolCategory[] = [
  {
    label: "Keywords",
    tools: [
      {
        name: "research_keywords",
        title: "Research keywords",
        description: "Get keyword ideas with volume, difficulty, and CPC.",
      },
      {
        name: "get_rank_tracker",
        title: "Get rank tracking positions",
        description: "Read tracked keyword positions.",
      },
      {
        name: "get_keyword_metrics",
        title: "Get keyword metrics",
        description:
          "Volume, difficulty, intent, CPC, and trends for any keyword list.",
      },
      {
        name: "list_saved_keywords",
        title: "Get saved keywords",
        description: "Pull your saved keyword lists.",
      },
      {
        name: "save_keywords",
        title: "Save keywords",
        description: "Save keywords back to Conqueror.",
      },
    ],
  },
  {
    label: "Competitive Research",
    tools: [
      {
        name: "get_serp_results",
        title: "Get SERP results",
        description: "See live Google results for a keyword.",
      },
      {
        name: "find_serp_competitors",
        title: "Find SERP competitors",
        description: "Compare domains across a keyword set.",
      },
      {
        name: "get_ranked_keywords",
        title: "Get ranked keywords",
        description: "Find exact keyword, page, and rank rows.",
      },
      {
        name: "get_domain_overview",
        title: "Get domain overview",
        description: "Summarize a domain's organic footprint.",
      },
      {
        name: "get_domain_keyword_suggestions",
        title: "Get domain keywords",
        description: "Find keywords a domain already ranks for.",
      },
      {
        name: "get_backlinks_overview",
        title: "Get backlinks overview",
        description: "Check backlink and referring-domain stats.",
      },
      {
        name: "get_backlinks_profile",
        title: "Get backlinks profile",
        description: "Fetch paginated link-level backlink rows.",
      },
    ],
  },
  {
    label: "Local Business",
    tools: [
      {
        name: "search_local_businesses",
        title: "Search local businesses",
        description: "Find local business candidates near a coordinate.",
      },
      {
        name: "get_local_serp_results",
        title: "Get local SERP results",
        description: "Fetch one Maps or Local Finder result set.",
      },
      {
        name: "get_google_business_questions",
        title: "Get business questions",
        description: "Read Google Business Profile Q&A rows.",
      },
    ],
  },
  {
    label: "Search Console",
    tools: [
      {
        name: "get_search_console_performance",
        title: "Get Search Console performance",
        description:
          "Read clicks, impressions, CTR, and position from Search Console.",
      },
      {
        name: "inspect_urls",
        title: "Inspect URLs",
        description:
          "Check index status, crawl, and canonical for up to 10 URLs.",
      },
    ],
  },
  {
    label: "Analytics",
    tools: [
      {
        name: "get_ga4_report",
        title: "Get Google Analytics report",
        description:
          "Read sessions, landing pages, and key events from GA4, organic-only when asked.",
      },
    ],
  },
  {
    label: "AI Search",
    tools: [
      {
        name: "get_ai_search_visibility",
        title: "Get AI Search visibility",
        description:
          "Brand mentions and Share of Voice across ChatGPT and Google AI Overview.",
      },
      {
        name: "get_ai_search_cited_sources",
        title: "Get AI Search cited sources",
        description:
          "Which URLs AI answers cite as sources, and the prompts behind them.",
      },
      {
        name: "get_ai_search_prompt_results",
        title: "Get AI Search prompt results",
        description:
          "Ask one prompt across up to 4 LLMs and read each raw answer.",
      },
      {
        name: "find_citation_gaps",
        title: "Find citation gaps",
        description:
          "Prompts where AI answers mention the brand without citing your site.",
      },
      {
        name: "track_citation_baseline",
        title: "Track citation baseline",
        description:
          "Record who was cited before a change, so the citation can be rechecked later.",
      },
      {
        name: "list_citation_rechecks",
        title: "List citation rechecks",
        description:
          "See where each tracked citation stands, including gained citations.",
      },
    ],
  },
];

function getToolIcon(toolName: string): React.ReactNode {
  if (toolName.includes("research_keywords"))
    return <Search className="w-4 h-4 text-primary" />;
  if (toolName.includes("get_rank_tracker"))
    return <TrendingUp className="w-4 h-4 text-primary" />;
  if (toolName.includes("get_keyword_metrics"))
    return <BarChart3 className="w-4 h-4 text-primary" />;
  if (toolName.includes("list_saved_keywords"))
    return <Bookmark className="w-4 h-4 text-primary" />;
  if (toolName.includes("save_keywords"))
    return <Download className="w-4 h-4 text-primary" />;
  if (toolName.includes("find_serp_competitors"))
    return <Users className="w-4 h-4 text-primary" />;
  if (toolName.includes("get_domain_keyword_suggestions"))
    return <Lightbulb className="w-4 h-4 text-primary" />;
  if (toolName.includes("backlink"))
    return <Link className="w-4 h-4 text-primary" />;
  if (toolName.includes("local_businesses") || toolName.includes("local_serp"))
    return <MapPin className="w-4 h-4 text-primary" />;
  if (toolName.includes("business_questions"))
    return <MessageSquare className="w-4 h-4 text-primary" />;
  if (toolName.includes("inspect_urls"))
    return <Eye className="w-4 h-4 text-primary" />;
  if (toolName.includes("ai_search"))
    return <Sparkles className="w-4 h-4 text-primary" />;
  if (
    toolName.includes("get_serp_results") ||
    toolName.includes("get_domain_overview")
  )
    return <Globe className="w-4 h-4 text-primary" />;
  return <Search className="w-4 h-4 text-primary" />;
}

export function AvailableTools() {
  return (
    <div className="space-y-8">
      {toolCategories.map((cat) => (
        <div key={cat.label}>
          <h3 className="text-xs font-semibold uppercase tracking-wide text-base-content/50 mb-4">
            {cat.label}
          </h3>
          <div className="grid gap-4 md:grid-cols-2">
            {cat.tools.map((tool) => (
              <div
                key={tool.name}
                className="flex items-center gap-2.5 rounded-lg bg-base-100 p-3 border border-base-300 hover:border-primary transition-colors"
              >
                <div className="shrink-0 flex items-center justify-center w-8 h-8 rounded-md bg-primary/10">
                  {getToolIcon(tool.name)}
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-semibold text-base-content">
                    {tool.title}
                  </p>
                  <p className="text-xs text-base-content/60 leading-snug">
                    {tool.description}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

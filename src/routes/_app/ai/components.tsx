import {
  ClaudeIcon,
  CodexIcon,
  StarIcon,
  GitHubIcon,
} from "@/client/features/ai-mcp/AgentIcons";
import { AvailableTools } from "@/client/features/ai-mcp/AvailableTools";
import {
  CodeBlock,
  Collapsible,
  CopyButton,
} from "@/client/features/ai-mcp/SetupControls";
import { McpClientConfiguration } from "./McpClientConfiguration";
import { ISSUES_URL } from "@/shared/brand";

export { McpClientConfiguration };

const SKILLS_REPO = "Shipper-dot-now/conqueror-skills";
const SKILL_NAMES = [
  "conqueror-seo-project-setup",
  "conqueror-seo-coach",
  "conqueror-keyword-research",
  "conqueror-keyword-clustering",
  "conqueror-competitive-landscape",
  "conqueror-competitor-analysis",
  "conqueror-link-prospecting",
  "conquer-keyword",
];
const SKILLS_INSTALL = `npx skills add ${SKILLS_REPO}`;
const ALL_SKILLS_INSTALL = `npx skills add ${SKILLS_REPO} --skill '*'`;
const CLAUDE_CODE_SKILLS_INSTALL = `npx skills add ${SKILLS_REPO} --skill '*' --agent claude-code`;
const CODEX_SKILLS_INSTALL = `npx skills add ${SKILLS_REPO} --skill '*' --agent codex`;
const SKILLS_MANUAL_INSTALL = `git clone https://github.com/${SKILLS_REPO}.git

# Codex
mkdir -p ~/.codex/skills
cp -R conqueror-skills/skills/* ~/.codex/skills/

# Claude Code
mkdir -p ~/.claude/skills
cp -R conqueror-skills/skills/* ~/.claude/skills/

# Open Claw
mkdir -p ~/.openclaw/skills
cp -R conqueror-skills/skills/* ~/.openclaw/skills/

# Hermes Agent
mkdir -p ~/.hermes/skills
cp -R conqueror-skills/skills/* ~/.hermes/skills/`;

export function McpServerConnection({ mcpUrl }: { mcpUrl: string }) {
  return (
    <section className="mt-8">
      <h2 className="text-lg font-semibold text-base-content mb-3">
        MCP Server Connection
      </h2>
      <p className="text-sm text-base-content/70 mb-6">
        Connect your AI agent to Conqueror. Run keyword research, SERP analysis,
        domain lookups, and backlink reviews from your editor or chat.
      </p>
      <div className="rounded-lg border border-base-300 bg-base-200 px-4 py-3.5">
        <div className="flex items-center justify-between gap-3">
          <p className="text-xs font-medium uppercase tracking-wide text-base-content/50">
            MCP server URL
          </p>
          <CopyButton value={mcpUrl} successMessage="MCP URL copied" />
        </div>
        <code className="mt-2 block break-all font-mono text-sm text-base-content">
          {mcpUrl}
        </code>
      </div>
      <p className="mt-2.5 text-xs text-base-content/55 leading-relaxed">
        Paste this into any MCP client. This URL points at the Conqueror
        instance you are using now, whether hosted, self-hosted, or local. Sign
        in with Conqueror when prompted.
      </p>
    </section>
  );
}

export function ConquerorSkills() {
  return (
    <section>
      <h2 className="text-lg font-semibold text-base-content mb-3">
        Conqueror Skills
      </h2>
      <p className="text-sm text-base-content/70 mb-6">
        Install reusable SEO workflows for your AI agent. Skills call
        Conqueror's MCP tools when you need live SERP, keyword, backlink, or
        domain data.
      </p>
      <div className="divide-y divide-base-300 overflow-hidden rounded-lg border border-base-300 bg-base-200">
        <Collapsible
          id="skills-add"
          title="Install with skills add"
          subtitle="Recommended cross-agent installer"
          icon={<StarIcon className="size-5" />}
        >
          <CodeBlock code={SKILLS_INSTALL} />
          <p className="text-sm text-base-content/70">
            You can also auto-accept each Conqueror skill:
          </p>
          <CodeBlock code={ALL_SKILLS_INSTALL} />
        </Collapsible>
        <Collapsible
          id="claude-code-skills"
          title="Install for Claude Code"
          subtitle="Target Claude Code only"
          icon={<ClaudeIcon className="size-5" />}
        >
          <CodeBlock code={CLAUDE_CODE_SKILLS_INSTALL} />
        </Collapsible>
        <Collapsible
          id="codex-skills"
          title="Install for Codex"
          subtitle="Target OpenAI Codex only"
          icon={<CodexIcon className="size-5" />}
        >
          <CodeBlock code={CODEX_SKILLS_INSTALL} />
        </Collapsible>
        {/* <Collapsible
          id="grok-skills"
          title="Install for Grok"
          subtitle="Coming soon"
          icon={<GrokIcon className="size-5" />}
        >
          <p className="text-sm text-base-content/70">
            Grok skills support is coming soon. For now, you can connect the
            Conqueror MCP server directly to access SEO research tools.
          </p>
        </Collapsible> */}
        <Collapsible
          id="manual-skills"
          title="Manual GitHub install"
          subtitle="Clone the repo and copy the skills"
          icon={<GitHubIcon className="size-5" />}
        >
          <CodeBlock code={SKILLS_MANUAL_INSTALL} />
        </Collapsible>
      </div>
      <div className="mt-6">
        <p className="text-sm text-base-content/70 mb-4">
          Start with{" "}
          <span className="font-mono font-semibold text-base-content">
            /conqueror-seo-project-setup
          </span>
          . It will ask about your project and configure your workspace.
        </p>
        <p className="text-xs font-medium uppercase tracking-wide text-base-content/50 mb-4">
          Available skills
        </p>
        <div className="flex flex-wrap gap-2">
          {SKILL_NAMES.map((skill) => (
            <button
              key={skill}
              onClick={() => {
                void navigator.clipboard.writeText(`/${skill}`);
              }}
              className="px-3 py-1.5 rounded-full bg-base-300 hover:bg-primary hover:text-primary-content text-base-content text-sm font-mono transition-colors cursor-pointer border border-base-300 hover:border-primary"
              title="Click to copy"
            >
              /{skill}
            </button>
          ))}
        </div>
      </div>
    </section>
  );
}

export function ResourcesTab() {
  return (
    <div className="mt-8 space-y-12">
      <section>
        <h2 className="text-lg font-semibold text-base-content mb-6">
          Example Prompts
        </h2>
        <div className="space-y-3">
          {[
            "Find my three best ranking opportunities.",
            "Research this query and suggest how to improve my existing page for it.",
            "Run a site audit and list the issues to fix first.",
          ].map((prompt) => (
            <div
              key={prompt}
              className="p-4 rounded-lg bg-base-200 border border-base-300 hover:border-primary/30 transition-colors group flex items-center justify-between"
            >
              <p className="text-sm text-base-content">{prompt}</p>
              <CopyButton value={prompt} successMessage="Copied" iconOnly />
            </div>
          ))}
        </div>
      </section>

      <section>
        <h2 className="text-lg font-semibold text-base-content mb-6">
          Available Tools
        </h2>
        <AvailableTools />
      </section>

      <section>
        <h2 className="text-lg font-semibold text-base-content mb-6">
          Roadmap
        </h2>
        <ul className="space-y-4">
          {[
            {
              title: "In-app SEO Research Agent",
              description:
                "Ask questions and run research without leaving Conqueror",
            },
            {
              title: "Content Assistant",
              description:
                "Generate drafts using saved keywords and business context",
            },
          ].map((item) => (
            <li key={item.title} className="flex gap-3 text-sm">
              <span className="text-base-content/40 mt-1">—</span>
              <div>
                <p className="font-medium text-base-content">{item.title}</p>
                <p className="text-base-content/70 text-sm">
                  {item.description}
                </p>
              </div>
            </li>
          ))}
        </ul>
      </section>

      <section className="pt-8 border-t border-base-300">
        <p className="text-xs text-base-content/55 leading-relaxed">
          Have feedback?{" "}
          <a
            className="link link-primary font-medium"
            href={ISSUES_URL}
            target="_blank"
            rel="noopener noreferrer"
          >
            Open an issue on GitHub
          </a>
        </p>
      </section>
    </div>
  );
}

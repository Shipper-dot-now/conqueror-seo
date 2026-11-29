import {
  ClaudeIcon,
  CodexIcon,
  ChatGPTIcon,
  GrokIcon,
  OpenClawIcon,
  CursorIcon,
} from "@/client/features/ai-mcp/AgentIcons";
import { CodeBlock, Collapsible } from "@/client/features/ai-mcp/SetupControls";

export function McpClientConfiguration({ mcpUrl }: { mcpUrl: string }) {
  return (
    <section>
      <h2 className="text-lg font-semibold text-base-content mb-2">
        MCP Client Configuration
      </h2>
      <p className="text-sm text-base-content/70 mb-6">
        Connect your AI agent to research keywords, identify SEO opportunities,
        improve your pages and monitor results.
      </p>

      <div className="mt-4 divide-y divide-base-300 overflow-hidden rounded-lg border border-base-300 bg-base-200">
        <Collapsible
          id="chatgpt"
          title="ChatGPT"
          subtitle="Connect via developer mode"
          icon={<ChatGPTIcon className="size-5" />}
        >
          <ol className="ml-5 list-decimal space-y-1.5 text-sm text-base-content/70 leading-relaxed">
            <li>Visit https://chatgpt.com/</li>
            <li>
              Go to Settings → Apps → Advanced settings and turn on Developer
              mode
            </li>
            <li>Go to Settings → Apps and click "Create"</li>
            <li>Name it Conqueror and paste the MCP URL below</li>
            <li>
              Select OAuth authentication, then complete the authorization
            </li>
            <li>Click "Create" and connect the app</li>
          </ol>
          <CodeBlock code={mcpUrl} />
        </Collapsible>

        <Collapsible
          id="claude"
          title="Claude"
          subtitle="Add a custom connector on claude.ai"
          icon={<ClaudeIcon className="size-5" />}
        >
          <ol className="ml-5 list-decimal space-y-1.5 text-sm text-base-content/70 leading-relaxed">
            <li>Visit https://claude.ai/</li>
            <li>Go to Customize → Connectors</li>
            <li>Click '+' → 'Add custom connector'</li>
            <li>Paste the MCP URL below and click 'Add'</li>
            <li>Click 'Connect' and approve access</li>
          </ol>
          <CodeBlock code={mcpUrl} />
          <p className="text-sm text-base-content/70 mt-3">
            On Team and Enterprise plans an owner adds it under Organization
            settings → Connectors first.
          </p>
        </Collapsible>

        <Collapsible
          id="grok"
          title="Grok"
          subtitle="Add a custom connector on grok.com"
          icon={<GrokIcon className="size-5" />}
        >
          <ol className="ml-5 list-decimal space-y-1.5 text-sm text-base-content/70 leading-relaxed">
            <li>Visit https://grok.com/</li>
            <li>Go to Settings → Connect Apps</li>
            <li>Scroll to the bottom and click 'Add a custom connector'</li>
            <li>
              Name it conqueror, paste the MCP URL below and leave Headers empty
            </li>
            <li>Click 'Add MCP', then sign in and approve access</li>
          </ol>
          <CodeBlock code={mcpUrl} />
        </Collapsible>

        <Collapsible
          id="claude-code"
          title="Claude Code"
          subtitle="Add with the CLI"
          icon={<ClaudeIcon className="size-5" />}
        >
          <p className="text-sm text-base-content/70">
            Open your terminal and run the command below to add Conqueror as an
            MCP server:
          </p>
          <CodeBlock
            code={`claude mcp add --transport http --scope user conqueror ${mcpUrl}`}
          />
          <p className="text-sm text-base-content/70 mt-3">
            Then run <code>/mcp</code> inside Claude Code and pick Conqueror to
            complete the OAuth sign-in.
          </p>
        </Collapsible>

        <Collapsible
          id="cursor"
          title="Cursor"
          subtitle="Settings → Tools & MCP"
          icon={<CursorIcon className="size-5" />}
        >
          <ol className="ml-5 list-decimal space-y-1.5 text-sm text-base-content/70 leading-relaxed">
            <li>Open Cursor Settings → Tools & MCP</li>
            <li>Click 'New MCP Server' — this opens mcp.json</li>
            <li>Add Conqueror under 'mcpServers' as shown below</li>
            <li>Save, then approve access in the browser Cursor opens</li>
          </ol>
          <CodeBlock
            code={`{
  "mcpServers": {
    "conqueror": {
      "url": "${mcpUrl}"
    }
  }
}`}
          />
          <p className="text-sm text-base-content/70 mt-3">
            Use <code>~/.cursor/mcp.json</code> to make Conqueror available in
            every project, or <code>.cursor/mcp.json</code> inside a project to
            scope it there.
          </p>
        </Collapsible>

        <Collapsible
          id="codex"
          title="Codex"
          subtitle="Add with the CLI"
          icon={<CodexIcon className="size-5" />}
        >
          <p className="text-sm text-base-content/70">
            Open your terminal and run the command below to add Conqueror as an
            MCP server:
          </p>
          <CodeBlock code={`codex mcp add conqueror --url ${mcpUrl}`} />
          <p className="text-sm text-base-content/70 mt-3">
            Codex detects OAuth and starts the sign-in itself — approve access
            in the browser it opens. Run <code>codex mcp login conqueror</code>{" "}
            if you need to re-authorize later.
          </p>
        </Collapsible>

        <Collapsible
          id="codex-desktop"
          title="Codex Desktop"
          subtitle="Settings → Plugins → Add MCP server"
          icon={<CodexIcon className="size-5" />}
        >
          <ol className="ml-5 list-decimal space-y-1.5 text-sm text-base-content/70 leading-relaxed">
            <li>Open Codex Desktop and go to Settings → Plugins</li>
            <li>Click 'Add' → 'Add MCP server'</li>
            <li>Name it Conqueror and set Type to 'Streamable HTTP'</li>
            <li>Paste the MCP URL below and click 'Save'</li>
          </ol>
          <CodeBlock code={mcpUrl} />
        </Collapsible>

        <OpenClawSetup mcpUrl={mcpUrl} />

        <Collapsible
          id="grok-bot"
          title="Grok Bot"
          subtitle="Ask Grok to connect, then authorize"
          icon={
            <img
              src="/grok-bot.jpeg"
              alt="Grok bot"
              className="size-5 rounded"
            />
          }
        >
          <ol className="ml-5 list-decimal space-y-1.5 text-sm text-base-content/70 leading-relaxed">
            <li>Open a chat with Grok Bot</li>
            <li>Send the message below to connect the MCP server</li>
            <li>Click 'Authorize' when the authorization page opens</li>
          </ol>
          <CodeBlock code={`Connect this MCP server: ${mcpUrl}`} />
        </Collapsible>

        <HermesSetup mcpUrl={mcpUrl} />
      </div>
    </section>
  );
}

// Open Claw and Hermes are the only clients documented with two setup
// routes, so they live apart from the single-path clients above.

function OpenClawSetup({ mcpUrl }: { mcpUrl: string }) {
  return (
    <Collapsible
      id="open-claw"
      title="Open Claw"
      subtitle="Configure via CLI or config file"
      icon={<OpenClawIcon className="size-5" />}
    >
      <div className="space-y-4">
        <div>
          <p className="text-sm font-medium text-base-content mb-2">
            Option 1: Using CLI (Recommended)
          </p>
          <p className="text-sm text-base-content/70 mb-3">
            Run the command below to add Conqueror as an MCP server:
          </p>
          <CodeBlock
            code={`openclaw mcp add conqueror \\
  --url ${mcpUrl} \\
  --transport streamable-http \\
  --auth oauth \\
  --timeout 20`}
          />
          <p className="text-sm text-base-content/70 mt-3">
            Then authorize — OpenClaw prints an authorization URL, opens your
            browser, and exchanges the token automatically:
          </p>
          <CodeBlock code="openclaw mcp login conqueror" />
        </div>
        <div className="border-t border-base-300 pt-4">
          <p className="text-sm font-medium text-base-content mb-2">
            Option 2: Edit openclaw.json
          </p>
          <p className="text-sm text-base-content/70 mb-3">
            Edit ~/.openclaw/openclaw.json and add under "mcp.servers":
          </p>
          <CodeBlock
            code={`{
  "mcp": {
    "servers": {
      "conqueror": {
        "url": "${mcpUrl}",
        "transport": "streamable-http",
        "auth": "oauth",
        "timeout": 20
      }
    }
  }
}`}
          />
          <p className="text-sm text-base-content/70 mt-3">
            Then run <code>openclaw mcp login conqueror</code> to authorize, and{" "}
            <code>openclaw mcp reload</code> to pick up the config.
          </p>
        </div>
      </div>
    </Collapsible>
  );
}

function HermesSetup({ mcpUrl }: { mcpUrl: string }) {
  return (
    <Collapsible
      id="hermes-agent"
      title="Hermes Agent"
      subtitle="Add with the CLI or config.yaml"
      icon={
        <img src="/hermes.jpeg" alt="Hermes Agent" className="size-5 rounded" />
      }
    >
      <div className="space-y-4">
        <div>
          <p className="text-sm font-medium text-base-content mb-2">
            Option 1: Using CLI (Recommended)
          </p>
          <p className="text-sm text-base-content/70 mb-3">
            Run the command below in your terminal:
          </p>
          <CodeBlock
            code={`hermes mcp add conqueror \\
  --url ${mcpUrl} \\
  --auth oauth`}
          />
          <p className="text-sm text-base-content/70 mt-3">
            Run it in an interactive terminal — Hermes needs one to open the
            browser for authorization. Use{" "}
            <code>hermes mcp login conqueror</code> to re-authorize later.
          </p>
        </div>
        <div className="border-t border-base-300 pt-4">
          <p className="text-sm font-medium text-base-content mb-2">
            Option 2: Edit config.yaml
          </p>
          <p className="text-sm text-base-content/70 mb-3">
            Add Conqueror under <code>mcp_servers</code> in{" "}
            <code>~/.hermes/config.yaml</code>:
          </p>
          <CodeBlock
            code={`mcp_servers:
  conqueror:
    url: "${mcpUrl}"
    auth: oauth`}
          />
          <p className="text-sm text-base-content/70 mt-3">
            Then run <code>/reload-mcp</code> in Hermes to pick it up.
          </p>
        </div>
      </div>
    </Collapsible>
  );
}

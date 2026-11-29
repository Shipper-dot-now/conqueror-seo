import { SafeExternalLink } from "@/client/components/SafeExternalLink";
import { N8nIcon } from "@/client/features/ai-mcp/AgentIcons";
import { CodeBlock, Collapsible } from "@/client/features/ai-mcp/SetupControls";

const N8N_PACKAGE = "@conquerorapp/n8n-nodes-conqueror";
const N8N_README = "https://github.com/Shipper-dot-now/n8n-nodes-conqueror";

// Workflow tools call the REST API with an API key from the section above,
// rather than connecting over MCP, so they get their own section after it.
//
// n8n Cloud only lists community nodes n8n has verified. Until that happens the
// node installs on self-hosted n8n only, and the card says so, otherwise a
// Cloud user looks for it in the nodes panel and thinks it is broken.
export function AutomationTools({ appOrigin }: { appOrigin: string }) {
  return (
    <section>
      <h2 className="text-lg font-semibold text-base-content mb-2">
        Automation tools
      </h2>
      <p className="text-sm text-base-content/70 mb-6">
        Use Conqueror in your workflows: keyword research, live Google results,
        domain and backlink data, site audits and AI search visibility, with an
        API key from the section above.
      </p>

      <div className="mt-4 divide-y divide-base-300 overflow-hidden rounded-lg border border-base-300 bg-base-200">
        <Collapsible
          id="n8n"
          title="n8n"
          subtitle="Community node for self-hosted n8n"
          icon={<N8nIcon className="size-5" />}
        >
          <div className="rounded-md bg-base-100 px-3 py-2 text-sm text-base-content/70">
            Available on self-hosted n8n now. On n8n Cloud it appears once n8n
            has verified the node.
          </div>
          <ol className="ml-5 list-decimal space-y-1.5 text-sm text-base-content/70 leading-relaxed">
            <li>In n8n, go to Settings → Community Nodes and click Install</li>
            <li>Enter the package name below and install it</li>
          </ol>
          <CodeBlock code={N8N_PACKAGE} />
          <ol
            start={3}
            className="ml-5 list-decimal space-y-1.5 text-sm text-base-content/70 leading-relaxed"
          >
            <li>Create an API key in the API keys section above</li>
            <li>
              In n8n, add a Conqueror API credential, paste the key and set
              Server URL to <code>{appOrigin}</code>
            </li>
            <li>Add a Conqueror node to a workflow and pick an operation</li>
          </ol>
          <SafeExternalLink
            url={N8N_README}
            label="Operations and example workflows"
            className="inline-flex items-center gap-1 text-sm text-primary hover:underline"
          />
        </Collapsible>
      </div>
    </section>
  );
}

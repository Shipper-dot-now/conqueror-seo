import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { getMcpResource } from "@/lib/oauth-resource";
import { ApiKeysSection } from "@/client/features/ai-mcp/ApiKeysSection";
import { AutomationTools } from "@/client/features/ai-mcp/AutomationTools";
import {
  McpServerConnection,
  McpClientConfiguration,
  ConquerorSkills,
  ResourcesTab,
} from "./ai/components";

const HOSTED_ORIGIN = "https://winwith.conquerorapp.com";

export const Route = createFileRoute("/_app/ai")({
  component: AiPage,
});

function AiPage() {
  const [activeTab, setActiveTab] = useState("access");

  return (
    <div className="h-full overflow-auto bg-base-100 px-6 py-8 pb-24">
      <div className="mx-auto max-w-4xl">
        <div className="mb-8">
          <h1 className="text-2xl font-semibold text-base-content">
            Developers
          </h1>

          <div className="flex gap-4 mt-6 border-b border-base-300">
            <button
              onClick={() => setActiveTab("access")}
              className={`px-4 py-3 font-medium text-sm transition-colors ${
                activeTab === "access"
                  ? "text-primary border-b-2 border-primary bg-primary/10"
                  : "text-base-content/70 hover:text-base-content"
              }`}
            >
              Access
            </button>
            <button
              onClick={() => setActiveTab("resources")}
              className={`px-4 py-3 font-medium text-sm transition-colors ${
                activeTab === "resources"
                  ? "text-primary border-b-2 border-primary bg-primary/10"
                  : "text-base-content/70 hover:text-base-content"
              }`}
            >
              Resources
            </button>
          </div>
        </div>

        {activeTab === "access" && <McpAndSkillsTab />}
        {activeTab === "resources" && <ResourcesTab />}
      </div>
    </div>
  );
}

function McpAndSkillsTab() {
  const appOrigin =
    typeof window === "undefined" ? HOSTED_ORIGIN : window.location.origin;
  const mcpUrl = getMcpResource(appOrigin);

  return (
    <div className="mt-8 space-y-12">
      <McpServerConnection mcpUrl={mcpUrl} />
      <McpClientConfiguration mcpUrl={mcpUrl} />
      <ApiKeysSection appOrigin={appOrigin} />
      <AutomationTools appOrigin={appOrigin} />
      <ConquerorSkills />
    </div>
  );
}

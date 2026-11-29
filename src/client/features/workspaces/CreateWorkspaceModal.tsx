import * as React from "react";
import { useMutation } from "@tanstack/react-query";
import { toast } from "sonner";
import { Modal } from "@/client/components/Modal";
import { getStandardErrorMessage } from "@/client/lib/error-messages";
import { createWorkspace } from "@/serverFunctions/workspaces";
import { WORKSPACE_NAME_MAX_LENGTH } from "@/shared/workspaces";

/**
 * Creates a workspace, then reloads into it.
 *
 * A modal rather than a form inside the switcher's dropdown: daisyUI dropdowns
 * close as soon as focus leaves them, and clicking a button inside one moves
 * focus out on WebKit — so an inline form vanished on the click that was meant
 * to open it. Mirrors CreateProjectModal, which creates a website the same way.
 */
export function CreateWorkspaceModal({ onClose }: { onClose: () => void }) {
  const [name, setName] = React.useState("");

  const createMutation = useMutation({
    mutationFn: () => createWorkspace({ data: { name: name.trim() } }),
    // A full reload rather than a router navigation: creating a workspace also
    // switches into it, and every cached query in memory — websites, billing,
    // keywords — belongs to the workspace being left.
    onSuccess: () => window.location.assign("/"),
    onError: (error) =>
      toast.error(getStandardErrorMessage(error, "Failed to create workspace")),
  });

  const isPending = createMutation.isPending;

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    if (isPending || !name.trim()) return;
    createMutation.mutate();
  };

  return (
    <Modal
      maxWidth="max-w-md"
      onClose={isPending ? undefined : onClose}
      labelledBy="create-workspace-title"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <h2 id="create-workspace-title" className="text-lg font-semibold">
          New workspace
        </h2>

        <label className="flex flex-col gap-1.5 text-sm">
          <span className="font-medium">Name</span>
          <input
            type="text"
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="Client or team name"
            maxLength={WORKSPACE_NAME_MAX_LENGTH}
            autoFocus
            className="input input-bordered w-full"
          />
          <span className="text-xs text-base-content/50">
            A workspace has its own websites and its own teammates.
          </span>
        </label>

        <div className="flex justify-end gap-2">
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={onClose}
            disabled={isPending}
          >
            Cancel
          </button>
          <button
            type="submit"
            className="btn btn-primary btn-sm"
            disabled={isPending || !name.trim()}
          >
            {isPending ? "Creating…" : "Create workspace"}
          </button>
        </div>
      </form>
    </Modal>
  );
}

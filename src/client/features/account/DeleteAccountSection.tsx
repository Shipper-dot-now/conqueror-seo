import { useMutation } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { Modal } from "@/client/components/Modal";
import { getStandardErrorMessage } from "@/client/lib/error-messages";
import { authClient } from "@/lib/auth-client";
import { deleteAccount } from "@/serverFunctions/account";

/**
 * Self-serve account deletion. Typing the account email is the confirmation:
 * it can't be clicked through by accident, and the server checks it again.
 */
export function DeleteAccountSection({ email }: { email: string }) {
  const [modalOpen, setModalOpen] = useState(false);
  const [confirmEmail, setConfirmEmail] = useState("");

  const remove = useMutation({
    mutationFn: () => deleteAccount({ data: { confirmEmail } }),
    onSuccess: async () => {
      // The session row is already gone; this clears the cookie with it.
      await authClient.signOut().catch(() => {});
      window.location.assign("/sign-in");
    },
    onError: (error) => toast.error(getStandardErrorMessage(error)),
  });

  const closeModal = () => {
    if (remove.isPending) return;
    setModalOpen(false);
    setConfirmEmail("");
  };

  const matches = confirmEmail.trim().toLowerCase() === email.toLowerCase();

  return (
    <section className="space-y-3">
      <h2 className="text-sm font-medium text-base-content/50">
        Delete account
      </h2>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between sm:gap-6">
        <p className="text-sm text-base-content/60">
          Permanently delete your account, your workspaces that no one else
          uses, and their data. Any subscription on them is cancelled.
        </p>
        <button
          type="button"
          className="btn btn-outline btn-error btn-sm shrink-0 self-start"
          onClick={() => setModalOpen(true)}
        >
          Delete account…
        </button>
      </div>

      {modalOpen ? (
        <Modal
          maxWidth="max-w-md"
          onClose={closeModal}
          labelledBy="delete-account-title"
        >
          <h3 id="delete-account-title" className="text-lg font-semibold">
            Delete your account?
          </h3>
          <p className="text-sm text-base-content/70">
            This permanently deletes your account and any workspace where
            you&rsquo;re the only member: projects, connections, chats, files
            and billing. Subscriptions on those workspaces are cancelled. You
            leave any shared workspace. This cannot be undone.
          </p>
          <form
            className="flex flex-col gap-2"
            onSubmit={(event) => {
              event.preventDefault();
              if (matches) remove.mutate();
            }}
          >
            <label className="text-sm" htmlFor="delete-account-email">
              Type{" "}
              <span className="font-medium" data-ph-mask>
                {email}
              </span>{" "}
              to confirm.
            </label>
            <input
              id="delete-account-email"
              type="email"
              autoComplete="off"
              className="input input-bordered input-sm w-full"
              placeholder={email}
              value={confirmEmail}
              onChange={(event) => setConfirmEmail(event.target.value)}
              data-ph-mask
            />
            <div className="mt-2 flex justify-end gap-2">
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                disabled={remove.isPending}
                onClick={closeModal}
              >
                Cancel
              </button>
              <button
                type="submit"
                className="btn btn-error btn-sm"
                disabled={remove.isPending || !matches}
              >
                {remove.isPending ? "Deleting…" : "Delete account"}
              </button>
            </div>
          </form>
        </Modal>
      ) : null}
    </section>
  );
}

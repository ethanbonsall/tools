import { useTurnstile } from "@/components/homebase/Turnstile";
import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/router";
import { Download, Trash2 } from "lucide-react";
import { toast, Toaster } from "sonner";
import { Modal } from "@/components/homebase/Modal";
import { wipeStorage } from "@/lib/appCache";

export function AccountDataCard() {
  const challenge = useTurnstile("delete_account");
  const router = useRouter();
  const [exporting, setExporting] = useState(false);
  const [showDelete, setShowDelete] = useState(false);
  const [password, setPassword] = useState("");
  const [confirmText, setConfirmText] = useState("");
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  async function onExport() {
    setExporting(true);
    try {
      const resp = await fetch("/api/account/export", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-homebase": "1" },
        body: "{}",
      });
      if (!resp.ok) throw new Error("Export failed");
      const blob = await resp.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      const stamp = new Date().toISOString().slice(0, 10);
      a.download = `homebase-export-${stamp}.json`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 30000);
      toast.success("Account data exported.");
    } catch {
      toast.error("Couldn’t export your data. Please try again.");
    } finally {
      setExporting(false);
    }
  }

  async function onDelete(e: FormEvent) {
    e.preventDefault();
    setDeleteError(null);
    if (confirmText.trim() !== "DELETE") {
      setDeleteError("Type DELETE to confirm.");
      return;
    }
    if (!challenge.token || deleting) return;
    setDeleting(true);
    try {
      const resp = await fetch("/api/account/delete", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-homebase": "1" },
        body: JSON.stringify({
          password,
          "cf-turnstile-response": challenge.token,
          confirm: "DELETE",
        }),
      });
      const body = (await resp.json().catch(() => ({}))) as {
        error?: string;
        deleted?: boolean;
      };
      if (!resp.ok || body?.deleted !== true) {
        if (resp.status === 403) challenge.notifyFailure();
        else setDeleteError(body.error || "Could not delete account.");
        setDeleting(false);
        return;
      }
      window.dispatchEvent(new Event("hb-expired"));
      await wipeStorage().catch(() => {});
      toast.success("Your account has been permanently deleted.");
      void router.replace("/");
    } catch {
      setDeleteError("Service unavailable. Please try again.");
      setDeleting(false);
    } finally {
      challenge.reset();
    }
  }

  return (
    <section className="panel mt-5 p-5">
      <div>
        <h2 className="font-semibold">Data &amp; Account</h2>
        <p className="mt-0.5 text-xs text-muted">
          Download a JSON copy of your Homebase data (excluding secret API keys
          and tokens) or permanently delete your account. See our{" "}
          <Link href="/privacy" className="underline hover:text-ink">
            Privacy Policy
          </Link>{" "}
          and{" "}
          <Link href="/terms" className="underline hover:text-ink">
            Terms
          </Link>
          .
        </p>
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-2.5">
        <button
          type="button"
          className="hb-secondary"
          disabled={exporting}
          onClick={() => void onExport()}
        >
          <Download size={14} aria-hidden="true" />
          {exporting ? "Exporting…" : "Export my data"}
        </button>
        <button
          type="button"
          className="inline-flex items-center gap-1.5 rounded-full border border-red-500/40 px-4 py-2 text-xs font-semibold text-red-400 transition hover:bg-red-500/10"
          onClick={() => {
            setDeleteError(null);
            setPassword("");
            setConfirmText("");
            challenge.reset();
            setShowDelete(true);
          }}
        >
          <Trash2 size={14} aria-hidden="true" />
          Delete account
        </button>
      </div>

      {showDelete && (
        <Modal
          title="Delete account permanently"
          close={() => {
            if (!deleting) setShowDelete(false);
          }}
        >
          <Toaster id="account-delete" position="top-center" duration={3500} />
          <form
            onSubmit={(e) => void onDelete(e)}
            className="space-y-4 text-sm"
          >
            <p className="text-xs leading-relaxed text-muted">
              This permanently removes your login, tasks, calendar, finances,
              health logs, goals, ideas, career records, uploaded transcripts,
              and saved API keys. This cannot be undone.
            </p>
            <label className="block space-y-1 text-xs">
              <span className="font-medium uppercase tracking-wider text-muted">
                Current password
              </span>
              <input
                type="password"
                required
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full rounded-xl border border-line bg-paper px-3 py-2 text-sm text-ink outline-none focus:border-red-400"
              />
            </label>
            <label className="block space-y-1 text-xs">
              <span className="font-medium uppercase tracking-wider text-muted">
                Type DELETE to confirm
              </span>
              <input
                type="text"
                required
                autoComplete="off"
                placeholder="DELETE"
                value={confirmText}
                onChange={(e) => setConfirmText(e.target.value)}
                className="w-full rounded-xl border border-line bg-paper px-3 py-2 text-sm text-ink outline-none focus:border-red-400"
              />
            </label>
            <div className="hb-check-slot">
              {challenge.widget}
              <p className="text-xs leading-relaxed text-muted">
                If deletion is interrupted, try again here. Some bank links and
                files may already have been removed.
              </p>
            </div>
            {deleteError && (
              <p
                role="alert"
                className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700"
              >
                {deleteError}
              </p>
            )}
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                className="hb-secondary"
                disabled={deleting}
                onClick={() => setShowDelete(false)}
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={
                  deleting ||
                  !challenge.token ||
                  confirmText.trim() !== "DELETE" ||
                  !password
                }
                className="rounded-full bg-red-600 px-4 py-2 text-xs font-semibold text-white transition hover:bg-red-500 disabled:opacity-50"
              >
                {deleting ? "Deleting…" : "Permanently delete"}
              </button>
            </div>
          </form>
        </Modal>
      )}
    </section>
  );
}

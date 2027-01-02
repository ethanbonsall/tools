import { useState, type FormEvent } from "react";
import { KeyRound, Landmark, Sparkles, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { useIntegrations } from "@/lib/useIntegrations";

export function PlaidKeyCard({ owner }: { owner: string }) {
  const { status, query, savePlaid, deletePlaid } = useIntegrations(owner);
  const plaid = status?.plaid;
  const [editing, setEditing] = useState(false);
  const [clientId, setClientId] = useState("");
  const [secret, setSecret] = useState("");
  const [redirect, setRedirect] = useState("");

  const showForm =
    editing || (plaid && plaid.source === "none" && !query.isPending);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    try {
      await savePlaid.mutateAsync({
        client_id: clientId,
        secret,
        redirect: redirect.trim() || undefined,
      });
      setClientId("");
      setSecret("");
      setRedirect("");
      setEditing(false);
      toast.success("Plaid production credentials saved securely.");
    } catch (error) {
      toast.error(
        error instanceof Error
          ? error.message
          : "Couldn’t save Plaid credentials.",
      );
    }
  }

  async function onRemove() {
    if (
      !window.confirm(
        "Remove your saved Plaid credentials? Existing bank connections linked with these keys will stop syncing until you add keys again.",
      )
    ) {
      return;
    }
    try {
      await deletePlaid.mutateAsync();
      setEditing(false);
      toast.success("Plaid credentials removed.");
    } catch (error) {
      toast.error(
        error instanceof Error
          ? error.message
          : "Couldn’t remove Plaid credentials.",
      );
    }
  }

  return (
    <div className="space-y-3 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 font-medium">
          <Landmark size={15} className="text-muted" />
          <span>Plaid production credentials</span>
          {plaid?.source === "user" && (
            <span className="rounded-full border border-line px-2 py-0.5 text-[11px] text-muted">
              Saved · Production
            </span>
          )}
        </div>
        {plaid && !showForm && (
          <div className="flex items-center gap-2">
            <button
              type="button"
              className="hb-secondary"
              onClick={() => {
                setRedirect(plaid.redirect ?? "");
                setEditing(true);
              }}
            >
              <KeyRound size={13} />
              Update key
            </button>
            {plaid.source === "user" && (
              <button
                type="button"
                className="inline-flex items-center gap-1 rounded-full border border-line px-3 py-1 text-xs text-muted transition hover:border-red-400/40 hover:text-red-300"
                disabled={deletePlaid.isPending}
                onClick={() => void onRemove()}
              >
                <Trash2 size={12} />
                Remove
              </button>
            )}
          </div>
        )}
      </div>

      {plaid?.source === "user" && !showForm && (
        <p className="text-xs text-muted">
          Client ID {plaid.clientIdHint} · Secret {plaid.hint}
          {plaid.redirect ? ` · OAuth redirect ${plaid.redirect}` : ""}. Stored
          encrypted on the server and never sent back to the browser.
        </p>
      )}

      {showForm && (
        <form onSubmit={(e) => void onSubmit(e)} className="space-y-3 pt-1">
          <p className="text-xs text-muted">
            Paste your production Client ID and Secret from the{" "}
            <a
              href="https://dashboard.plaid.com/"
              target="_blank"
              rel="noopener noreferrer"
              className="text-mint underline-offset-2 hover:underline"
            >
              Plaid Dashboard
            </a>{" "}
            to connect your bank accounts. Values are encrypted with AES-256-GCM
            on the server and scoped strictly to your account.
          </p>
          {status && !status.encryptionReady && (
            <p role="alert" className="text-xs text-amber-300">
              Saving keys requires CREDENTIALS_KEY or PLAID_TOKEN_KEY to be set
              on the server.
            </p>
          )}
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block space-y-1 text-xs">
              <span className="font-medium uppercase tracking-wider text-muted">
                Client ID
              </span>
              <input
                required
                autoComplete="off"
                placeholder="Plaid client_id"
                value={clientId}
                onChange={(e) => setClientId(e.target.value)}
                className="w-full rounded-xl border border-line bg-paper px-3 py-2 text-sm text-ink outline-none focus:border-mint"
              />
            </label>
            <label className="block space-y-1 text-xs">
              <span className="font-medium uppercase tracking-wider text-muted">
                Production secret
              </span>
              <input
                required
                type="password"
                autoComplete="new-password"
                placeholder="Plaid production secret"
                value={secret}
                onChange={(e) => setSecret(e.target.value)}
                className="w-full rounded-xl border border-line bg-paper px-3 py-2 text-sm text-ink outline-none focus:border-mint"
              />
            </label>
          </div>
          <label className="block space-y-1 text-xs">
            <span className="font-medium uppercase tracking-wider text-muted">
              OAuth redirect URI (optional)
            </span>
            <input
              autoComplete="off"
              placeholder="https://your-domain.com/finances"
              value={redirect}
              onChange={(e) => setRedirect(e.target.value)}
              className="w-full rounded-xl border border-line bg-paper px-3 py-2 text-sm text-ink outline-none focus:border-mint"
            />
          </label>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="submit"
              className="hb-primary"
              disabled={savePlaid.isPending}
            >
              {savePlaid.isPending ? "Saving…" : "Save Plaid credentials"}
            </button>
            {editing && (
              <button
                type="button"
                className="hb-secondary"
                onClick={() => {
                  setEditing(false);
                  setSecret("");
                }}
              >
                Cancel
              </button>
            )}
          </div>
        </form>
      )}
    </div>
  );
}

export function GeminiKeyCard({ owner }: { owner: string }) {
  const { status, query, saveGemini, deleteGemini } = useIntegrations(owner);
  const gemini = status?.gemini;
  const [editing, setEditing] = useState(false);
  const [apiKey, setApiKey] = useState("");
  const [mode, setMode] = useState<"posting" | "profile">("posting");
  const [model, setModel] = useState("");

  const showForm =
    editing || (gemini && gemini.source === "none" && !query.isPending);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    try {
      await saveGemini.mutateAsync({
        api_key: apiKey,
        mode,
        model: model.trim() || undefined,
      });
      setApiKey("");
      setModel("");
      setEditing(false);
      toast.success("Gemini API key saved securely.");
    } catch (error) {
      toast.error(
        error instanceof Error
          ? error.message
          : "Couldn’t save Gemini API key.",
      );
    }
  }

  async function onRemove() {
    if (!window.confirm("Remove your saved Gemini API key?")) return;
    try {
      await deleteGemini.mutateAsync();
      setEditing(false);
      toast.success("Gemini API key removed.");
    } catch (error) {
      toast.error(
        error instanceof Error
          ? error.message
          : "Couldn’t remove Gemini API key.",
      );
    }
  }

  return (
    <div className="space-y-3 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 font-medium">
          <Sparkles size={15} className="text-muted" />
          <span>Gemini API key (Job auto-apply)</span>
          {gemini?.source === "user" && (
            <span className="rounded-full border border-line px-2 py-0.5 text-[11px] text-muted">
              Saved ·{" "}
              {gemini.mode === "profile" ? "Full tailoring" : "Job text only"}
            </span>
          )}
        </div>
        {gemini && !showForm && (
          <div className="flex items-center gap-2">
            <button
              type="button"
              className="hb-secondary"
              onClick={() => {
                setMode(gemini.mode === "profile" ? "profile" : "posting");
                setModel(gemini.model ?? "");
                setEditing(true);
              }}
            >
              <KeyRound size={13} />
              Update key
            </button>
            {gemini.source === "user" && (
              <button
                type="button"
                className="inline-flex items-center gap-1 rounded-full border border-line px-3 py-1 text-xs text-muted transition hover:border-red-400/40 hover:text-red-300"
                disabled={deleteGemini.isPending}
                onClick={() => void onRemove()}
              >
                <Trash2 size={12} />
                Remove
              </button>
            )}
          </div>
        )}
      </div>

      {gemini?.source === "user" && !showForm && (
        <p className="text-xs text-muted">
          Key {gemini.hint}
          {gemini.model ? ` · Model ${gemini.model}` : ""}. Used for résumé
          tailoring, job analysis, and résumé import when you opt in. Stored
          encrypted on the server.
        </p>
      )}

      {showForm && (
        <form onSubmit={(e) => void onSubmit(e)} className="space-y-3 pt-1">
          <p className="text-xs text-muted">
            Paste your own Gemini API key from{" "}
            <a
              href="https://aistudio.google.com/apikey"
              target="_blank"
              rel="noopener noreferrer"
              className="text-mint underline-offset-2 hover:underline"
            >
              Google AI Studio
            </a>
            . It is encrypted with AES-256-GCM on the server and never sent back
            to the browser.
          </p>
          {status && !status.encryptionReady && (
            <p role="alert" className="text-xs text-amber-300">
              Saving keys requires CREDENTIALS_KEY or PLAID_TOKEN_KEY to be set
              on the server.
            </p>
          )}
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block space-y-1 text-xs">
              <span className="font-medium uppercase tracking-wider text-muted">
                Gemini API key
              </span>
              <input
                required
                type="password"
                autoComplete="new-password"
                placeholder="AIza..."
                value={apiKey}
                onChange={(e) => setApiKey(e.target.value)}
                className="w-full rounded-xl border border-line bg-paper px-3 py-2 text-sm text-ink outline-none focus:border-mint"
              />
            </label>
            <label className="block space-y-1 text-xs">
              <span className="font-medium uppercase tracking-wider text-muted">
                Data sharing mode
              </span>
              <select
                value={mode}
                onChange={(e) =>
                  setMode(
                    e.target.value === "profile" ? "profile" : "posting",
                  )
                }
                className="w-full rounded-xl border border-line bg-paper px-3 py-2 text-sm text-ink outline-none focus:border-mint"
              >
                <option value="posting">
                  Public job text only (ranks your bullets)
                </option>
                <option value="profile">
                  Full tailoring &amp; PDF résumé import
                </option>
              </select>
            </label>
          </div>
          <label className="block space-y-1 text-xs">
            <span className="font-medium uppercase tracking-wider text-muted">
              Model (optional)
            </span>
            <input
              autoComplete="off"
              placeholder="gemini-3.5-flash-lite"
              value={model}
              onChange={(e) => setModel(e.target.value)}
              className="w-full rounded-xl border border-line bg-paper px-3 py-2 text-sm text-ink outline-none focus:border-mint"
            />
          </label>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="submit"
              className="hb-primary"
              disabled={saveGemini.isPending}
            >
              {saveGemini.isPending ? "Saving…" : "Save Gemini API key"}
            </button>
            {editing && (
              <button
                type="button"
                className="hb-secondary"
                onClick={() => {
                  setEditing(false);
                  setApiKey("");
                }}
              >
                Cancel
              </button>
            )}
          </div>
        </form>
      )}
    </div>
  );
}

export function IntegrationsSettings({ owner }: { owner: string }) {
  const { status, query } = useIntegrations(owner);
  if (query.isPending || !status || status.isOwner) return null;

  return (
    <section className="panel mt-5 space-y-5 p-5">
      <div>
        <h2 className="font-semibold">API Keys &amp; Integrations</h2>
        <p className="mt-0.5 text-xs text-muted">
          Optional—core Homebase features and manual finance tracking work
          without keys. Add your own production Plaid credentials for bank
          linking and your own Gemini API key for job résumé tailoring, cover
          letters, and PDF imports.
        </p>
      </div>
      <PlaidKeyCard owner={owner} />
      <div className="border-t border-line" />
      <GeminiKeyCard owner={owner} />
    </section>
  );
}


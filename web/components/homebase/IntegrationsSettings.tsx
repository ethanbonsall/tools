import Link from "next/link";
import { useState, useEffect, type ReactNode, type FormEvent } from "react";
import { ChevronDown } from "lucide-react";
import { toast } from "sonner";
import { DeleteConfirm } from "@/components/homebase/DeleteConfirm";
import { useIntegrations } from "@/lib/useIntegrations";

export function PlaidKeyCard({ owner }: { owner: string }) {
  const { status, query, savePlaid, deletePlaid } = useIntegrations(owner);
  const plaid = status?.plaid;
  const [editing, setEditing] = useState(false);
  const [clientId, setClientId] = useState("");
  const [secret, setSecret] = useState("");
  const [redirect, setRedirect] = useState("");
  const [confirmRemove, setConfirmRemove] = useState(false);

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
    try {
      await deletePlaid.mutateAsync();
      setConfirmRemove(false);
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
              Update key
            </button>
            {plaid.source === "user" && (
              <DeleteConfirm
                label="Remove Plaid credentials"
                armed={confirmRemove}
                setArmed={setConfirmRemove}
                disabled={deletePlaid.isPending}
                onConfirm={() => void onRemove()}
              />
            )}
          </div>
        )}
      </div>

      {plaid?.source === "user" && !showForm && (
        <p className="text-xs text-muted">
          Saved · Production · Client ID {plaid.clientIdHint} · Secret{" "}
          {plaid.hint}
          {plaid.redirect ? ` · OAuth redirect ${plaid.redirect}` : ""}. Stored
          encrypted on the server and never sent back to the browser.
        </p>
      )}

      {showForm && (
        <form onSubmit={(e) => void onSubmit(e)} className="space-y-3 pt-1">
          {status && !status.encryptionReady && (
            <p role="alert" className="text-xs text-amber-300">
              Saving credentials is unavailable. Contact the site administrator.
            </p>
          )}
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block space-y-1 text-xs">
              <span className="font-medium text-muted">Client ID</span>
              <input
                required
                autoComplete="off"
                placeholder="Plaid client_id"
                value={clientId}
                onChange={(e) => setClientId(e.target.value)}
                className="w-full rounded-lg border border-line bg-paper px-3 py-2 text-sm text-ink outline-none focus:border-mint"
              />
            </label>
            <label className="block space-y-1 text-xs">
              <span className="font-medium text-muted">Production secret</span>
              <input
                required
                type="password"
                autoComplete="new-password"
                placeholder="Plaid production secret"
                value={secret}
                onChange={(e) => setSecret(e.target.value)}
                className="w-full rounded-lg border border-line bg-paper px-3 py-2 text-sm text-ink outline-none focus:border-mint"
              />
            </label>
          </div>
          <label className="block space-y-1 text-xs">
            <span className="font-medium text-muted">
              OAuth redirect URI (optional)
            </span>
            <input
              autoComplete="off"
              placeholder="https://tools.ethanbonsall.com/finances"
              value={redirect}
              onChange={(e) => setRedirect(e.target.value)}
              className="w-full rounded-lg border border-line bg-paper px-3 py-2 text-sm text-ink outline-none focus:border-mint"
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
  const [confirmRemove, setConfirmRemove] = useState(false);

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
    try {
      await deleteGemini.mutateAsync();
      setConfirmRemove(false);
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
              Update key
            </button>
            {gemini.source === "user" && (
              <DeleteConfirm
                label="Remove Gemini API key"
                armed={confirmRemove}
                setArmed={setConfirmRemove}
                disabled={deleteGemini.isPending}
                onConfirm={() => void onRemove()}
              />
            )}
          </div>
        )}
      </div>

      {gemini?.source === "user" && !showForm && (
        <p className="text-xs text-muted">
          Saved · {gemini.mode === "profile" ? "Full tailoring" : "Job posting"}{" "}
          · Key {gemini.hint}
          {gemini.model ? ` · Model ${gemini.model}` : ""}. Used for résumé
          tailoring, job analysis, and résumé import when you opt in. Stored
          encrypted on the server.
        </p>
      )}

      {showForm && (
        <form onSubmit={(e) => void onSubmit(e)} className="space-y-3 pt-1">
          {status && !status.encryptionReady && (
            <p role="alert" className="text-xs text-amber-300">
              Saving credentials is unavailable. Contact the site administrator.
            </p>
          )}
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block space-y-1 text-xs">
              <span className="font-medium text-muted">Gemini API key</span>
              <input
                required
                type="password"
                autoComplete="new-password"
                placeholder="Paste your API key"
                value={apiKey}
                onChange={(e) => setApiKey(e.target.value)}
                className="w-full rounded-lg border border-line bg-paper px-3 py-2 text-sm text-ink outline-none focus:border-mint"
              />
            </label>
            <label className="block space-y-1 text-xs">
              <span className="font-medium text-muted">
                Résumé tailoring mode
              </span>
              <select
                value={mode}
                onChange={(e) =>
                  setMode(e.target.value === "profile" ? "profile" : "posting")
                }
                className="w-full rounded-lg border border-line bg-paper px-3 py-2 text-sm text-ink outline-none focus:border-mint"
              >
                <option value="posting">Job posting only</option>
                <option value="profile">Full tailoring and PDF import</option>
              </select>
            </label>
          </div>
          <label className="block space-y-1 text-xs">
            <span className="font-medium text-muted">Model (optional)</span>
            <input
              autoComplete="off"
              placeholder="Default Gemini model"
              value={model}
              onChange={(e) => setModel(e.target.value)}
              className="w-full rounded-lg border border-line bg-paper px-3 py-2 text-sm text-ink outline-none focus:border-mint"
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

function Integration({
  id,
  title,
  description,
  children,
}: {
  id: string;
  title: string;
  description: string;
  children: ReactNode;
}) {
  return (
    <details id={id} className="group scroll-mt-6 border-t border-line">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-4 py-4 [&::-webkit-details-marker]:hidden">
        <span>
          <span className="block text-sm font-medium">{title}</span>
          <span className="mt-1 block text-sm text-muted">{description}</span>
        </span>
        <ChevronDown
          aria-hidden
          size={16}
          className="shrink-0 text-muted motion-safe:transition-transform group-open:rotate-180"
        />
      </summary>
      <div className="hb-instructions space-y-4 pb-5 text-sm leading-relaxed">
        {children}
      </div>
    </details>
  );
}

function ExtensionGuide() {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 2000);
    return () => clearTimeout(timer);
  }, [copied]);
  return (
    <>
      <a className="hb-primary" href="/jobs/homebase-review.zip" download>
        Download extension (.zip)
      </a>
      <ol className="list-decimal space-y-2 pl-5">
        <li>Unzip the download and keep the folder on your computer.</li>
        <li>
          In desktop Chrome, open{" "}
          <code className="select-all">chrome://extensions</code>.{" "}
          <button
            type="button"
            className="text-mint hover:underline"
            aria-live="polite"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText("chrome://extensions");
                setCopied(true);
              } catch {
                toast.error("Select the address and copy it manually.");
              }
            }}
          >
            {copied ? "Copied" : "Copy address"}
          </button>
        </li>
        <li>
          Turn on <strong>Developer mode</strong> and select{" "}
          <strong>Load unpacked</strong>.
        </li>
        <li>
          Select the extracted folder that contains <code>manifest.json</code>.
        </li>
        <li>
          Check that <strong>Homebase Application Review</strong> is enabled.
          Reload Homebase and open Career.
        </li>
      </ol>
      <p className="text-muted">
        To update, replace the files in that folder and select Reload on the
        extension in Chrome.
      </p>
      <p>
        Review each application before submitting it. Employers may retain
        uploaded files immediately.
      </p>
    </>
  );
}

export function IntegrationsSettings({ owner }: { owner: string }) {
  const { status, query } = useIntegrations(owner);
  useEffect(() => {
    function reveal() {
      const id = window.location.hash.slice(1);
      if (
        !["integrations", "extension", "gemini", "plaid", "gmail"].includes(id)
      )
        return;
      const section = document.getElementById(id);
      if (section instanceof HTMLDetailsElement) section.open = true;
      section?.scrollIntoView({
        block: "start",
        behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches
          ? "instant"
          : "smooth",
      });
    }
    reveal();
    window.addEventListener("hashchange", reveal);
    return () => window.removeEventListener("hashchange", reveal);
  }, []);

  return (
    <section id="integrations" className="panel mt-5 scroll-mt-6 px-5 pt-5">
      <h2 className="pb-4 font-semibold">Integrations</h2>
      <Integration
        id="extension"
        title="Chrome extension"
        description="Fill out job applications with information from your Experience Bank."
      >
        <ExtensionGuide />
      </Integration>
      {query.isError && (
        <p role="alert" className="py-2 text-sm">
          Couldn’t load credentials.{" "}
          <button
            type="button"
            className="text-mint"
            onClick={() => void query.refetch()}
          >
            Retry
          </button>
        </p>
      )}
      <Integration
        id="gemini"
        title="Google Gemini"
        description="Tailor résumés and draft cover letters and application answers."
      >
        <ol className="list-decimal space-y-2 pl-5">
          <li>
            Sign in to{" "}
            <a
              className="text-mint hover:underline"
              href="https://aistudio.google.com/apikey"
              target="_blank"
              rel="noopener noreferrer"
            >
              Google AI Studio
            </a>{" "}
            and select <strong>Create API key</strong>.
          </li>
          <li>
            Choose or create a Google Cloud project. Check its billing settings
            and usage limits, then copy the key.
          </li>
          {status && !status.isOwner && (
            <li>
              Paste the key below and choose a résumé tailoring mode. Leave
              Model blank to use the default. Select{" "}
              <strong>Save Gemini API key</strong>.
            </li>
          )}
        </ol>
        <p className="text-muted">
          Drafting answers and cover letters can send details from your
          Experience Bank to Gemini. Google may charge for usage depending on
          your project.
        </p>
        {status?.isOwner ? (
          <p>
            {status.gemini.configured
              ? "Gemini is configured"
              : "Gemini is managed"}{" "}
            on the server for this account.
          </p>
        ) : (
          status && <GeminiKeyCard owner={owner} />
        )}
      </Integration>
      <Integration
        id="plaid"
        title="Plaid"
        description="Sync balances and transactions from linked accounts."
      >
        <ol className="list-decimal space-y-2 pl-5">
          <li>
            Sign in to the{" "}
            <a
              className="text-mint hover:underline"
              href="https://dashboard.plaid.com/"
              target="_blank"
              rel="noopener noreferrer"
            >
              Plaid Dashboard
            </a>
            . Real bank accounts require Production access for Transactions.
          </li>
          <li>
            Open Keys and copy your Client ID and Production secret. Sandbox
            credentials only work with test accounts.
          </li>
          {status && !status.isOwner && (
            <li>
              Enter both values below and select{" "}
              <strong>Save Plaid credentials</strong>. If your bank requires a
              redirect, use the same address you registered with Plaid.
            </li>
          )}
          <li>
            In{" "}
            <Link href="/finances" className="text-mint hover:underline">
              Finances
            </Link>
            , open Accounts and select <strong>Connect bank</strong>.
          </li>
        </ol>
        {status?.isOwner ? (
          <p>Plaid credentials are managed on the server for this account.</p>
        ) : (
          status && <PlaidKeyCard owner={owner} />
        )}
      </Integration>
      <Integration
        id="gmail"
        title="Gmail"
        description="Track application updates and prepare follow-up drafts."
      >
        <p>
          Open Career to create a private Google Apps Script project, copy the
          required files and pair your account. Review the Gmail permissions
          before you approve access.
        </p>
        <Link className="text-mint hover:underline" href="/career#gmail">
          Open Gmail setup
        </Link>
      </Integration>
    </section>
  );
}

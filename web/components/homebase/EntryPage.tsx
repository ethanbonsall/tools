import Head from "next/head";
import { useState, type FormEvent } from "react";
import { Plus, Trash2 } from "lucide-react";
import { useRequireAuth } from "@/lib/auth";
import { useToday } from "@/lib/useToday";
import { section } from "@/lib/workspace";
import { stages, useEntries, type Entry, type EntryType } from "@/lib/entries";
import { ConfirmModal } from "./ConfirmModal";
import { Modal } from "./Modal";
import { Skeleton } from "@/components/tools/Skeleton";

const noun = {
  calendar: "event",
  career: "application",
};
const intro = {
  calendar: "Schedule an event to start your agenda.",
  career: "Track an opportunity from your first lead to an offer.",
};

export function EntryPage({
  type,
}: {
  type: Exclude<EntryType, "games" | "ideas">;
}) {
  const { loading } = useRequireAuth();
  const { query, save, items } = useEntries(type);
  const [draft, setDraft] = useState<Entry | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const { label, icon: Icon } = section(type);
  const today = useToday();
  function create() {
    setDraft({
      id: -Date.now(),
      title: "",
      details: "",
      ...(type === "calendar" && { day: today, starts_at: "09:00" }),
      ...(type === "career" && { stage: "Saved" as const }),
    });
  }
  function submit(e: FormEvent) {
    e.preventDefault();
    if (!draft?.title.trim()) return;
    save.mutate(
      { item: { ...draft, title: draft.title.trim() } },
      { onSuccess: () => setDraft(null) },
    );
  }
  return (
    <main className="hb-page hb-records">
      <Head>
        <title>{label} · Homebase</title>
      </Head>
      <header className="hb-title">
        <h1>{label}</h1>
        <button className="hb-primary" onClick={create}>
          <Plus />
          Add {noun[type]}
        </button>
      </header>
      {loading || query.isPending ? (
        <div className="space-y-3" aria-busy="true" aria-label={`Loading ${label}`}>
          {[0, 1, 2].map((i) => (
            <div key={i} className="panel space-y-2 p-5">
              <Skeleton className="h-5 w-48 max-w-full" />
              <Skeleton className="h-3.5 w-3/4" />
            </div>
          ))}
        </div>
      ) : query.isLoadingError ? (
        <button className="hb-secondary" onClick={() => query.refetch()}>
          Retry loading {label}
        </button>
      ) : !items.length ? (
        <div className="panel hb-empty">
          <Icon />
          <h2>No {noun[type]}s yet</h2>
          <p>{intro[type]}</p>
        </div>
      ) : (
        items.map((item) => (
          <button
            key={item.id}
            className="panel hb-record"
            onClick={() => setDraft(item)}
          >
            <span>
              <strong>{item.title}</strong>
              {item.details && <small>{item.details}</small>}
            </span>
            {type === "calendar" && (
              <time>
                {item.day === today ? "Today" : item.day} ·{" "}
                {item.starts_at?.slice(0, 5)}
              </time>
            )}
            {type === "career" && <span>{item.stage}</span>}
          </button>
        ))
      )}
      {draft && (
        <Modal
          title={(draft.id > 0 ? "Edit " : "New ") + noun[type]}
          close={() => setDraft(null)}
        >
          <form className="hb-form" onSubmit={submit}>
            <label>
              {type === "career" ? "Company and role" : "Title"}
              <input
                data-focus
                required
                maxLength={180}
                value={draft.title}
                onChange={(e) => setDraft({ ...draft, title: e.target.value })}
              />
            </label>
            {type === "calendar" && (
              <>
                <label>
                  Day
                  <input
                    required
                    type="date"
                    value={draft.day ?? ""}
                    onChange={(e) =>
                      setDraft({ ...draft, day: e.target.value })
                    }
                  />
                </label>
                <label>
                  Start time
                  <input
                    type="time"
                    required
                    value={draft.starts_at?.slice(0, 5)}
                    onChange={(e) =>
                      setDraft({ ...draft, starts_at: e.target.value })
                    }
                  />
                </label>
              </>
            )}
            {type === "career" && (
              <label>
                Stage
                <select
                  value={draft.stage ?? ""}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      stage: e.target.value as Entry["stage"],
                    })
                  }
                >
                  {stages.map((s) => (
                    <option key={s}>{s}</option>
                  ))}
                </select>
              </label>
            )}
            <label>
              Notes
              <textarea
                rows={3}
                maxLength={30000}
                value={draft.details}
                onChange={(e) =>
                  setDraft({ ...draft, details: e.target.value })
                }
              />
            </label>
            <button
              className="hb-primary"
              disabled={save.isPending || !draft.title.trim()}
            >
              Save {noun[type]}
            </button>
            {draft.id > 0 && (
              <button
                type="button"
                className="hb-secondary"
                disabled={save.isPending}
                onClick={() => setConfirmDelete(true)}
              >
                <Trash2 />
                Delete
              </button>
            )}
          </form>
        </Modal>
      )}
      {confirmDelete && draft && (
        <ConfirmModal
          title={`Delete ${noun[type]}?`}
          message={`This permanently removes this ${noun[type]}.`}
          confirmLabel="Delete"
          danger
          busy={save.isPending}
          onCancel={() => setConfirmDelete(false)}
          onConfirm={() => {
            save.mutate(
              { item: draft, remove: true },
              {
                onSuccess: () => {
                  setConfirmDelete(false);
                  setDraft(null);
                },
              },
            );
          }}
        />
      )}
    </main>
  );
}

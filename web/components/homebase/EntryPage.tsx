import Head from "next/head";
import { useEffect, useState, type FormEvent } from "react";
import { Check, ExternalLink, Plus, Trash2 } from "lucide-react";
import { useGameCheck } from "@/lib/useGameCheck";
import { useRequireAuth } from "@/lib/auth";
import { dateKey, section } from "@/lib/workspace";
import {
  games,
  stages,
  useEntries,
  type Entry,
  type EntryType,
} from "@/lib/entries";
import { Modal } from "./Modal";
import { Skeleton } from "@/components/tools/Skeleton";

const noun = {
  calendar: "event",
  ideas: "idea",
  career: "application",
  goals: "goal",
  games: "game",
};
const intro = {
  calendar: "Schedule an event to start your agenda.",
  ideas: "Capture a rough thought or outline your next project.",
  career: "Track an opportunity from your first lead to an offer.",
  goals: "Set a measurable target and update it as you go.",
  games: "Open a puzzle and check it off when you finish.",
};

function GameButton({
  title,
  day,
  played,
}: {
  title: string;
  day: string;
  played: boolean;
}) {
  const toggle = useGameCheck(title, day);
  return (
    <button
      aria-label={"Played " + title}
      aria-pressed={played}
      className="hb-box"
      onClick={toggle}
    >
      {played && <Check />}
    </button>
  );
}

export function EntryPage({ type }: { type: EntryType }) {
  const { loading } = useRequireAuth();
  const { query, save, items } = useEntries(type);
  const [draft, setDraft] = useState<Entry | null>(null);
  const { label, icon: Icon } = section(type);
  const [today, setToday] = useState(dateKey);
  useEffect(() => {
    const next = new Date();
    next.setHours(24, 0, 0, 0);
    const refresh = () => setToday(dateKey());
    const timer = window.setTimeout(refresh, next.getTime() - Date.now() + 50);
    window.addEventListener("focus", refresh);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("focus", refresh);
    };
  }, [today]);
  function create() {
    setDraft({
      id: -Date.now(),
      title: "",
      details: "",
      ...(type === "calendar" && { day: today, starts_at: "09:00" }),
      ...(type === "career" && { stage: "Saved" as const }),
      ...(type === "goals" && {
        current: 0,
        target: 1,
        year: new Date().getFullYear(),
      }),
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
        {type !== "games" && (
          <button className="hb-primary" onClick={create}>
            <Plus />
            Add {noun[type]}
          </button>
        )}
      </header>
      {loading || query.isPending ? (
        <Skeleton className="h-48" />
      ) : query.isLoadingError ? (
        <button className="hb-secondary" onClick={() => query.refetch()}>
          Retry loading {label}
        </button>
      ) : type === "games" ? (
        <>
          <p className="hb-hint">
            {intro.games} Your checklist resets at midnight.
          </p>
          {games.map(([title, url]) => {
            const found = items.find((i) => i.title === title);
            return (
              <div className="panel hb-record" key={title}>
                <GameButton title={title} day={today} played={!!found} />
                <a href={url} target="_blank" rel="noreferrer">
                  {title}
                  <ExternalLink />
                </a>
              </div>
            );
          })}
        </>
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
            {type === "goals" && (
              <span>
                {item.current} / {item.target} · {item.year}
              </span>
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
            {type === "goals" ? (
              (["current", "target", "year"] as const).map((k) => (
                <label key={k}>
                  {k === "current"
                    ? "Current progress"
                    : k === "target"
                      ? "Target"
                      : "Target year"}
                  <input
                    type="number"
                    required
                    min={k === "current" ? 0 : 1}
                    max={k === "year" ? 9999 : 2147483647}
                    value={draft[k] ?? ""}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        [k]:
                          e.target.value === ""
                            ? undefined
                            : Number(e.target.value),
                      })
                    }
                  />
                </label>
              ))
            ) : (
              <label>
                Notes
                <textarea
                  rows={type === "ideas" ? 10 : 3}
                  maxLength={30000}
                  value={draft.details}
                  onChange={(e) =>
                    setDraft({ ...draft, details: e.target.value })
                  }
                />
              </label>
            )}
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
                onClick={() => {
                  if (confirm("Delete this " + noun[type] + "?"))
                    save.mutate(
                      { item: draft, remove: true },
                      { onSuccess: () => setDraft(null) },
                    );
                }}
              >
                <Trash2 />
                Delete
              </button>
            )}
          </form>
        </Modal>
      )}
    </main>
  );
}

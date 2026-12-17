import { useState, type FormEvent } from "react";
import { Modal } from "./Modal";
import { dateKey, useWorkspace } from "@/lib/workspace";
import { useTasks } from "@/lib/todoCache";
import { useOptionalAuth } from "@/lib/auth";
import { useEntries } from "@/lib/entries";
import { supabase } from "@/lib/supabaseClient";

export function QuickAdd({
  initial,
  close,
}: {
  initial: "task" | "idea";
  close: () => void;
}) {
  const { userId } = useOptionalAuth();
  const { hidden } = useWorkspace();
  const [kind, setKind] = useState(initial);
  const [title, setTitle] = useState("");
  const [notes, setNotes] = useState("");
  const [date, setDate] = useState(dateKey);
  const tasks = useTasks(kind === "task" ? userId : null);
  const ideas = useEntries("ideas", kind === "idea");
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !userId) return;
    if (kind === "task") {
      const row = {
        title: title.trim(),
        user_id: userId,
        task_date: date || null,
        due_date: null,
        completed: false,
        content: notes.trim() || null,
        priority:
          (tasks.query.data?.todos.filter((t) => t.task_date === (date || null))
            .length ?? 0) + 1,
      };
      tasks.save.mutate({
        apply: (rows) => [
          ...rows,
          { ...row, id: -Date.now(), created_at: new Date().toISOString() },
        ],
        commit: () => supabase.from("todos").insert(row).select("id").single(),
      });
    } else {
      ideas.save.mutate({
        item: { id: -Date.now(), title: title.trim(), details: notes },
      });
    }
    close();
  };
  return (
    <Modal title="Quick add" close={close}>
      <form className="hb-form" onSubmit={submit}>
        <div className="hb-choice">
          {!hidden.includes("todo") && (
            <button
              type="button"
              aria-pressed={kind === "task"}
              onClick={() => setKind("task")}
            >
              To-Do
            </button>
          )}
          {!hidden.includes("ideas") && (
            <button
              type="button"
              aria-pressed={kind === "idea"}
              onClick={() => setKind("idea")}
            >
              Idea
            </button>
          )}
        </div>
        <label>
          Title
          <input
            data-focus
            required
            maxLength={180}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder={
              kind === "task" ? "What needs doing?" : "Give your idea a name"
            }
          />
        </label>
        {kind === "task" && (
          <label>
            Scheduled day
            <input
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
            />
          </label>
        )}
        <label>
          Notes
          <textarea
            value={notes}
            maxLength={30000}
            rows={3}
            onChange={(e) => setNotes(e.target.value)}
          />
        </label>
        <button className="hb-primary" disabled={!title.trim()}>
          {kind === "task" ? "Add to-do" : "Save idea"}
        </button>
      </form>
    </Modal>
  );
}

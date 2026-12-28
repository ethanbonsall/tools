import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Copy, Mail, ArrowUpRight } from "lucide-react";
import { toast } from "sonner";
import { Modal } from "@/components/homebase/Modal";
import { followUpDays } from "@/lib/applicationTiming";
import { composeLink, followUpDraft } from "@/lib/followUp";
import type { CareerApplication } from "@/lib/career";
import { supabase } from "@/lib/supabaseClient";
import s from "@/styles/career.module.css";

export function FollowUps({
  apps,
  fullName,
  now,
  onSelect,
}: {
  apps: CareerApplication[];
  fullName: string;
  now: number;
  onSelect: (app: CareerApplication) => void;
}) {
  const [selected, select] = useState<number | null>(null);
  const app = apps.find((a) => a.id === selected);
  if (!apps.length) return null;
  return (
    <>
      <details className="panel mb-3 p-4">
        <summary className="cursor-pointer text-sm font-medium">
          Follow-up drafts · {apps.length}
        </summary>
        <p className={s.note}>
          Ready after seven days without an update. You review and send each
          message.
        </p>
        {apps.map((a) => (
          <div key={a.id} className={s.followRow}>
            <button
              type="button"
              className="min-w-0 text-left text-sm"
              onClick={() => onSelect(a)}
            >
              <strong>
                {a.company} · {a.role}
              </strong>
              <small className="block text-muted">
                {a.status} · {followUpDays(a, now)} days since last activity
              </small>
            </button>
            <button
              type="button"
              className="hb-secondary"
              onClick={() => select(a.id)}
            >
              <Mail size={15} /> Review draft
            </button>
          </div>
        ))}
      </details>
      {app && (
        <Draft
          key={app.id + ":" + app.status + ":" + app.last_email_at}
          app={app}
          fullName={fullName}
          close={() => select(null)}
        />
      )}
    </>
  );
}

function Draft({
  app,
  fullName,
  close,
}: {
  app: CareerApplication;
  fullName: string;
  close: () => void;
}) {
  const [draft, edit] = useState(() => followUpDraft(app, fullName));
  const [to, setTo] = useState("");
  const client = useQueryClient();
  const key = ["career", app.user_id, "applications"];
  const link = composeLink(to, draft.subject, draft.body);
  const thread = /^[a-f0-9]{1,32}$/i.test(app.gmail_thread_id ?? "")
    ? "https://mail.google.com/mail/u/0/#all/" + app.gmail_thread_id
    : null;
  const record = useMutation({
    mutationFn: async () => {
      const at = new Date().toISOString();
      const { data, error } = await supabase
        .from("career_applications")
        .update({
          stage_history: [
            ...(app.stage_history ?? []),
            { stage: app.status, at, note: "Follow-up sent" },
          ],
          updated_at: at,
        })
        .eq("user_id", app.user_id)
        .eq("id", app.id)
        .eq("status", app.status)
        .eq("updated_at", app.updated_at!)
        .select("*")
        .single();
      if (error || !data) throw Error();
      return data as CareerApplication;
    },
    onSuccess: (saved) => {
      close();
      client.setQueryData<CareerApplication[]>(key, (rows) =>
        rows?.map((a) => (a.id === saved.id ? saved : a)),
      );
    },
    onError: () =>
      toast.error(
        "Couldn’t record the follow-up. Check the latest application before retrying.",
      ),
    onSettled: () => client.invalidateQueries({ queryKey: key }),
  });
  async function copy() {
    try {
      await navigator.clipboard.writeText(draft.body);
      toast("Message copied.");
    } catch {
      toast.error("Select the message and copy it manually.");
    }
  }
  return (
    <Modal title={"Follow up · " + app.company} close={close}>
      <div className={s.drawerBody}>
        {thread && (
          <div className={s.jobActions}>
            <a
              className="hb-secondary"
              target="_blank"
              rel="noreferrer"
              href={thread}
            >
              Original thread <ArrowUpRight size={15} />
            </a>
            <button type="button" className="hb-secondary" onClick={copy}>
              <Copy size={15} />
              Copy reply
            </button>
          </div>
        )}
        <label className={s.field}>
          To
          <input
            type="email"
            autoComplete="off"
            value={to}
            onChange={(e) => setTo(e.target.value)}
            placeholder="Recruiter email (optional)"
          />
        </label>
        {to && !link && (
          <small role="alert">
            Enter a reply-capable address or leave this blank.
          </small>
        )}
        <label className={s.field}>
          Subject
          <input
            value={draft.subject}
            onChange={(e) => edit({ ...draft, subject: e.target.value })}
          />
        </label>
        <label className={s.field}>
          Message
          <textarea
            rows={10}
            value={draft.body}
            onChange={(e) => edit({ ...draft, body: e.target.value })}
          />
        </label>
        <p className={s.note}>
          Gmail opens a new message.{" "}
          {thread
            ? "To reply in the same thread, copy the message and open the original thread. "
            : ""}
          Mark sent only after sending.
        </p>
        <div className={s.jobActions}>
          <button
            type="button"
            className="hb-secondary"
            disabled={!app.updated_at || record.isPending}
            onClick={() => record.mutate()}
          >
            Mark sent
          </button>
          {!thread && (
            <button type="button" className="hb-secondary" onClick={copy}>
              <Copy size={15} /> Copy
            </button>
          )}
          <a
            className="hb-primary"
            href={
              link && draft.subject.trim() && draft.body.trim()
                ? link
                : undefined
            }
            target="_blank"
            rel="noreferrer"
          >
            Open in Gmail <ArrowUpRight size={15} />
          </a>
        </div>
      </div>
    </Modal>
  );
}

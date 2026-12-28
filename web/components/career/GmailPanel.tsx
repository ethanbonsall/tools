import {suggestApplication,statusFromSubject} from "@/lib/mailMatch";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import type { CareerApplication } from "@/lib/career";
import { supabase } from "@/lib/supabaseClient";
import { Skeleton } from "@/components/tools/Skeleton";
import s from "@/styles/career.module.css";

type Message = {
  message_id: string;
  subject: string;
  company: string;
  role: string;
  stage: string | null;
  received_at: string;
};
type Action =
  | { kind: "pair"; code: string }
  | { kind: "disconnect" }
  | {
      kind: "review";
      id: string;
      target: number | null;
      company: string;
      role: string;
      stage: string;
      ignore: boolean;
    };
const stages = ["Applied", "Assessment", "Interview", "Offer", "Rejected", "Position closed", "No response"];

function Review({
  item,
  applications,
  save,
  busy,
}: {
  item: Message;
  applications: CareerApplication[];
  save: (a: Action) => void;
  busy: boolean;
}) {
  const [choice, choose] = useState<string|null>(null);
  const target=choice ?? String(suggestApplication(item,applications)??"");
  const app = applications.find((a) => String(a.id) === target);
  return (
    <form
      className={s.subCard}
      onSubmit={(event) => {
        event.preventDefault();
        if(!app && target!=="new")return;
        const fields = new FormData(event.currentTarget);
        save({
          kind: "review",
          id: item.message_id,
          target: app?.id ?? null,
          company: app?.company ?? String(fields.get("company")).trim(),
          role: app?.role ?? String(fields.get("role")).trim(),
          stage: String(fields.get("stage")),
          ignore: false,
        });
      }}
    >
      <div className={s.sectionTitleRow}>
        <strong>{item.subject || "No subject"}</strong>
        <a
          href={"https://mail.google.com/mail/u/0/#all/" + item.message_id}
          target="_blank"
          rel="noreferrer"
        >
          Open in Gmail ↗
        </a>
      </div>
      <small>{new Date(item.received_at).toLocaleString()}</small>
      <div className={s.formGrid}>
        <label className={s.field}>
          Application
          <select required value={target} onChange={(e) => choose(e.target.value)}>
            <option value="" disabled>Choose an existing application</option>
            {applications.map((a) => (
              <option key={a.id} value={a.id}>
                {a.company} · {a.role} ({a.status})
              </option>
            ))}
            <option value="new">Create new application…</option>
          </select>
        </label>
        <label className={s.field}>
          Status
          <select required name="stage" defaultValue={statusFromSubject(item.subject,item.stage) ?? ""}>
            <option value="">Choose status</option>
            {stages.map((stage) => (
              <option key={stage}>{stage}</option>
            ))}
          </select>
        </label>
        {target==="new" && (
          <>
            <label className={s.field}>
              Company
              <input
                required
                maxLength={180}
                name="company"
                defaultValue={item.company}
              />
            </label>
            <label className={s.field}>
              Role
              <input
                required
                maxLength={180}
                name="role"
                defaultValue={item.role}
              />
            </label>
          </>
        )}
      </div>
      {app && (
        <small>
          Older messages and earlier stages won’t overwrite a newer status or a
          final decision.
        </small>
      )}
      <div className={s.jobActions}>
        <button
          type="button"
          disabled={busy}
          className="hb-secondary"
          onClick={() =>
            save({
              kind: "review",
              id: item.message_id,
              target: null,
              company: "",
              role: "",
              stage: "",
              ignore: true,
            })
          }
        >
          Ignore
        </button>
        <button className="hb-primary" disabled={busy||!target}>
          {target==="new" ? "Create application" : "Link application"}
        </button>
      </div>
    </form>
  );
}

export function GmailPanel({
  owner,
  applications,
}: {
  owner: string;
  applications: CareerApplication[];
}) {
  const client = useQueryClient();
  const queryKey = ["career", owner, "gmail"];
  const query = useQuery({
    queryKey,
    refetchInterval: 30000,
    queryFn: async () => {
      const [link, queue] = await Promise.all([
        supabase
          .from("career_mail_links")
          .select("last_sync_at,draft_followups")
          .eq("user_id", owner)
          .maybeSingle(),
        supabase
          .from("career_mail_events")
          .select("message_id,subject,company,role,stage,received_at", {
            count: "exact",
          })
          .eq("user_id", owner)
          .eq("state", "review")
          .order("received_at")
          .limit(10),
      ]);
      if (link.error || queue.error) throw Error("Couldn’t load Gmail");
      return {
        link: link.data,
        messages: queue.data as Message[],
        count: queue.count ?? queue.data.length,
      };
    },
  });
  const drafts = useMutation({
    mutationFn: async (enabled: boolean) => {
      const { error } = await supabase.from("career_mail_links")
        .update({draft_followups: enabled}).eq("user_id",owner)
        .select("draft_followups").single();
      if (error) throw error;
    },
    onSuccess: () => client.invalidateQueries({queryKey}),
    onError: () => toast.error("Couldn’t update Gmail drafts."),
  });
  const action = useMutation({
    gcTime: 0,
    mutationFn: async (a: Action) => {
      const result =
        a.kind === "pair"
          ? await supabase
              .from("career_mail_links")
              .insert({ user_id: owner, token_hash: a.code })
          : a.kind === "disconnect"
            ? await supabase
                .from("career_mail_links")
                .delete()
                .eq("user_id", owner)
            : await supabase.rpc("review_career_mail", {
                p_message: a.id,
                p_target: a.target,
                p_company: a.company,
                p_role: a.role,
                p_stage: a.stage,
                p_ignore: a.ignore,
              });
      if (result.error) throw Error("Save failed");
    },
    onSuccess: async (_, a) => {
      await Promise.all([
        client.invalidateQueries({ queryKey }),
        client.invalidateQueries({
          queryKey: ["career", owner, "applications"],
        }),
      ]);
      if (a.kind === "disconnect")
        toast.success(
          "Disconnected. Run stopJobs in Apps Script to remove the timer.",
        );
    },
    onError: () => toast.error("Couldn’t save changes. Refresh and try again."),
  });
  const [copied, setCopied] = useState("");
  const [preview, setPreview] = useState({ name: "", source: "" });
  async function copy(name: string) {
    try {
      const response = await fetch("/jobs/" + name);
      if (!response.ok) throw Error();
      const source = (await response.text()).replace("HOMEBASE_OWNER", owner);
      setPreview({ name, source });
      setCopied("");
      if (!navigator.clipboard) return;
      await navigator.clipboard.writeText(source);
      setCopied(name);
    } catch {
      toast.error("Copy failed. Select the file contents below or retry.");
    }
  }
  if (query.isPending) return <Skeleton className="h-64" />;
  if (!query.data)
    return (
      <button className="hb-secondary" onClick={() => void query.refetch()}>
        Retry loading Gmail
      </button>
    );
  const { link, messages, count } = query.data;
  return (
    <section className={"panel " + s.bankSection}>
      <div className={s.sectionTitleRow}>
        <h3>Gmail · Jobs</h3>
        {link && (
          <button
            className="hb-secondary"
            disabled={action.isPending}
            onClick={() => action.mutate({ kind: "disconnect" })}
          >
            Disconnect
          </button>
        )}
      </div>
      {link ? (
        <>
          <p>
            {link.last_sync_at
              ? "Last checked " + new Date(link.last_sync_at).toLocaleString()
              : "Waiting for the first check. Run syncJobs in Apps Script now or wait up to 15 minutes."}
          </p>
          <small>
            Checks the Jobs label every 15 minutes. Disconnect stops imports and
            keeps existing records. Run stopJobs in Apps Script to remove the
            timer.
          </small>
          <label>
            <input type="checkbox" checked={!!link.draft_followups}
              disabled={drafts.isPending} onChange={e => drafts.mutate(e.target.checked)} />
            {" "}Gmail follow-up drafts
          </label>
          {link.draft_followups && <>
            <small>Add FollowUps.gs to your existing Jobs script, allow Gmail draft access and run setupFollowUps once. It checks hourly after seven quiet days. You review and send each draft.</small>
            <button className="hb-secondary" onClick={() => void copy("FollowUps.gs")}>
              {copied === "FollowUps.gs" ? "Copied" : "Copy FollowUps.gs"}
            </button>
            {preview.name === "FollowUps.gs" && !copied && <textarea readOnly value={preview.source} aria-label="FollowUps.gs" />}
          </>}
        </>
      ) : (
        <>
          <p>
            Automatically track application confirmations and status changes.
            Google grants mailbox-wide read access. The script only checks
            messages labeled Jobs. Homebase receives message and thread IDs,
            dates, subjects and application details. Email bodies stay in
            Google.
          </p>
          <div className={s.subCard}>
            <p>
              1. Create a private{" "}
              <a
                href="https://script.google.com/create"
                target="_blank"
                rel="noreferrer"
              >
                <u>Apps Script project ↗</u>
              </a>{" "}
              in your Gmail account. In Project Settings, show the
              appsscript.json manifest in the editor.
            </p>
            <p>
              2. Replace each file in the editor with its matching copy below
              and save. Keep the project private.
            </p>
            <div className={s.jobActions}>
              {["Code.gs", "appsscript.json"].map((file) => (
                <button
                  className="hb-secondary"
                  key={file}
                  onClick={() => void copy(file)}
                >
                  {copied === file ? "Copied" : "Copy"} {file}
                </button>
              ))}
            </div>
            {preview.source && (
              <details key={preview.name}>
                <summary>View {preview.name} or copy manually</summary>
                <label className={s.field}>
                  {preview.name}
                  <textarea
                    readOnly
                    rows={8}
                    value={preview.source}
                    onFocus={(event) => event.currentTarget.select()}
                  />
                </label>
              </details>
            )}
            <p>
              3. Run <b>setupJobs</b>, approve Google access and paste the
              private pairing code from the execution log here.
            </p>
            <form
              className={s.jobActions}
              onSubmit={(e) => {
                e.preventDefault();
                const form = e.currentTarget;
                action.mutate({
                  kind: "pair",
                  code: String(new FormData(form).get("code")).trim(),
                });
                form.reset();
              }}
            >
              <label className={s.field}>
                Pairing code
                <input
                  type="password"
                  name="code"
                  autoComplete="off"
                  required
                  pattern="[a-f0-9]{64}"
                  maxLength={64}
                />
              </label>
              <button className="hb-primary" disabled={action.isPending}>
                Connect Gmail
              </button>
            </form>
          </div>
        </>
      )}
      <div className={s.sectionTitleRow}>
        <h3>Needs review · {count}</h3>
        <button
          className="hb-secondary"
          disabled={query.isFetching}
          onClick={() =>
            void client.invalidateQueries({ queryKey: ["career", owner] })
          }
        >
          Refresh
        </button>
      </div>
      {messages.length === 0 ? (
        <p>No messages waiting for review.</p>
      ) : (
        messages.map((item) => (
          <Review
            key={item.message_id}
            item={item}
            applications={applications}
            save={action.mutate}
            busy={action.isPending}
          />
        ))
      )}
    </section>
  );
}

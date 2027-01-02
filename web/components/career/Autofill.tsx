import { extraFields } from "@/lib/reviewFields";
import { useImperativeHandle, useState, type Ref } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import type { CareerProfile, QaItem, ResumeSnapshot } from "@/lib/career";
import { careerRequest } from "@/lib/useCareer";
import { contactDraft, fillAnswers } from "@/lib/screening";
import { mergeQuestions } from "@/lib/employerQuestions";
import { employerGuard } from "@/lib/dailyDiscovery";
import {
  filterAnswerableQuestions,
  currentDrafts,
  type DraftAnswer,
} from "@/lib/answerQuestions";
import { supabase } from "@/lib/supabaseClient";

import { target } from "@/extension/review.mjs";
import s from "@/styles/career.module.css";

export type BatchFill = { start: () => void };
type Props = {
  batchRef?: Ref<BatchFill>;
  profile: CareerProfile;
  url: string;
  company: string;
  role: string;
  description?: string;
  blocks: string[];
  snapshot: ResumeSnapshot;
  answers?: QaItem[];
  questions?: QaItem[];
  loadPdf?: () => Promise<string>;
};

function send(payload: object) {
  const id = crypto.randomUUID();
  return new Promise<void>((resolve, reject) => {
    function cleanup() {
      clearTimeout(timer);
      window.removeEventListener("message", receive);
    }
    function receive(e: MessageEvent) {
      if (
        e.source !== window ||
        e.origin !== location.origin ||
        e.data?.type !== "homebase-result" ||
        e.data.id !== id
      )
        return;
      cleanup();
      if (e.data.result?.attached === false)
        reject(
          Error(
            "Check the résumé field. The employer did not confirm the attachment.",
          ),
        );
      else if (e.data.result?.transcriptAttached === false)
        reject(
          Error(
            "Check the transcript field. The employer did not confirm the attachment.",
          ),
        );
      else if (typeof e.data.result?.count === "number") resolve();
      else
        reject(
          Error(
            e.data.result?.error || "Check the employer tab before retrying.",
          ),
        );
    }
    const timer = setTimeout(() => {
      cleanup();
      reject(
        Error("Autofill timed out. Check the employer tab before retrying."),
      );
    }, 65000);
    window.addEventListener("message", receive);
    window.postMessage({ type: "homebase-fill", id, payload }, location.origin);
  });
}

export function Autofill(props: Props) {
  return (
    <Review
      key={JSON.stringify([
        props.profile.user_id,
        props.company,
        props.role,
        props.url,
      ])}
      {...props}
    />
  );
}

function Review({
  batchRef,
  profile,
  url,
  company,
  role,
  description,
  blocks,
  snapshot,
  answers = [],
  questions,
  loadPdf,
}: Props) {
  const client = useQueryClient();
  const [opened, setOpened] = useState(false);
  const [setup, showSetup] = useState(false);
  const [draftQa, setDraftQa] = useState<DraftAnswer[]>([]);

  const destination = target(url);

  const saveQa = useMutation({
    mutationFn: async (items: DraftAnswer[]) => {
      if (!profile.user_id) throw Error("Sign in required.");
      const nextDefaults = profile.qa_defaults.slice();
      for (const item of items) {
        const cleanQ = item.question.trim();
        const cleanA = item.answer.trim();
        if (!cleanQ || !cleanA) continue;
        const idx = nextDefaults.findIndex(
          (d) => d.question.trim().toLowerCase() === cleanQ.toLowerCase(),
        );
        if (idx >= 0) {
          nextDefaults[idx] = { ...nextDefaults[idx], answer: cleanA };
        } else {
          nextDefaults.push({
            id: "qa-" + crypto.randomUUID(),
            question: cleanQ,
            answer: cleanA,
          });
        }
      }
      const { error } = await supabase
        .from("career_profiles")
        .update({
          qa_defaults: nextDefaults,
          updated_at: new Date().toISOString(),
        })
        .eq("user_id", profile.user_id);
      if (error) throw error;
      return nextDefaults;
    },
    onSuccess: (nextDefaults) => {
      client.setQueryData<CareerProfile>(
        ["career", profile.user_id, "profile"],
        (prev) => (prev ? { ...prev, qa_defaults: nextDefaults } : prev),
      );
      setDraftQa([]);
      toast.success("Saved Q&A answers to your Experience Bank.");
    },
    onError: () =>
      toast.error(
        "Couldn’t save answers to Experience Bank. Please try again.",
      ),
  });
  const fill = useMutation({
    gcTime: 0,
    retry: false,
    networkMode: "always",
    mutationFn: async (approved?: DraftAnswer[]) => {
      if (!destination || navigator.onLine === false)
        throw Error("Check your connection.");
      const protection = [...blocks, ...profile.targeting.excludedCompanies];
      const blocked = employerGuard(protection);
      if (blocked({ company, role, url: destination }))
        throw Error("Employer protection stopped autofill.");
      let form = questions;
      if (!form) {
        const res = await careerRequest("questions", { url });
        if (!res.ok)
          throw Error("Couldn’t verify the employer form. Open the posting from Jobs to continue.");
        form = (await res.json()) as QaItem[];
      }
      if (
        blocked({
          company,
          role,
          url: destination,
          description: form.map((q) => q.question).join(" "),
        })
      )
        throw Error("Employer protection stopped autofill.");
      const defaults = fillAnswers(answers, profile.qa_defaults);
      const contacts = contactDraft(profile, url);
      const links = ["LinkedIn URL", "GitHub URL", "Portfolio URL"].map(
        (question) => ({ question, id: "link-" + question, answer: "" }),
      );
      const suggested = mergeQuestions(
        defaults,
        [...links, ...form],
        profile.links,
        [
          ...profile.skills.flatMap((s) => s.items),
          ...profile.experiences.flatMap((e) => e.tools),
          ...profile.projects.flatMap((p) => p.tools),
        ],
        {
          location: profile.location,
          gpa: profile.education[0]?.gpa,
          gradDate: profile.education[0]?.gradDate,
        },
      );
      const baseFields = [
        ...contacts,
        { question: "Current location", answer: profile.location },
        ...extraFields(profile, defaults),
        ...suggested,
        ...answers,
      ].filter((q) => q.answer?.trim());
      const answeredNorm = new Set(
        baseFields.map((q) => q.question.trim().toLowerCase()),
      );
      const unanswered = filterAnswerableQuestions(
        form.filter((q) => !answeredNorm.has(q.question.trim().toLowerCase())),
      );
      const aiDrafts: DraftAnswer[] =
        !approved && snapshot.screeningDrafts
          ? currentDrafts(snapshot.screeningDrafts, unanswered)
          : [];
      const missing = unanswered.filter(
        (q) => !aiDrafts.some((a) => a.id === q.id),
      );
      if (!approved && missing.length > 0) {
        const aiResp = await careerRequest("answer-questions", {
          company,
          role,
          description: snapshot.summary || "",
          profile,
          questions: missing,
        }).catch(() => null);
        if (aiResp?.ok) {
          const aiBody = (await aiResp.json().catch(() => ({}))) as {
            answers?: DraftAnswer[];
          };
          if (Array.isArray(aiBody.answers)) aiDrafts.push(...aiBody.answers);
        }
      }
      if (aiDrafts.length) {
        setDraftQa(aiDrafts);
        return;
      }
      const fields = [...baseFields, ...(approved ?? [])]
        .filter((q) => q.answer?.trim())
        .map((q) => [q.question, q.answer.trim()]);
      let pdf;
      if (loadPdf) pdf = await loadPdf();
      else {
        const res = await careerRequest("pdf", { snapshot, profile });
        if (!res.ok) throw Error("Couldn’t create the one-page résumé.");
        const bytes = new Uint8Array(await res.arrayBuffer());
        pdf = btoa(Array.from(bytes, (b) => String.fromCharCode(b)).join(""));
      }
      if (!pdf.startsWith("JVBER"))
        throw Error("Check the tailored PDF before continuing.");
      const name =
        [profile.full_name, company, "Resume"]
          .join("_")
          .replace(/[^a-z0-9-]+/gi, "_") + ".pdf";
      await send({
        url: destination,
        company,
        role,
        description,
        blocks: protection,
        fields,
        pdf,
        name,
        owner: profile.user_id,
      });
      setOpened(true);
      setDraftQa([]);
    },
    onError: (e) => toast.error(e.message),
  });
  useImperativeHandle(batchRef, () => ({
    start() {
      if (
        !destination ||
        snapshot.targetCompany !== company ||
        snapshot.targetRole !== role ||
        opened ||
        fill.isPending ||
        draftQa.length ||
        saveQa.isPending
      )
        return;
      if (document.documentElement.dataset.homebaseReview !== "2")
        showSetup(true);
      else fill.mutate(undefined);
    },
  }));
  if (
    !destination ||
    snapshot.targetCompany !== company ||
    snapshot.targetRole !== role
  )
    return null;
  return (
    <>
      <button
        type="button"
        className="hb-primary"
        disabled={fill.isPending || saveQa.isPending || !!draftQa.length}
        data-homebase-fill={destination}
        title="Shares your answers and résumé with this employer. Review before submitting."
        onClick={() => {
          if (document.documentElement.dataset.homebaseReview !== "2") {
            showSetup(true);
            return;
          }
          fill.mutate(undefined);
        }}
      >
        {fill.isPending
          ? "Preparing…"
          : opened
            ? "Open again"
            : "Open & autofill"}
      </button>
      {draftQa.length > 0 && (
        <div className="mt-2 space-y-2 rounded-xl border border-line bg-paper/60 p-3 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <strong>Review Gemini-drafted answers ({draftQa.length})</strong>
            <div className="flex items-center gap-2">
              <button
                type="button"
                className="hb-secondary"
                disabled={saveQa.isPending || fill.isPending}
                onClick={() => setDraftQa([])}
              >
                Cancel
              </button>
              <button
                type="button"
                className="hb-primary"
                disabled={saveQa.isPending || fill.isPending}
                onClick={() => saveQa.mutate(draftQa)}
              >
                {saveQa.isPending ? "Saving…" : "Save to Experience Bank"}
              </button>
            </div>
          </div>
          <p>
            Nothing has been sent to the employer. Edit or clear individual
            answers before approving. Saving to the bank makes answers reusable.
          </p>
          {draftQa.map((item, idx) => (
            <label key={item.id} className="block space-y-1">
              <span className="font-medium text-ink">{item.question}</span>
              <textarea
                disabled={fill.isPending || saveQa.isPending}
                rows={item.answer.length > 140 ? 4 : 2}
                value={item.answer}
                onChange={(e) => {
                  const next = draftQa.slice();
                  next[idx] = { ...item, answer: e.target.value };
                  setDraftQa(next);
                }}
                className="w-full rounded-lg border border-line bg-surface px-2.5 py-1.5 text-xs text-ink outline-none focus:border-mint"
              />
            </label>
          ))}
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className="hb-primary"
              data-homebase-fill={destination}
              disabled={saveQa.isPending || fill.isPending}
              onClick={() => fill.mutate(draftQa)}
            >
              Approve &amp; autofill
            </button>
            <button
              type="button"
              className="hb-secondary"
              data-homebase-fill={destination}
              disabled={saveQa.isPending || fill.isPending}
              onClick={() => fill.mutate([])}
            >
              Skip drafts &amp; autofill
            </button>
          </div>
        </div>
      )}
      {setup && (
        <small className={s.note}>
          Install or update Homebase Review 1.10.6. In desktop Chrome,{" "}
          <a download href="/jobs/homebase-review.zip">
            download the extension
          </a>{" "}
          and unzip it. Open chrome://extensions, enable Developer mode, choose
          Load unpacked and select the extracted folder. Reload Homebase in
          Chrome. Employers may save uploaded files before submission.
        </small>
      )}
    </>
  );
}

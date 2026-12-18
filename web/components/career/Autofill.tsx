import { extraFields } from "@/lib/reviewFields";
import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { toast } from "sonner";
import type { CareerProfile, QaItem, ResumeSnapshot } from "@/lib/career";
import { careerRequest } from "@/lib/useCareer";
import { contactDraft, fillAnswers } from "@/lib/screening";
import { mergeQuestions } from "@/lib/employerQuestions";
import { employerGuard } from "@/lib/dailyDiscovery";
import { useTranscriptStatus } from "./TranscriptCard";
import { target } from "@/extension/review.mjs";
import s from "@/styles/career.module.css";

type Props = {
  profile: CareerProfile;
  url: string;
  company: string;
  role: string;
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

export function Autofill({
  profile,
  url,
  company,
  role,
  blocks,
  snapshot,
  answers = [],
  questions,
  loadPdf,
}: Props) {
  const [setup, showSetup] = useState(false);
  const [attachTranscript, setAttachTranscript] = useState(false);
  const transcriptQuery = useTranscriptStatus(profile.user_id);
  const hasTranscript = Boolean(transcriptQuery.data?.exists);
  const destination = target(url);
  const fill = useMutation({
    gcTime: 0,
    retry: false,
    networkMode: "always",
    mutationFn: async () => {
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
          throw Error("Couldn’t verify the employer form. Try View posting.");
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
      );
      const fields = [
        ...contacts,
        { question: "Current location", answer: profile.location },
        ...extraFields(profile, defaults),
        ...suggested,
        ...answers,
      ]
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
      let transcript: { pdf: string; name: string } | undefined;
      if (attachTranscript && hasTranscript) {
        const tResp = await careerRequest("transcript", { action: "download" });
        const tBody = (await tResp.json().catch(() => ({}))) as {
          filename?: string;
          pdfBase64?: string;
          error?: string;
        };
        if (!tResp.ok || !tBody.pdfBase64 || !tBody.filename) {
          throw Error(tBody.error || "Couldn’t load your saved transcript.");
        }
        if (!tBody.pdfBase64.startsWith("JVBER")) {
          throw Error("Check your saved transcript PDF before continuing.");
        }
        transcript = { pdf: tBody.pdfBase64, name: tBody.filename };
      }
      await send({
        url: destination,
        company,
        blocks: protection,
        fields,
        pdf,
        name,
        ...(transcript ? { transcript } : {}),
      });
    },
    onError: (e) => toast.error(e.message),
  });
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
        disabled={fill.isPending}
        data-homebase-fill={destination}
        title="Shares your answers and résumé with this employer. Review before submitting."
        onClick={() => {
          if (document.documentElement.dataset.homebaseReview !== "1") {
            showSetup(true);
            return;
          }
          fill.mutate();
        }}
      >
        {fill.isPending ? "Filling…" : "Open & autofill"}
      </button>
      {hasTranscript && (
        <label className="flex items-center gap-2 text-xs text-muted">
          <input
            type="checkbox"
            checked={attachTranscript}
            disabled={fill.isPending}
            onChange={(e) => setAttachTranscript(e.target.checked)}
          />
          <span>
            Attach saved transcript ({transcriptQuery.data?.filename}) if
            requested
          </span>
        </label>
      )}
      {setup && (
        <small className={s.note}>
          In desktop Chrome,{" "}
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

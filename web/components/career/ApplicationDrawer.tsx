import { ConfirmModal } from "@/components/homebase/ConfirmModal";
import { Autofill } from "./Autofill";
import { progress, fillAnswers, isScreening, screening, invalidNumber } from "@/lib/screening";
import { ScreeningFields } from "./ScreeningFields";
import { toast } from "sonner";
import { useState } from "react";
import Link from "next/link";
import { Save, Trash2, ArrowUpRight, Download, Sparkles } from "lucide-react";
import {
  CAREER_STATUSES,
  refreshResume,
  transitionStatus,
  type CareerApplication,
  type CareerProfile,
  type CareerStatus,
  type ResumeSnapshot,
} from "@/lib/career";
import { careerRequest } from "@/lib/useCareer";
import { Modal } from "@/components/homebase/Modal";
import s from "@/styles/career.module.css";

export function ApplicationDrawer({
  app,
  blocks,
  allowFill,
  blocked,
  profile,
  saving,
  onClose,
  onSave,
  onDelete,
  onTailor,
  aiMode,
}: {
  app: CareerApplication;
  blocks: string[];
  allowFill: boolean;
  blocked: (job: {company:string;role:string;url:string;description:string})=>boolean;
  profile: CareerProfile;
  saving: boolean;
  onClose: () => void;
  onSave: (next: CareerApplication) => Promise<void>;
  onDelete: (id: number) => Promise<void>;
  aiMode: "off" | "posting" | "profile";
  onTailor: (
    job: { company: string; role: string; description: string },
    profile: CareerProfile,
    version: number,
    aiMode: "off" | "posting" | "profile",
  ) => Promise<{ snapshot: ResumeSnapshot; aiUsed: boolean }>;
}) {
  const [draft, setDraft] = useState<CareerApplication>(() =>
    app.resume_snapshot && ["Saved", "Ready"].includes(app.status)
      ? { ...app, resume_snapshot: refreshResume(app.resume_snapshot, profile) }
      : app
  );
  const [tailoring, setTailoring] = useState(false);
  const [useAI, setUseAI] = useState(false);
  const [showDiff, setShowDiff] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const snapshot = draft.resume_snapshot;
  const answers = draft.qa_answers ?? [];
  const restricted = blocked({company:draft.company, role:draft.role, url:draft.job_url, description:draft.job_description}) ||
    (!!app.company && blocked({company:app.company, role:app.role, url:app.job_url, description:app.job_description}));
  const formProgress = progress(answers);
  const invalid = screening.some(field =>
    invalidNumber(field, answers.find(q => q.id === field.id)?.answer ?? ""));
  const review = !draft.id && !!draft.external_job_id;

  const [exporting, setExporting] = useState(false);
  async function exportPdf() {
    setExporting(true);
    try {
      const response = await careerRequest("pdf", { snapshot, profile });
      if (!response.ok) throw Error();
      const url = URL.createObjectURL(await response.blob());
      const a = document.createElement("a");
      a.href = url;
      a.download = [profile.full_name, draft.company, "Resume"].join("-").replace(/[^a-zA-Z0-9-]+/g, "_") + ".pdf";
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 30000);
    } catch {
      toast.error("Couldn’t create the one-page PDF. Check your contact details and résumé entries.");
    } finally {
      setExporting(false);
    }
  }

  async function runTailor() {
    setTailoring(true);
    try {
      const nextVersion = (snapshot?.version ?? 0) + 1;
      const { snapshot: tailored, aiUsed } = await onTailor(
        {
          company: draft.company,
          role: draft.role,
          description: draft.job_description,
        },
        profile,
        nextVersion,
        useAI ? aiMode : "off",
      );
      if (useAI && !aiUsed)
        toast.error(
          "Gemini could not produce a verified draft. Used your saved experience instead.",
        );
      setDraft((prev) => ({
        ...prev,
        resume_snapshot: tailored,
      }));
    } catch {
      toast.error("Couldn’t tailor this résumé. Please try again.");
    } finally {
      setTailoring(false);
    }
  }

  const cannotSave = restricted || (draft.status === "Ready" && formProgress.required > 0) || invalid || saving || !draft.company.trim() || !draft.role.trim();
  async function save() {
    if(cannotSave) return;
    await onSave(draft);
    onClose();
  }
  function remove() {
    if (!saving && draft.id > 0) setConfirmDelete(true);
  }
  async function confirmRemove() {
    if (!saving && draft.id > 0) {
      await onDelete(draft.id);
      setConfirmDelete(false);
      onClose();
    }
  }

  return (
    <Modal
      title={
        review ? "Review application" : draft.id > 0 ? `${draft.role} · ${draft.company}` : "New application"
      }
      drawer
      close={onClose}
      actions={
        <>
        <button type="button" className="hb-icon" title="Save application" aria-label="Save application" disabled={cannotSave} onClick={save}><Save size={17}/></button>
        {draft.id > 0 && <button type="button" className="hb-icon" style={{color:"var(--danger, #e35b62)"}} aria-label="Delete application" title="Delete application" disabled={saving} onClick={remove}><Trash2 size={17}/></button>}
        {draft.job_url && !restricted ? (
          <a
            href={draft.job_url}
            data-homebase-listing={JSON.stringify({
              owner: profile.user_id, company: draft.company, role: draft.role,
              description: draft.job_description,
            })}
            target="_blank"
            rel="noopener noreferrer"
            className="hb-icon"
            aria-label="Open job posting"
          >
            <ArrowUpRight size={16} />
          </a>
        ) : null}</>
      }
    >
      <div className={s.drawerBody}>
        {restricted && draft.company && <strong role="alert">Employer protection is on. Application preparation and posting links are disabled for this record.</strong>}
        {allowFill && !restricted && !invalid && snapshot && ["Saved","Ready"].includes(draft.status)
          && draft.job_url===app.job_url && draft.company===app.company && draft.role===app.role &&
          <Autofill profile={profile} url={draft.job_url} company={draft.company} role={draft.role}
            description={draft.job_description} snapshot={snapshot} answers={answers} blocks={blocks}/>}
        {review && <small className={s.note}>Review the résumé and answers below. Marking this draft ready only updates your private pipeline. Submit through the employer’s site.</small>}
        <div className={s.formGrid}>
          <label className={s.field}>
            Company
            <input
              required
              value={draft.company}
              onChange={(e) => setDraft({ ...draft, company: e.target.value })}
            />
          </label>
          <label className={s.field}>
            Role
            <input
              required
              value={draft.role}
              onChange={(e) => setDraft({ ...draft, role: e.target.value })}
            />
          </label>
          <label className={s.field}>
            Stage
            <select
              value={draft.status}
              onChange={(e) =>
                setDraft(
                  transitionStatus(draft, e.target.value as CareerStatus),
                )
              }
            >
              {CAREER_STATUSES.map((st) => (
                <option key={st} value={st}>
                  {st}
                </option>
              ))}
            </select>
          </label>
          <label className={s.field}>
            Source
            <input list="career-sources" value={draft.source} maxLength={60}
              onChange={e => setDraft({ ...draft, source: e.target.value })} />
            <datalist id="career-sources">
              <option value="Manual" />
              <option value="Return offer" />
            </datalist>
          </label>
          <label className={s.field}>
            Location
            <input
              value={draft.location}
              onChange={(e) => setDraft({ ...draft, location: e.target.value })}
            />
          </label>
          <label className={s.field}>
            Min salary ({draft.salary_currency})
            <input
              type="number"
              value={draft.salary_min ?? ""}
              onChange={(e) =>
                setDraft({
                  ...draft,
                  salary_min: e.target.value ? Number(e.target.value) : null,
                })
              }
            />
          </label>
          <label className={s.field}>
            Max salary ({draft.salary_currency})
            <input
              type="number"
              value={draft.salary_max ?? ""}
              onChange={(e) =>
                setDraft({
                  ...draft,
                  salary_max: e.target.value ? Number(e.target.value) : null,
                })
              }
            />
          </label>
          <label className={`${s.field} ${s.fieldFull}`}>
            Job URL
            <input
              value={draft.job_url}
              onChange={(e) => setDraft({ ...draft, job_url: e.target.value })}
            />
          </label>
          <label className={`${s.field} ${s.fieldFull}`}>
            Job Description
            <textarea
              rows={4}
              value={draft.job_description}
              onChange={(e) =>
                setDraft({ ...draft, job_description: e.target.value })
              }
            />
          </label>
        </div>

        <section className={s.drawerSection}>
          <div className={s.sectionTitleRow}>
            <strong>
              Tailored Resume {snapshot ? `(v${snapshot.version})` : ""}
            </strong>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              {snapshot && (
                <>
                  <button
                    type="button"
                    className="hb-secondary"
                    onClick={() => setShowDiff((v) => !v)}
                  >
                    {showDiff ? "Hide diff" : "Diff vs bank"}
                  </button>
                  <button
                    type="button"
                    className="hb-secondary"
                    disabled={restricted || exporting}
                    onClick={exportPdf}
                  >
                    <Download size={15} />
                    {exporting ? "Preparing…" : "Download one-page PDF"}
                  </button>
                </>
              )}
              <button
                type="button"
                className="hb-primary"
                disabled={
                  restricted || tailoring || !draft.role.trim() || !draft.company.trim()
                }
                onClick={runTailor}
              >
                <Sparkles size={15} />
                {tailoring
                  ? "Tailoring…"
                  : snapshot
                    ? "Regenerate"
                    : "Tailor Resume"}
              </button>
            </div>
          </div>

          {aiMode === "off" ? (
            <p className="text-xs text-muted">
              To tailor your résumé with Gemini, add an API key in{" "}
              <Link href="/profile#gemini" className="underline hover:text-ink">
                Settings
              </Link>
              .
            </p>
          ) : (
            <label className="flex items-start gap-2 text-sm">
              <input
                type="checkbox"
                checked={useAI}
                disabled={tailoring}
                onChange={(e) => setUseAI(e.target.checked)}
              />
              <span>
                {aiMode === "posting"
                  ? "Analyze public job description with Gemini"
                  : "Use Gemini for this draft"}
                <small className="block text-muted">
                  {aiMode === "posting"
                    ? "I confirm this posting is public and contains no personal or confidential details. Only the job description goes to Google."
                    : "Sends the job description, summary, roles, tools and bullet points to Google. Review for private details first."}
                </small>
              </span>
            </label>
          )}
          {snapshot && showDiff && (
            <div className={s.diffBox}>
              <div>
                <strong>Mode:</strong> {snapshot.mode} ·{" "}
                <strong>Matched JD keywords:</strong>{" "}
                {snapshot.matchedKeywords.join(", ") || "None"}
              </div>
              {snapshot.omittedExperiences.length > 0 && (
                <div>
                  <strong>Omitted for 1-page fit:</strong>{" "}
                  {snapshot.omittedExperiences.join("; ")}
                </div>
              )}
            </div>
          )}

          {snapshot && (
            <div className={s.resumeSheet}>
              <h4>{profile.full_name || "Your Name"}</h4>
              <label className={s.field}>
                Tailored Summary
                <textarea
                  rows={2}
                  value={snapshot.summary}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      resume_snapshot: { ...snapshot, summary: e.target.value },
                    })
                  }
                />
              </label>
              <p className={s.note}>
                {snapshot.mode === "posting"
                  ? "Gemini ranked job requirements. Homebase selected your original bullets."
                  : snapshot.mode === "gemini"
                    ? "AI draft · Check every tool, result and number before applying."
                    : "Selected from your saved experience."}
              </p>
              <h5>Selected Experience</h5>
              {snapshot.experiences.map((exp, expIdx) => (
                <div key={exp.sourceId} style={{ display: "grid", gap: 6 }}>
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      fontSize: 12.5,
                    }}
                  >
                    <strong>
                      {exp.role} · {exp.company}
                    </strong>
                    <span style={{ color: "var(--quiet)" }}>{exp.dates}</span>
                  </div>
                  {exp.bullets.map((b, bIdx) => (
                    <input
                      key={bIdx}
                      className={s.bulletInput}
                      value={b}
                      onChange={(e) => {
                        const experiences = snapshot.experiences.slice();
                        const bullets = exp.bullets.slice();
                        bullets[bIdx] = e.target.value;
                        experiences[expIdx] = { ...exp, bullets };
                        setDraft({
                          ...draft,
                          resume_snapshot: { ...snapshot, experiences },
                        });
                      }}
                    />
                  ))}
                </div>
              ))}
              {!!snapshot.projects.length && <h5>Projects</h5>}
              {snapshot.projects.map((project, index) => (
                <div key={project.sourceId}>
                  <strong>{project.name}</strong>
                  <p className={s.note}>{project.tools?.join(", ")}</p>
                  <textarea
                    aria-label={project.name + " bullets"}
                    className={s.bulletInput}
                    rows={4}
                    value={project.bullets.join("\n")}
                    onChange={(e) => {
                      const projects = snapshot.projects.slice();
                      projects[index] = {
                        ...project,
                        bullets: e.target.value.split("\n"),
                      };
                      setDraft({
                        ...draft,
                        resume_snapshot: { ...snapshot, projects },
                      });
                    }}
                  />
                </div>
              ))}
            </div>
          )}
        </section>

        <section className={s.drawerSection}>
          <div className={s.sectionTitleRow}>
            <strong>Screening answers</strong>
            {!restricted && profile.qa_defaults.length > 0 && (
              <button
                type="button"
                className="hb-secondary"
                onClick={() =>
                  setDraft({ ...draft, qa_answers: fillAnswers(answers, profile.qa_defaults) })
                }
              >
                Fill unanswered
              </button>
            )}
          </div>
          <details open={!formProgress.total}>
            <summary>Saved screening preferences</summary>
            <ScreeningFields items={answers} onChange={qa_answers => setDraft({ ...draft, qa_answers })} />
          </details>
          {formProgress.total > 0 && <>
            <strong>Application details</strong>
            <small className={s.note} role="status">
              {formProgress.filled} of {formProgress.total} fields filled · {formProgress.required} required answers left
            </small>
          </>}
          {answers.map((answer, index) => {
            if (isScreening(answer)) return null;
            const update = (value: string) => {
              const next = answers.slice();
              next[index] = { ...answer, answer: value };
              setDraft({ ...draft, qa_answers: next });
            };
            const label = answer.question + (answer.required ? " (required)" : "");
            if (answer.id.startsWith("contact-")) return (
              <label key={answer.id} className={s.field}>
                {label}
                <input value={answer.answer} onChange={e => update(e.target.value)} />
              </label>
            );
            if (answer.choices && answer.multiple) {
              const chosen = answer.answer.split("\n").filter(Boolean);
              return <fieldset className={s.subCard} key={answer.id}>
                <legend>{label}</legend>
                {answer.choices.map(choice => <label className={s.checkboxRow} key={choice}>
                  <input type="checkbox" checked={chosen.includes(choice)} onChange={e =>
                    update((e.target.checked ? [...chosen, choice] : chosen.filter(c => c !== choice)).join("\n"))
                  } />{choice}
                </label>)}
              </fieldset>;
            }
            return <label key={answer.id} className={s.field}>
              {label}
              {answer.choices ? <select value={answer.answer} onChange={e => update(e.target.value)}>
                <option value="">Unanswered</option>
                {answer.choices.map(choice => <option key={choice}>{choice}</option>)}
              </select> : <textarea rows={3} value={answer.answer} onChange={e => update(e.target.value)} />}
            </label>;
          })}
          {review && <small className={s.note}>Check the employer’s form for additional questions, disclosures and signatures before submitting.</small>}
        </section>
        <section className={s.drawerSection}>
          <label className={s.field}>
            Cover letter (optional)
            <textarea
              rows={3}
              value={draft.cover_letter}
              onChange={(e) =>
                setDraft({ ...draft, cover_letter: e.target.value })
              }
            />
          </label>
          <label className={s.field}>
            Notes
            <textarea
              rows={2}
              value={draft.notes}
              onChange={(e) => setDraft({ ...draft, notes: e.target.value })}
            />
          </label>
        </section>

        <footer className="hb-actions">
          {draft.id > 0 && (
            <button
              type="button"
              className={s.dangerLink}
              disabled={saving}
              onClick={remove}
            >
              Delete application
            </button>
          )}
          <div style={{ marginLeft: "auto", display: "flex", gap: 8 }}>
            {draft.status === "Saved" && (
              <button
                type="button"
                className="hb-secondary"
                disabled={restricted || formProgress.required > 0 || invalid || saving || !draft.company.trim() || !draft.role.trim()}
                onClick={async () => {
                  await onSave(transitionStatus(draft, "Ready"));
                  onClose();
                }}
              >
                Mark ready
              </button>
            )}
            <button
              type="button"
              className="hb-primary"
              disabled={cannotSave}
              onClick={save}
            >
              {saving ? "Saving…" : review ? "Save draft" : "Save application"}
            </button>
          </div>
        </footer>
      </div>
      {confirmDelete && (
        <ConfirmModal
          title="Delete application?"
          message="This permanently removes this application from your pipeline."
          confirmLabel="Delete application"
          danger
          busy={saving}
          onCancel={() => setConfirmDelete(false)}
          onConfirm={() => void confirmRemove()}
        />
      )}
    </Modal>
  );
}

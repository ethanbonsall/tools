import { toast } from "sonner";
import { useState } from "react";
import { ArrowUpRight, Download, Sparkles } from "lucide-react";
import {
  CAREER_STATUSES,
  scoreJobFit,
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
  profile,
  saving,
  onClose,
  onSave,
  onDelete,
  onTailor,
  aiMode,
}: {
  app: CareerApplication;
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
  const [draft, setDraft] = useState<CareerApplication>(app);
  const [tailoring, setTailoring] = useState(false);
  const [useAI, setUseAI] = useState(false);
  const [showDiff, setShowDiff] = useState(false);

  const snapshot = draft.resume_snapshot;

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
      const fit = scoreJobFit(
        {
          company: draft.company,
          role: draft.role,
          location: draft.location,
          remoteType: draft.remote_type,
          salaryMin: draft.salary_min,
          salaryMax: draft.salary_max,
          description: draft.job_description,
        },
        profile,
      );
      setDraft((prev) => ({
        ...prev,
        fit_score: fit.score,
        fit_reasons: fit.reasons,
        resume_snapshot: tailored,
      }));
    } catch {
      toast.error("Couldn’t tailor this résumé. Please try again.");
    } finally {
      setTailoring(false);
    }
  }

  return (
    <Modal
      title={
        draft.id > 0 ? `${draft.role} · ${draft.company}` : "New application"
      }
      drawer
      close={onClose}
      actions={
        draft.job_url ? (
          <a
            href={draft.job_url}
            target="_blank"
            rel="noopener noreferrer"
            className="hb-icon"
            aria-label="Open job posting"
          >
            <ArrowUpRight size={16} />
          </a>
        ) : undefined
      }
    >
      <div className={s.drawerBody}>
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
                    disabled={exporting}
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
                  tailoring || !draft.role.trim() || !draft.company.trim()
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

          {aiMode !== "off" && (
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
            <strong>Cover Letter & Q&A</strong>
            {profile.qa_defaults.length > 0 && (
              <button
                type="button"
                className="hb-secondary"
                onClick={() =>
                  setDraft({ ...draft, qa_answers: [...profile.qa_defaults] })
                }
              >
                Pre-fill Q&A
              </button>
            )}
          </div>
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
              onClick={async () => {
                if (confirm("Delete this application?")) {
                  await onDelete(draft.id);
                  onClose();
                }
              }}
            >
              Delete application
            </button>
          )}
          <div style={{ marginLeft: "auto", display: "flex", gap: 8 }}>
            {draft.status === "Saved" && (
              <button
                type="button"
                className="hb-secondary"
                disabled={saving || !draft.company.trim() || !draft.role.trim()}
                onClick={async () => {
                  await onSave(transitionStatus(draft, "Ready"));
                  onClose();
                }}
              >
                Approve & Queue
              </button>
            )}
            <button
              type="button"
              className="hb-primary"
              disabled={saving || !draft.company.trim() || !draft.role.trim()}
              onClick={async () => {
                await onSave(draft);
                onClose();
              }}
            >
              {saving ? "Saving…" : "Save application"}
            </button>
          </div>
        </footer>
      </div>
    </Modal>
  );
}

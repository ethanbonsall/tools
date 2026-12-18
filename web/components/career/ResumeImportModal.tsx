import { useState } from "react";
import { FileUp, Sparkles } from "lucide-react";
import {
  mergeParsedIntoProfile,
  parseResumeText,
  type CareerProfile,
  type ParsedResume,
} from "@/lib/career";
import { Modal } from "@/components/homebase/Modal";
import s from "@/styles/career.module.css";

export function ResumeImportModal({
  profile,
  saving,
  onClose,
  onParse,
  aiEnabled,
  onApply,
}: {
  profile: CareerProfile;
  saving: boolean;
  onClose: () => void;
  aiEnabled: boolean;
  onParse: (input: {
    text?: string;
    pdfBase64?: string;
  }) => Promise<{
    parsed: ParsedResume;
    aiUsed: boolean;
    extractedText?: string;
  }>;
  onApply: (next: CareerProfile) => Promise<void>;
}) {
  const [text, setText] = useState("");
  const [pdfName, setPdfName] = useState("");
  const [useAI, setUseAI] = useState(false);
  const [parsing, setParsing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [parsed, setParsed] = useState<ParsedResume | null>(null);
  const [aiUsed, setAiUsed] = useState(false);
  const [mode, setMode] = useState<"merge" | "replace">("merge");

  async function handleFile(file: File | undefined) {
    if (!file) return;
    setError(null);
    setParsed(null);
    setText("");
    setPdfName("");
    setParsing(true);
    try {
      const { readResume } = await import("@/lib/resumeReader");
      const source = await readResume(file);
      if (source.length > 60000)
        throw Error("Please use fewer than 60,000 characters.");
      setText(source);
      setPdfName(file.name);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Couldn’t read that file. Paste the text below.",
      );
    } finally {
      setParsing(false);
    }
  }

  async function runParse() {
    setError(null);
    setParsing(true);
    try {
      const result = useAI
        ? await onParse({ text })
        : { parsed: parseResumeText(text), aiUsed: false };
      setParsed(result.parsed);
      setAiUsed(result.aiUsed);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Could not parse resume. Try pasting plain text.",
      );
    } finally {
      setParsing(false);
    }
  }

  async function apply() {
    if (!parsed) return;
    const next = mergeParsedIntoProfile(profile, parsed, mode);
    await onApply(next);
    onClose();
  }

  return (
    <Modal title="Import resume" close={onClose}>
      <div className={s.drawerBody}>
        <p className={s.note} style={{ margin: 0 }}>
          Upload a PDF/text resume or paste it below to populate your Experience
          Bank sections automatically.
        </p>

        <div className={s.field}>
          <label
            className="hb-secondary"
            style={{
              cursor: "pointer",
              width: "fit-content",
              padding: "0 14px",
            }}
          >
            <FileUp size={15} />
            {pdfName ? pdfName : "Upload PDF, TXT, or MD"}
            <input
              type="file"
              accept=".pdf,.txt,.md,application/pdf,text/plain,text/markdown"
              style={{ display: "none" }}
              disabled={parsing}
              onChange={(e) => {
                void handleFile(e.target.files?.[0]);
                e.target.value = "";
              }}
            />
          </label>
        </div>

        <label className={s.field}>
          Resume text
          <textarea
            disabled={parsing}
            data-focus
            rows={8}
            placeholder="Paste your resume here (contact info, summary, experience, projects, education, skills)..."
            value={text}
            onChange={(e) => {
              setText(e.target.value);

              setPdfName("");
              setParsed(null);
            }}
          />
        </label>

        {aiEnabled && <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={useAI}
            disabled={parsing}
            onChange={(e) => {
              setUseAI(e.target.checked);
              setParsed(null);
            }}
          />
          Send résumé text, including contact details, to Gemini for parsing
        </label>}
        {error && (
          <p
            className={s.note}
            role="status"
            style={{ color: "var(--rose)", margin: 0 }}
          >
            {error}
          </p>
        )}

        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <button
            type="button"
            className={parsed ? "hb-secondary" : "hb-primary"}
            disabled={parsing || !text.trim()}
            onClick={runParse}
          >
            <Sparkles size={15} />
            {parsing ? "Parsing…" : parsed ? "Re-parse" : "Parse resume"}
          </button>
        </div>

        {parsed && (
          <div className={s.diffBox}>
            <div className={s.sectionTitleRow}>
              <strong>
                Detected sections {aiUsed ? "(AI)" : "(Local parser)"}
              </strong>
              <select
                className={s.select}
                aria-label="Import mode"
                value={mode}
                onChange={(e) => setMode(e.target.value as "merge" | "replace")}
              >
                <option value="merge">Merge with existing</option>
                <option value="replace">Replace sections</option>
              </select>
            </div>
            <div>
              <strong>Contact:</strong>{" "}
              {[
                parsed.full_name,
                parsed.email,
                parsed.phone,
                parsed.location,
                `${parsed.links.length} link(s)`,
              ]
                .filter(Boolean)
                .join(" · ") || "None"}
            </div>
            <div>
              <strong>Sections:</strong>{" "}
              {parsed.experiences.filter((e) => e.kind !== "leadership").length}{" "}
              work ·{" "}
              {parsed.experiences.filter((e) => e.kind === "leadership").length}{" "}
              leadership · {parsed.projects.length} project
              {parsed.projects.length === 1 ? "" : "s"},{" "}
              {parsed.education.length} education,{" "}
              {parsed.skills.reduce((sum, g) => sum + g.items.length, 0)}{" "}
              skill(s), {parsed.certifications.length} certification(s)
            </div>
            {parsed.projects.map((project) => (
              <div key={project.id}>
                <strong>{project.name}</strong> ·{" "}
                {project.tools.join(", ") || "No tools detected"}
              </div>
            ))}
            {parsed.experiences.length > 0 && (
              <div>
                <strong>Roles found:</strong>{" "}
                {parsed.experiences
                  .map((e) => [e.role, e.company].filter(Boolean).join(" @ "))
                  .join("; ")}
              </div>
            )}
          </div>
        )}

        <footer className="hb-actions">
          <button type="button" className="hb-secondary" onClick={onClose}>
            Cancel
          </button>
          {parsed && (
            <button
              type="button"
              className="hb-primary"
              disabled={saving}
              onClick={apply}
            >
              {saving ? "Saving…" : "Fill Career sections"}
            </button>
          )}
        </footer>
      </div>
    </Modal>
  );
}

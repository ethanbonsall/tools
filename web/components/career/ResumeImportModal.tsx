import { useState } from "react";
import { FileUp, Sparkles } from "lucide-react";
import {
  mergeParsedIntoProfile,
  type CareerProfile,
  type ParsedResume,
} from "@/lib/career";
import { Modal } from "@/components/homebase/Modal";
import s from "@/styles/career.module.css";

function readFileAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(new Error("Could not read file"));
    reader.readAsDataURL(file);
  });
}

export function ResumeImportModal({
  profile,
  saving,
  onClose,
  onParse,
  onApply,
}: {
  profile: CareerProfile;
  saving: boolean;
  onClose: () => void;
  onParse: (input: {
    text?: string;
    pdfBase64?: string;
  }) => Promise<{ parsed: ParsedResume; aiUsed: boolean; extractedText?: string }>;
  onApply: (next: CareerProfile) => Promise<void>;
}) {
  const [text, setText] = useState("");
  const [pdfName, setPdfName] = useState("");
  const [pdfBase64, setPdfBase64] = useState("");
  const [parsing, setParsing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [parsed, setParsed] = useState<ParsedResume | null>(null);
  const [aiUsed, setAiUsed] = useState(false);
  const [mode, setMode] = useState<"merge" | "replace">("merge");

  async function handleFile(file: File | undefined) {
    if (!file) return;
    setError(null);
    setParsed(null);
    if (
      file.type === "application/pdf" ||
      file.name.toLowerCase().endsWith(".pdf")
    ) {
      if (file.size > 5 * 1024 * 1024) {
        setError("PDF must be under 5 MB.");
        return;
      }
      const dataUrl = await readFileAsBase64(file);
      setPdfName(file.name);
      setPdfBase64(dataUrl);
      return;
    }
    const content = await file.text();
    setPdfName("");
    setPdfBase64("");
    setText(content);
  }

  async function runParse() {
    setError(null);
    setParsing(true);
    try {
      const result = await onParse(
        pdfBase64 ? { pdfBase64 } : { text },
      );
      setParsed(result.parsed);
      setAiUsed(result.aiUsed);
      if (result.extractedText && !text) {
        setText(result.extractedText);
      }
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
              onChange={(e) => void handleFile(e.target.files?.[0])}
            />
          </label>
        </div>

        <label className={s.field}>
          Resume text
          <textarea
            data-focus
            rows={8}
            placeholder="Paste your resume here (contact info, summary, experience, projects, education, skills)..."
            value={text}
            onChange={(e) => {
              setText(e.target.value);
              setPdfBase64("");
              setPdfName("");
              setParsed(null);
            }}
          />
        </label>

        {error && (
          <p className={s.note} role="status" style={{ color: "var(--rose)", margin: 0 }}>
            {error}
          </p>
        )}

        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <button
            type="button"
            className={parsed ? "hb-secondary" : "hb-primary"}
            disabled={parsing || (!text.trim() && !pdfBase64)}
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
              <strong>Sections:</strong> {parsed.experiences.length} experience
              {parsed.experiences.length === 1 ? "" : "s"},{" "}
              {parsed.projects.length} project
              {parsed.projects.length === 1 ? "" : "s"},{" "}
              {parsed.education.length} education,{" "}
              {parsed.skills.reduce((sum, g) => sum + g.items.length, 0)}{" "}
              skill(s), {parsed.certifications.length} certification(s)
            </div>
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

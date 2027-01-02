import { useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronDown, ChevronUp, Download, FileText, FileUp } from "lucide-react";
import { DeleteConfirm } from "@/components/homebase/DeleteConfirm";
import { toast } from "sonner";
import { careerRequest } from "@/lib/useCareer";
import {
  TRANSCRIPT_MAX_BYTES,
  type TranscriptStatus,
} from "@/lib/transcript";
import s from "@/styles/career.module.css";

function formatSize(bytes?: number) {
  if (!bytes) return "";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function readAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const value = typeof reader.result === "string" ? reader.result : "";
      const comma = value.indexOf(",");
      resolve(comma >= 0 ? value.slice(comma + 1) : value);
    };
    reader.onerror = () => reject(new Error("Couldn’t read that PDF file."));
    reader.readAsDataURL(file);
  });
}

export function useTranscriptStatus(owner: string | null | undefined) {
  return useQuery<TranscriptStatus>({
    queryKey: ["career", owner, "transcript"],
    enabled: Boolean(owner),
    staleTime: 60_000,
    queryFn: async () => {
      const resp = await careerRequest("transcript", { action: "status" });
      if (!resp.ok) {
        const body = (await resp.json().catch(() => ({}))) as {
          error?: string;
        };
        throw new Error(body.error || "Could not load transcript status.");
      }
      return (await resp.json()) as TranscriptStatus;
    },
  });
}

export function TranscriptCard({ owner }: { owner?: string | null }) {
  const client = useQueryClient();
  const inputRef = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(true);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const query = useTranscriptStatus(owner);
  const status = query.data;
  const key = ["career", owner, "transcript"] as const;

  const upload = useMutation({
    mutationFn: async (file: File) => {
      if (file.type && file.type !== "application/pdf" && !/\.pdf$/i.test(file.name)) {
        throw new Error("Choose a PDF file.");
      }
      if (file.size > TRANSCRIPT_MAX_BYTES) {
        throw new Error("Transcript PDF must be 5 MB or smaller.");
      }
      const pdfBase64 = await readAsBase64(file);
      const resp = await careerRequest("transcript", {
        action: "upload",
        filename: file.name,
        pdfBase64,
      });
      const body = (await resp.json().catch(() => ({}))) as TranscriptStatus & {
        error?: string;
      };
      if (!resp.ok) throw new Error(body.error || "Couldn’t upload transcript.");
      return body;
    },
    onSuccess: (next) => {
      client.setQueryData(key, next);
      toast.success("Transcript saved privately.");
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : "Upload failed.");
    },
  });

  const download = useMutation({
    mutationFn: async () => {
      const resp = await careerRequest("transcript", { action: "download" });
      const body = (await resp.json().catch(() => ({}))) as {
        filename?: string;
        pdfBase64?: string;
        error?: string;
      };
      if (!resp.ok || !body.pdfBase64 || !body.filename) {
        throw new Error(body.error || "Couldn’t download transcript.");
      }
      const bytes = Uint8Array.from(atob(body.pdfBase64), (c) =>
        c.charCodeAt(0),
      );
      const blob = new Blob([bytes], { type: "application/pdf" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = body.filename;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 30000);
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : "Download failed.");
    },
  });

  const remove = useMutation({
    mutationFn: async () => {
      const resp = await careerRequest("transcript", { action: "delete" });
      const body = (await resp.json().catch(() => ({}))) as TranscriptStatus & {
        error?: string;
      };
      if (!resp.ok) throw new Error(body.error || "Couldn’t remove transcript.");
      return body;
    },
    onSuccess: (next) => {
      client.setQueryData(key, next);
      toast.success("Transcript removed.");
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : "Delete failed.");
    },
  });

  if (!owner) return null;

  return (
    <section className={"panel " + s.bankSection}>
      <div className={s.sectionTitleRow}>
        <button
          type="button"
          aria-expanded={open}
          onClick={() => setOpen((v) => !v)}
          className="flex items-center gap-2 text-left"
        >
          <h3 style={{ display: "flex", alignItems: "center", gap: 8, margin: 0 }}>
            <FileText size={16} />
            Private Transcript (PDF)
          </h3>
          {open ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
        </button>
        {open && (
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <input
              ref={inputRef}
              type="file"
              accept=".pdf,application/pdf"
              style={{ display: "none" }}
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) upload.mutate(file);
                e.target.value = "";
              }}
            />
            <button
              type="button"
              className={status?.exists ? "hb-secondary" : "hb-primary"}
              disabled={upload.isPending}
              onClick={() => inputRef.current?.click()}
            >
              <FileUp size={15} />
              {upload.isPending
                ? "Uploading…"
                : status?.exists
                  ? "Replace PDF"
                  : "Upload PDF"}
            </button>
            {status?.exists && (
              <>
                <button
                  type="button"
                  className="hb-secondary"
                  disabled={download.isPending}
                  onClick={() => download.mutate()}
                >
                  <Download size={14} />
                  Download
                </button>
                <DeleteConfirm
                  label="Remove saved transcript PDF"
                  armed={confirmRemove}
                  setArmed={setConfirmRemove}
                  disabled={remove.isPending}
                  onConfirm={() => {
                    setConfirmRemove(false);
                    remove.mutate();
                  }}
                />
              </>
            )}
          </div>
        )}
      </div>

      {open && (
        <>
          <p className={s.note} style={{ margin: 0 }}>
            Stored privately in your account only (max 5 MB, PDF). Automatically
            attached whenever an employer form requests a transcript.
          </p>

          {query.isError ? (
            <p className={s.note} role="alert" style={{ color: "var(--rose)", margin: 0 }}>
              {query.error instanceof Error
                ? query.error.message
                : "Could not check transcript status."}
            </p>
          ) : status?.exists ? (
            <p className={s.note} style={{ margin: 0 }}>
              <strong>{status.filename}</strong>
              {status.sizeBytes ? ` · ${formatSize(status.sizeBytes)}` : ""}
              {status.updatedAt
                ? ` · Updated ${new Date(status.updatedAt).toLocaleDateString()}`
                : ""}
            </p>
          ) : !query.isPending ? (
            <p className={s.note} style={{ margin: 0 }}>
              No transcript uploaded yet.
            </p>
          ) : null}
        </>
      )}
    </section>
  );
}

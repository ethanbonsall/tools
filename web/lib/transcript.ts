export const TRANSCRIPT_MAX_BYTES = 5 * 1024 * 1024;
export const TRANSCRIPT_MAX_BASE64 = 7_000_000;

export type TranscriptStatus = {
  exists: boolean;
  filename?: string;
  sizeBytes?: number;
  updatedAt?: string;
};

export function sanitizeTranscriptName(raw: unknown): string {
  const base = (typeof raw === "string" ? raw : "Transcript.pdf")
    .split(/[\\/]/)
    .pop()!
    .replace(/[^a-zA-Z0-9._-]+/g, "_")
    .replace(/^_+|_+$/g, "");
  const withExt = /\.pdf$/i.test(base) ? base : `${base || "Transcript"}.pdf`;
  if (withExt.length <= 120) return withExt;
  return withExt.slice(0, 116) + ".pdf";
}

export function isPdfBytes(bytes: Uint8Array): boolean {
  return (
    bytes.length >= 5 &&
    bytes[0] === 0x25 && // %
    bytes[1] === 0x50 && // P
    bytes[2] === 0x44 && // D
    bytes[3] === 0x46 && // F
    bytes[4] === 0x2d // -
  );
}

export function decodeTranscriptBase64(input: unknown): Uint8Array | null {
  if (typeof input !== "string" || !input.trim()) return null;
  const cleaned = input.replace(/^data:[^;]+;base64,/, "").trim();
  if (!cleaned || cleaned.length > TRANSCRIPT_MAX_BASE64) return null;
  if (!/^[A-Za-z0-9+/=]+$/.test(cleaned)) return null;
  const bytes = Buffer.from(cleaned, "base64");
  if (bytes.length < 5 || bytes.length > TRANSCRIPT_MAX_BYTES) return null;
  if (!isPdfBytes(bytes)) return null;
  return bytes;
}

export function isTranscriptLabel(label: string): boolean {
  const clean = (label || "").toLowerCase().trim();
  if (!clean) return false;
  if (/cover\s*letter|r[eé]sum[eé]|cv\b|portfolio/.test(clean)) return false;
  return /\b(academic\s+|unofficial\s+|official\s+)?transcripts?\b/.test(clean);
}

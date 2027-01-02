import type { NextApiRequest, NextApiResponse } from "next";
import { requireApiSession } from "@/lib/serverAuth";
import {
  decodeTranscriptBase64,
  isPdfBytes,
  sanitizeTranscriptName,
  type TranscriptStatus,
} from "@/lib/transcript";

export const config = {
  api: {
    bodyParser: {
      sizeLimit: "8mb",
    },
  },
};

const BUCKET = "career-documents";
const supabaseUrl = () => process.env.NEXT_PUBLIC_SUPABASE_URL!;
const anonKey = () => process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;

function objectPath(userId: string) {
  return `${userId}/transcript.pdf`;
}

function authHeaders(jwt: string, extra: Record<string, string> = {}) {
  return {
    apikey: anonKey(),
    Authorization: "Bearer " + jwt,
    ...extra,
  };
}

async function readMetadata(
  userId: string,
  jwt: string,
): Promise<TranscriptStatus> {
  const url = new URL("/rest/v1/career_documents", supabaseUrl());
  url.searchParams.set("user_id", "eq." + userId);
  url.searchParams.set("kind", "eq.transcript");
  url.searchParams.set("select", "filename,size_bytes,updated_at");
  const resp = await fetch(url, {
    method: "GET",
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(10000),
    headers: authHeaders(jwt),
  });
  if (!resp.ok) {
    const text = await resp.text().catch(() => "");
    if (/PGRST205|42P01|does not exist/i.test(text)) {
      throw new Error("MIGRATION_REQUIRED");
    }
    throw new Error("STORAGE");
  }
  const rows = (await resp.json()) as {
    filename: string;
    size_bytes: number;
    updated_at: string;
  }[];
  const row = rows[0];
  if (!row) return { exists: false };
  return {
    exists: true,
    filename: row.filename,
    sizeBytes: row.size_bytes,
    updatedAt: row.updated_at,
  };
}

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse,
) {
  const user = await requireApiSession(req, res, "documents");
  if (!user) return;
  const jwt = req.cookies["__Host-hb-access"];
  if (!jwt) return res.status(401).json({ error: "Sign in required" });

  const { action, filename, pdfBase64 } = req.body ?? {};

  try {
    if (action === "status") {
      return res.json(await readMetadata(user.id, jwt));
    }

    if (action === "upload") {
      const bytes = decodeTranscriptBase64(pdfBase64);
      if (!bytes) {
        return res.status(400).json({
          error: "Upload a valid PDF file under 5 MB.",
        });
      }
      const cleanName = sanitizeTranscriptName(filename);
      const storageResp = await fetch(
        new URL(
          `/storage/v1/object/${BUCKET}/${objectPath(user.id)}`,
          supabaseUrl(),
        ),
        {
          method: "POST",
          cache: "no-store",
          redirect: "error",
          signal: AbortSignal.timeout(20000),
          headers: authHeaders(jwt, {
            "Content-Type": "application/pdf",
            "x-upsert": "true",
          }),
          body: Buffer.from(bytes),
        },
      );
      if (!storageResp.ok) {
        const text = await storageResp.text().catch(() => "");
        if (/bucket.*not found|NoSuchBucket/i.test(text)) {
          throw new Error("MIGRATION_REQUIRED");
        }
        throw new Error("STORAGE");
      }
      const metaUrl = new URL("/rest/v1/career_documents", supabaseUrl());
      metaUrl.searchParams.set("on_conflict", "user_id,kind");
      const metaResp = await fetch(metaUrl, {
        method: "POST",
        cache: "no-store",
        redirect: "error",
        signal: AbortSignal.timeout(10000),
        headers: authHeaders(jwt, {
          "Content-Type": "application/json",
          Prefer: "resolution=merge-duplicates,return=minimal",
        }),
        body: JSON.stringify({
          user_id: user.id,
          kind: "transcript",
          filename: cleanName,
          size_bytes: bytes.length,
          updated_at: new Date().toISOString(),
        }),
      });
      if (!metaResp.ok) {
        const text = await metaResp.text().catch(() => "");
        if (/PGRST205|42P01|does not exist/i.test(text)) {
          throw new Error("MIGRATION_REQUIRED");
        }
        throw new Error("STORAGE");
      }
      return res.json(await readMetadata(user.id, jwt));
    }

    if (action === "download") {
      if (req.body.owner && req.body.owner !== user.id) return res.status(403).end();
      const meta = await readMetadata(user.id, jwt);
      if (!meta.exists || !meta.filename) {
        return res.status(404).json({ error: "No transcript uploaded." });
      }
      const storageResp = await fetch(
        new URL(
          `/storage/v1/object/authenticated/${BUCKET}/${objectPath(user.id)}`,
          supabaseUrl(),
        ),
        {
          method: "GET",
          cache: "no-store",
          redirect: "error",
          signal: AbortSignal.timeout(20000),
          headers: authHeaders(jwt),
        },
      );
      if (!storageResp.ok) {
        return res.status(404).json({ error: "Transcript file not found." });
      }
      const bytes = new Uint8Array(await storageResp.arrayBuffer());
      if (!isPdfBytes(bytes)) {
        return res.status(502).json({ error: "Stored transcript is invalid." });
      }
      return res.json({
        filename: meta.filename,
        pdfBase64: Buffer.from(bytes).toString("base64"),
      });
    }

    if (action === "delete") {
      const storageResp = await fetch(
        new URL(
          `/storage/v1/object/${BUCKET}/${objectPath(user.id)}`,
          supabaseUrl(),
        ),
        {
          method: "DELETE",
          cache: "no-store",
          redirect: "error",
          signal: AbortSignal.timeout(10000),
          headers: authHeaders(jwt),
        },
      );
      if (!storageResp.ok && storageResp.status !== 404) {
        const text = await storageResp.text().catch(() => "");
        if (!/not found|NoSuchKey/i.test(text)) {
          throw new Error("STORAGE");
        }
      }
      const metaUrl = new URL("/rest/v1/career_documents", supabaseUrl());
      metaUrl.searchParams.set("user_id", "eq." + user.id);
      metaUrl.searchParams.set("kind", "eq.transcript");
      const metaResp = await fetch(metaUrl, {
        method: "DELETE",
        cache: "no-store",
        redirect: "error",
        signal: AbortSignal.timeout(10000),
        headers: authHeaders(jwt),
      });
      if (!metaResp.ok) {
        const text = await metaResp.text().catch(() => "");
        if (/PGRST205|42P01|does not exist/i.test(text)) {
          throw new Error("MIGRATION_REQUIRED");
        }
        throw new Error("STORAGE");
      }
      return res.json({ exists: false });
    }

    return res.status(400).json({ error: "Invalid action." });
  } catch (error) {
    const code = error instanceof Error ? error.message : "";
    if (code === "MIGRATION_REQUIRED") {
      return res.status(503).json({
        error:
          "Private transcript storage has not been migrated yet. Apply the latest Supabase migration.",
      });
    }
    return res.status(502).json({
      error: "Couldn’t access your transcript. Please try again.",
    });
  }
}

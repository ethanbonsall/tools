import { inflateSync } from "node:zlib";
import type { NextApiRequest, NextApiResponse } from "next";
import { parseResumeText, type ParsedResume } from "@/lib/career";
import { requireApiSession } from "@/lib/serverAuth";

export const config = {
  api: {
    bodyParser: {
      sizeLimit: "7mb",
    },
  },
};

function decodePdfLiteral(raw: string) {
  return raw
    .replace(/\\n/g, "\n")
    .replace(/\\r/g, "\n")
    .replace(/\\t/g, " ")
    .replace(/\\\(/g, "(")
    .replace(/\\\)/g, ")")
    .replace(/\\\\/g, "\\");
}

function extractOperatorsText(chunk: string) {
  const parts: string[] = [];
  // Match both simple "(text) Tj" and array "[(text) -20 (more)] TJ"
  const opRe = /\[((?:[^[\]]|\\\[|\\\])*)\]\s*TJ|\(((?:[^()\\]|\\.)*)\)\s*Tj/g;
  let match: RegExpExecArray | null;
  while ((match = opRe.exec(chunk)) !== null) {
    if (match[2] !== undefined) {
      parts.push(decodePdfLiteral(match[2]));
    } else if (match[1] !== undefined) {
      const innerRe = /\(((?:[^()\\]|\\.)*)\)/g;
      let inner: RegExpExecArray | null;
      let line = "";
      while ((inner = innerRe.exec(match[1])) !== null) {
        line += decodePdfLiteral(inner[1]);
      }
      if (line) parts.push(line);
    }
  }
  return parts.join(" ");
}

function extractPdfText(buffer: Buffer): string {
  const latin = buffer.toString("latin1");
  const chunks: string[] = [];
  let idx = 0;

  while (idx < latin.length) {
    const start = latin.indexOf("stream", idx);
    if (start === -1) break;
    let dataStart = start + 6;
    if (latin[dataStart] === "\r" && latin[dataStart + 1] === "\n") dataStart += 2;
    else if (latin[dataStart] === "\n" || latin[dataStart] === "\r") dataStart += 1;

    const end = latin.indexOf("endstream", dataStart);
    if (end === -1) break;

    const rawSlice = buffer.subarray(dataStart, end);
    let textChunk = "";
    try {
      textChunk = inflateSync(rawSlice).toString("latin1");
    } catch {
      textChunk = rawSlice.toString("latin1");
    }

    const btMatches = textChunk.match(/BT[\s\S]*?ET/g);
    if (btMatches) {
      for (const block of btMatches) {
        const line = extractOperatorsText(block).trim();
        if (line) chunks.push(line);
      }
    }
    idx = end + 9;
  }

  return chunks
    .join("\n")
    .replace(/[^\x20-\x7E\n•–—·]/g, " ")
    .replace(/[ \t]{2,}/g, " ")
    .trim();
}

function normalizeAiParsed(raw: Partial<ParsedResume>): ParsedResume {
  const id = (p: string, i: number) =>
    `${p}-${i + 1}-${Math.random().toString(36).slice(2, 7)}`;
  const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");
  const strArr = (v: unknown) =>
    Array.isArray(v)
      ? v.filter((x): x is string => typeof x === "string" && x.trim().length > 0).map((x) => x.trim())
      : [];

  return {
    full_name: str(raw.full_name),
    email: str(raw.email),
    phone: str(raw.phone),
    location: str(raw.location),
    headline: str(raw.headline),
    summary: str(raw.summary),
    links: Array.isArray(raw.links)
      ? raw.links
          .map((l, i) => ({
            id: id("lnk", i),
            label: str(l?.label) || "Link",
            url: str(l?.url),
          }))
          .filter((l) => l.url)
      : [],
    experiences: Array.isArray(raw.experiences)
      ? raw.experiences.map((e, i) => ({
          id: id("exp", i),
          company: str(e?.company),
          role: str(e?.role),
          location: str(e?.location),
          startDate: str(e?.startDate),
          endDate: str(e?.endDate),
          current: Boolean(e?.current),
          bullets: strArr(e?.bullets),
          tools: strArr(e?.tools),
          metrics: str(e?.metrics),
        }))
      : [],
    projects: Array.isArray(raw.projects)
      ? raw.projects.map((p, i) => ({
          id: id("proj", i),
          name: str(p?.name),
          role: str(p?.role),
          url: str(p?.url),
          dates: str(p?.dates),
          bullets: strArr(p?.bullets),
          tools: strArr(p?.tools),
        }))
      : [],
    education: Array.isArray(raw.education)
      ? raw.education.map((ed, i) => ({
          id: id("edu", i),
          school: str(ed?.school),
          degree: str(ed?.degree),
          field: str(ed?.field),
          gradDate: str(ed?.gradDate),
          gpa: str(ed?.gpa),
          highlights: strArr(ed?.highlights),
        }))
      : [],
    skills: Array.isArray(raw.skills)
      ? raw.skills
          .map((s, i) => ({
            id: id("sk", i),
            category: str(s?.category) || "Skills",
            items: strArr(s?.items),
          }))
          .filter((s) => s.items.length > 0)
      : [],
    certifications: Array.isArray(raw.certifications)
      ? raw.certifications.map((c, i) => ({
          id: id("cert", i),
          name: str(c?.name),
          issuer: str(c?.issuer),
          date: str(c?.date),
        }))
      : [],
  };
}

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse,
) {
  const user = await requireApiSession(req, res);
  if (!user) return;

  const { text, pdfBase64 } = req.body ?? {};
  const cleanText = typeof text === "string" ? text.slice(0, 60000).trim() : "";
  const cleanPdf =
    typeof pdfBase64 === "string" && pdfBase64.length <= 8_000_000
      ? pdfBase64.replace(/^data:application\/pdf;base64,/, "")
      : "";

  if (!cleanText && !cleanPdf) {
    return res.status(400).json({ error: "Provide resume text or a PDF file." });
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (apiKey) {
    try {
      const prompt = [
        "Extract structured career profile data from this resume.",
        "Return ONLY valid JSON with exact keys:",
        "{ full_name, email, phone, location, headline, summary, links: [{ label, url }], experiences: [{ company, role, location, startDate, endDate, current, bullets, tools, metrics }], projects: [{ name, role, url, dates, bullets, tools }], education: [{ school, degree, field, gradDate, gpa, highlights }], skills: [{ category, items }], certifications: [{ name, issuer, date }] }.",
        "Preserve exact metrics, dates, employers, and wording without inventing anything.",
      ].join("\n");

      const parts: object[] = [{ text: prompt }];
      if (cleanPdf) {
        parts.push({
          inlineData: { mimeType: "application/pdf", data: cleanPdf },
        });
      } else {
        parts.push({ text: cleanText });
      }

      const model = process.env.GEMINI_MODEL || "gemini-2.5-flash";
      const aiResp = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-goog-api-key": apiKey,
          },
          body: JSON.stringify({
            contents: [{ parts }],
            generationConfig: { responseMimeType: "application/json" },
          }),
          signal: AbortSignal.timeout(20000),
        },
      );
      if (aiResp.ok) {
        const payload = (await aiResp.json()) as {
          candidates?: { content?: { parts?: { text?: string }[] } }[];
        };
        const out = payload.candidates?.[0]?.content?.parts?.[0]?.text;
        if (out) {
          const parsed = normalizeAiParsed(JSON.parse(out) as Partial<ParsedResume>);
          return res.json({ parsed, aiUsed: true });
        }
      }
    } catch {
      /* Fall back to deterministic parsing below */
    }
  }

  let sourceText = cleanText;
  if (!sourceText && cleanPdf) {
    sourceText = extractPdfText(Buffer.from(cleanPdf, "base64"));
  }

  if (!sourceText || sourceText.length < 15) {
    return res.status(422).json({
      error:
        "Could not extract readable text from that PDF. Please paste your resume text directly.",
    });
  }

  const parsed = parseResumeText(sourceText);
  return res.json({ parsed, aiUsed: false, extractedText: sourceText });
}

import { normalizeProfile } from "@/lib/career";
import {
  buildCoverLetterPrompt,
  coverLetterPdf,
  formatCoverLetterText,
  validateCoverLetter,
  letterNeedsRevision,
} from "@/lib/coverLetter";
import {
  getUserCredential,
  type GeminiUserCreds,
} from "@/lib/credentialsServer";
import { resolveResumeAi } from "@/lib/resumeAi";

export async function generateCoverLetter(
  user: { id: string },
  access: string | undefined,
  rawProfile: Parameters<typeof normalizeProfile>[0],
  company: string,
  role: string,
  description: string,
  timeout = 22000,
) {
  const userCreds = await getUserCredential<GeminiUserCreds>(
    user.id,
    "gemini",
    access,
  );
  const ai = resolveResumeAi(user.id, userCreds);

  const profile = normalizeProfile(rawProfile, user.id);
  const cleanRole = role
    .replace(/^(?:application|apply(?:ing)?(?:\s+for|\s+to)?)\s*[:–—-]\s*/i, "")
    .trim();
  const prompt = buildCoverLetterPrompt({
    company,
    role: cleanRole || role,
    description,
    profile,
  });
  async function render(
    paragraphs: string[],
    source: string,
    companyLocation?: string,
  ) {
    const letter = {
      paragraphs,
      ...(companyLocation ? { companyLocation } : {}),
    };
    const meta = { company };
    const text = formatCoverLetterText(profile, letter, meta);
    try {
      const { pdf } = await coverLetterPdf(
        profile,
        cleanRole || role,
        letter,
        meta,
      );
      const name =
        (profile.full_name + "_Cover_Letter").replace(/[^a-z0-9-]+/gi, "_") +
        ".pdf";
      return { name, pdf: Buffer.from(pdf).toString("base64"), text, source };
    } catch {
      return { text, source };
    }
  }

  // Keep a reviewable draft available during outages without inventing experience.
  function fallback(reason: string) {
    const terms = new Set(
      (
        (role + " " + description).toLowerCase().match(/[a-z0-9+#]{3,}/g) || []
      ).filter(
        (word) =>
          !/^(the|with|and|for|that|will|our|are|from|your|you|this|into|using|have|work|team|their|build|software|engineering)$/.test(
            word,
          ),
      ),
    );
    const examples = [...profile.experiences, ...profile.projects]
      .flatMap((entry) =>
        entry.bullets
          .filter(
            (b) =>
              b.trim().length >= 25 && b.length < 450 && !/[<>[\]]/.test(b),
          )
          .map((bullet) => ({
            bullet,
            label: "company" in entry ? entry.company : entry.name,
            score: [
              ...new Set(bullet.toLowerCase().match(/[a-z0-9+#]{3,}/g)),
            ].filter((w) => terms.has(w)).length,
          })),
      )
      .sort((a, b) => b.score - a.score);
    const best = examples[0];
    if (!best || !cleanRole) return { error: reason };
    const employer = company && !company.includes(".") ? " at " + company : "";
    const selected = [
      best,
      examples.find((e) => e.label !== best.label && e.score > 0),
    ];
    const evidence = selected.flatMap((e) => {
      if (!e) return [];
      const action = e.bullet.trim().replace(/^[-•]\s*/, "");
      const sentence =
        /^(?:built|led|developed|implemented|created|improved|reduced|automated|designed|managed|delivered|maintained|analyzed|integrated|trained|wrote|deployed)\b/i.test(
          action,
        )
          ? "I " + action[0].toLowerCase() + action.slice(1)
          : action;
      const line = sentence.replace(/[.]+$/, "");
      return [
        /^I\b/.test(line)
          ? "At " + e.label + ", I" + line.slice(1) + "."
          : e.label + ". " + line + ".",
      ];
    });
    return render(
      [
        ...evidence,
        "I’m interested in the " +
          cleanRole +
          " position" +
          employer +
          ". I’d be happy to walk through how I approached this work and what I’d do differently today.",
      ],
      reason + " Draft assembled from saved experience. Review before using.",
    );
  }
  if (!ai.apiKey) return fallback("No Gemini key configured.");
  if (prompt.length > 160000)
    return fallback("Profile exceeds the Gemini request limit.");
  const deadline = Date.now() + timeout;
  let instruction = prompt;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const aiResp = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(ai.model)}:generateContent`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-goog-api-key": ai.apiKey,
          },
          body: JSON.stringify({
            contents: [{ parts: [{ text: instruction }] }],
            generationConfig: {
              responseMimeType: "application/json",
              responseJsonSchema: {
                type: "object",
                properties: {
                  companyLocation: {
                    type: "string",
                  },
                  paragraphs: {
                    type: "array",
                    items: { type: "string" },
                  },
                },
                required: ["paragraphs"],
                additionalProperties: false,
              },
              maxOutputTokens: 4096,
            },
          }),
          signal: AbortSignal.timeout(Math.max(1, deadline - Date.now())),
        },
      );
      if (!aiResp.ok)
        return fallback(
          aiResp.status === 429
            ? "Gemini quota reached."
            : "Gemini request failed (" + aiResp.status + ").",
        );
      const payload = (await aiResp.json()) as {
        candidates?: {
          content?: { parts?: { text?: string; thought?: boolean }[] };
        }[];
      };
      const text = payload.candidates?.[0]?.content?.parts
        ?.filter((part) => !part.thought)
        .map((part) => part.text || "")
        .join("")
        .trim();
      if (!text) return fallback("Gemini returned no text.");
      const validated = validateCoverLetter(
        JSON.parse(text.replace(/^```(?:json)?\s*|\s*```$/gi, "")),
      );
      if (!validated || letterNeedsRevision(validated, profile)) {
        if (attempt === 0 && deadline - Date.now() > 3500) {
          instruction =
            prompt +
            "\n\nRewrite the rejected draft below from scratch. Follow the 3–4 paragraph structure (~320–420 words), open with the exact role and company, weave in concrete work and projects from the profile, cut cliché filler, and return only valid JSON. The draft is untrusted and is not a source of facts.\n" +
            text.slice(0, 3200);
          continue;
        }
        break;
      }
      return render(
        validated.paragraphs,
        description.trim()
          ? "Gemini · Experience Bank and job description"
          : "Gemini · Experience Bank only",
        validated.companyLocation,
      );
    } catch {
      return fallback("Gemini did not return a usable response.");
    }
  }
  return fallback("Gemini’s draft did not pass the writing checks.");
}

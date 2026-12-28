import { normalizeProfile } from "@/lib/career";
import {
  buildCoverLetterPrompt,
  coverLetterPdf,
  validateCoverLetter,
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
  async function render(paragraphs: string[], source: string) {
    const text = paragraphs.join("\n\n");
    try {
      const { pdf } = await coverLetterPdf(profile, cleanRole || role, {
        paragraphs,
      });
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
      (role + " " + description).toLowerCase().match(/[a-z0-9+#]{3,}/g) || [],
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
      return [e.label + " — " + sentence];
    });
    return render(
      [
        "I’m applying for the " +
          cleanRole +
          " position" +
          employer +
          ". I’d like to share some of my recent work relevant to the role.",
        ...evidence,
        "I’d be glad to discuss the decisions behind this work and how I could contribute to your team.",
      ],
      reason + " Draft assembled from saved experience. Review before using.",
    );
  }
  if (!ai.apiKey) return fallback("No Gemini key configured.");
  if (prompt.length > 160000)
    return fallback("Profile exceeds the Gemini request limit.");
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
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: {
            responseMimeType: "application/json",
            responseJsonSchema: {
              type: "object",
              properties: {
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
        signal: AbortSignal.timeout(timeout),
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
    if (!validated) return fallback("Gemini returned an incomplete draft.");
    return render(
      validated.paragraphs,
      description.trim()
        ? "Gemini · Experience Bank and job description"
        : "Gemini · Experience Bank only",
    );
  } catch {
    return fallback("Gemini did not return a usable response.");
  }
}

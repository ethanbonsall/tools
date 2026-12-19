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
  if (!ai.apiKey) {
    return {
      error: "Add a Gemini API key in Settings to generate a cover letter.",
    };
  }
  const profile = normalizeProfile(rawProfile, user.id);
  const prompt = buildCoverLetterPrompt({
    company,
    role,
    description,
    profile,
  });
  if (prompt.length > 160000) {
    return { error: "Profile or job description is too long to draft." };
  }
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
                greeting: { type: "string" },
                paragraphs: {
                  type: "array",
                  items: { type: "string" },
                },
                signoff: { type: "string" },
              },
              required: ["greeting", "paragraphs", "signoff"],
              additionalProperties: false,
            },
            maxOutputTokens: 2000,
          },
        }),
        signal: AbortSignal.timeout(timeout),
      },
    );
    if (!aiResp.ok) {
      return { error: "Gemini couldn’t draft a cover letter right now." };
    }
    const payload = (await aiResp.json()) as {
      candidates?: { content?: { parts?: { text?: string }[] } }[];
    };
    const text = payload.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!text) return { error: "Gemini returned an empty cover letter." };
    const validated = validateCoverLetter(JSON.parse(text));
    if (!validated) {
      return {
        error: "Draft wasn’t usable. Try adding more job description detail.",
      };
    }
    const { pdf } = await coverLetterPdf(profile, company, role, validated);
    const name =
      (profile.full_name + "_" + company + "_Cover_Letter").replace(
        /[^a-z0-9-]+/gi,
        "_",
      ) + ".pdf";
    return {
      name,
      pdf: Buffer.from(pdf).toString("base64"),
      text: [
        validated.greeting,
        ...validated.paragraphs,
        validated.signoff + " " + profile.full_name,
      ].join("\n\n"),
      source: description.trim()
        ? "Tailored from your Experience Bank & job description"
        : "Drafted from your Experience Bank (add a job description to tailor further)",
    };
  } catch {
    return { error: "Couldn’t generate a cover letter. Please try again." };
  }
}

import { normalizeProfile, type QaItem } from "@/lib/career";
import { buildAnswerPrompt, validateAiAnswers } from "@/lib/answerQuestions";
import {
  getUserCredential,
  type GeminiUserCreds,
} from "@/lib/credentialsServer";
import { resolveResumeAi } from "@/lib/resumeAi";

export async function draftAnswers(
  user: { id: string },
  access: string | undefined,
  rawProfile: Parameters<typeof normalizeProfile>[0],
  company: string,
  role: string,
  description: string,
  questions: QaItem[],
  timeout = 18000,
) {
  const userCreds = await getUserCredential<GeminiUserCreds>(
    user.id,
    "gemini",
    access,
  );
  const ai = resolveResumeAi(user.id, userCreds);
  if (!ai.apiKey) {
    return { answers: [], aiUsed: false };
  }

  try {
    const profile = normalizeProfile(rawProfile, user.id);
    const prompt = buildAnswerPrompt({
      company: company.slice(0, 180),
      role: role.slice(0, 180),
      description: typeof description === "string" ? description : "",
      profile,
      questions,
    });
    if (prompt.length > 160000) {
      return { answers: [], aiUsed: false };
    }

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
              type: "array",
              items: {
                type: "object",
                properties: {
                  id: { type: "string" },
                  answer: { type: "string" },
                },
                required: ["id", "answer"],
                additionalProperties: false,
              },
            },
            maxOutputTokens: 4000,
          },
        }),
        signal: AbortSignal.timeout(timeout),
      },
    );
    if (!aiResp.ok) {
      return { answers: [], aiUsed: false };
    }
    const payload = (await aiResp.json()) as {
      candidates?: { content?: { parts?: { text?: string }[] } }[];
    };
    const text = payload.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!text) return { answers: [], aiUsed: false };

    const parsed: unknown = JSON.parse(text);
    const answers = validateAiAnswers(parsed, questions);
    return { answers, aiUsed: answers.length > 0 };
  } catch {
    return { answers: [], aiUsed: false };
  }
}

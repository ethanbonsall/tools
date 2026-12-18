import type { NextApiRequest, NextApiResponse } from "next";
import { normalizeProfile, type QaItem } from "@/lib/career";
import {
  buildAnswerPrompt,
  filterAnswerableQuestions,
  validateAiAnswers,
} from "@/lib/answerQuestions";
import {
  getUserCredential,
  type GeminiUserCreds,
} from "@/lib/credentialsServer";
import { resolveResumeAi } from "@/lib/resumeAi";
import { requireApiSession } from "@/lib/serverAuth";

export const config = { api: { bodyParser: { sizeLimit: "256kb" } } };

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse,
) {
  const user = await requireApiSession(req, res);
  if (!user) return;

  const { company, role, description, profile: rawProfile, questions: rawQuestions } =
    req.body ?? {};
  if (
    typeof company !== "string" ||
    typeof role !== "string" ||
    !Array.isArray(rawQuestions)
  ) {
    return res.status(400).json({ error: "Missing job or questions." });
  }

  const questions = filterAnswerableQuestions(rawQuestions as QaItem[]);
  if (!questions.length) {
    return res.json({ answers: [], aiUsed: false });
  }

  const userCreds = await getUserCredential<GeminiUserCreds>(
    user.id,
    "gemini",
    req.cookies["__Host-hb-access"],
  );
  const ai = resolveResumeAi(user.id, userCreds);
  if (!ai.apiKey) {
    return res.json({ answers: [], aiUsed: false });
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
    if (prompt.length > 48000) {
      return res.json({ answers: [], aiUsed: false });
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
        signal: AbortSignal.timeout(18000),
      },
    );
    if (!aiResp.ok) {
      return res.json({ answers: [], aiUsed: false });
    }
    const payload = (await aiResp.json()) as {
      candidates?: { content?: { parts?: { text?: string }[] } }[];
    };
    const text = payload.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!text) return res.json({ answers: [], aiUsed: false });

    const parsed: unknown = JSON.parse(text);
    const answers = validateAiAnswers(parsed, questions);
    return res.json({ answers, aiUsed: answers.length > 0 });
  } catch {
    return res.json({ answers: [], aiUsed: false });
  }
}

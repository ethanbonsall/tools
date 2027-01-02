import type { NextApiRequest, NextApiResponse } from "next";
import type { QaItem } from "@/lib/career";
import { filterAnswerableQuestions } from "@/lib/answerQuestions";
import { draftAnswers } from "@/lib/draftAnswersServer";
import { requireApiSession } from "@/lib/serverAuth";

export const config = { api: { bodyParser: { sizeLimit: "256kb" } } };

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse,
) {
  const user = await requireApiSession(req, res, "answers");
  if (!user) return;

  const {
    company,
    role,
    description,
    profile: rawProfile,
    questions: rawQuestions,
  } = req.body ?? {};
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

  return res.json(
    await draftAnswers(
      user,
      req.cookies["__Host-hb-access"],
      rawProfile,
      company,
      role,
      description,
      questions,
    ),
  );
}

import type { NextApiRequest, NextApiResponse } from "next";
import { requireApiSession } from "@/lib/serverAuth";
import { normalizeProfile } from "@/lib/career";
import { extraFields } from "@/lib/reviewFields";
import { contactDraft, fillAnswers } from "@/lib/screening";

// Only the signed-in owner can request an in-memory set of saved answers.
// The extension never sends employer page contents to this route.
export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse,
) {
  const user = await requireApiSession(req, res);
  if (!user) return;
  const read = async (table: string, columns: string) => {
    const url = new URL(
      "/rest/v1/" + table,
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
    );
    url.searchParams.set("select", columns);
    url.searchParams.set("user_id", "eq." + user.id);
    const response = await fetch(url, {
      headers: {
        apikey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
        Authorization: "Bearer " + req.cookies["__Host-hb-access"],
      },
      redirect: "error",
      cache: "no-store",
    });
    if (!response.ok) throw Error();
    return (await response.json())[0];
  };
  try {
    const [bank, guard] = await Promise.all([
      read(
        "career_profiles",
        "full_name,email,phone,location,education,links,qa_defaults,targeting,experiences",
      ),
      read("career_discovery", "employer_blocks"),
    ]);
    if (!bank || !Array.isArray(guard?.employer_blocks))
      return res.status(409).end();
    const p = normalizeProfile(bank, user.id);
    const saved = fillAnswers([], p.qa_defaults);
    const fields = [
      ...contactDraft(p, "https://boards.greenhouse.io"),
      { question: "Full name", answer: p.full_name },
      { question: "Current location", answer: p.location },
      {
        question: "Current company",
        answer: p.experiences.find((e) => e.current && e.kind !== "leadership")
          ?.company,
      },
      { question: "GPA", answer: p.education[0]?.gpa },
      ...p.links.map((link) => ({ question: link.label, answer: link.url })),
      ...extraFields(p, saved),
      ...saved,
    ]
      .filter((f) => f.question && f.answer?.trim())
      .map((f) => [f.question, f.answer]);
    return res.json({
      fields,
      blocks: [...guard.employer_blocks, ...p.targeting.excludedCompanies],
    });
  } catch {
    return res.status(503).end();
  }
}

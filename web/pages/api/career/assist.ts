import { allowRequest, widgetGroup } from "@/lib/rateLimit.mjs";
import { postingAddress, recordPlan } from "@/lib/recordApplication";
import type { NextApiRequest, NextApiResponse } from "next";
import { requireApiSession } from "@/lib/serverAuth";
import { draftAnswers } from "@/lib/draftAnswersServer";
import { generateCoverLetter } from "@/lib/coverLetterServer";
import {
  filterAnswerableQuestions,
  validateAiAnswers,
  type DraftAnswer,
} from "@/lib/answerQuestions";
import { employerGuard } from "@/lib/dailyDiscovery";
import { onePage } from "@/lib/onePage";
import {
  buildTailoredResume,
  refreshResume,
  normalizeProfile,
  type QaItem,
} from "@/lib/career";
import { extraFields } from "@/lib/reviewFields";
import { contactDraft, fillAnswers } from "@/lib/screening";

// Only the signed-in owner can request an in-memory set of saved answers.
// Only question labels, choices and role context are needed from the form.
export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse,
) {
  const user = await requireApiSession(req, res, widgetGroup(req.body?.action));
  if (!user) return;
  const read = async (
    table: string,
    columns: string,
    filters: Record<string, string> = {},
  ) => {
    const url = new URL(
      "/rest/v1/" + table,
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
    );
    url.searchParams.set("select", columns);
    url.searchParams.set("user_id", "eq." + user.id);
    for (const [k, v] of Object.entries(filters)) url.searchParams.set(k, v);
    const response = await fetch(url, {
      headers: {
        apikey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
        Authorization: "Bearer " + req.cookies["__Host-hb-access"],
      },
      redirect: "error",
      cache: "no-store",
      signal: AbortSignal.timeout(10000),
    });
    if (!response.ok) throw Error();
    return (await response.json())[0];
  };
  try {
    const [bank, guard] = await Promise.all([
      read(
        "career_profiles",
        "full_name,email,phone,location,education,links,qa_defaults,targeting,experiences,skills,projects,certifications,summary,headline,updated_at",
      ),
      read("career_discovery", "employer_blocks"),
    ]);
    if (!bank || !Array.isArray(guard?.employer_blocks))
      return res.status(409).end();
    const p = normalizeProfile(bank, user.id);
    const blocks = [...guard.employer_blocks, ...p.targeting.excludedCompanies];
    const { action, owner, company, role, questions, version, description } =
      req.body ?? {};
    const jobDescription =
      typeof description === "string" ? description.trim().slice(0, 6000) : "";
    if (action) {
      if (
        owner !== user.id ||
        typeof company !== "string" ||
        typeof role !== "string" ||
        !company.trim() ||
        !role.trim() ||
        company.length > 180 ||
        role.length > 180 ||
        employerGuard(blocks)({ company, role })
      )
        return res.status(403).end();
      if (action === "applied") {
        let url;
        try {
          url = postingAddress(req.body.jobUrl || "");
        } catch {
          return res.status(400).end();
        }
        if (employerGuard(blocks)({ company, role, url }))
          return res.status(403).end();
        const endpoint = new URL(
          "/rest/v1/career_applications",
          process.env.NEXT_PUBLIC_SUPABASE_URL!,
        );
        const headers = {
          apikey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
          Authorization: "Bearer " + req.cookies["__Host-hb-access"],
        };
        endpoint.searchParams.set("user_id", "eq." + user.id);
        endpoint.searchParams.set(
          "select",
          "id,company,role,status,applied_at,updated_at,job_url,stage_history",
        );
        const response = await fetch(endpoint, {
          headers,
          cache: "no-store",
          redirect: "error",
          signal: AbortSignal.timeout(10000),
        });
        if (!response.ok) throw Error();
        const records = await response.json();
        if (records.length >= 1000) return res.status(409).end();
        let plan;
        try {
          plan = recordPlan(
            records,
            company.trim(),
            role.trim(),
            url,
            new Date().toISOString(),
          );
        } catch {
          return res.status(409).end();
        }
        if (plan.mode === "existing")
          return res.json({ recorded: plan.status, created: false });
        endpoint.searchParams.set("select", "id");
        if (plan.mode === "update") {
          endpoint.searchParams.set("id", "eq." + plan.prior.id);
          endpoint.searchParams.set(
            "updated_at",
            "eq." + plan.prior.updated_at,
          );
          endpoint.searchParams.set("status", "in.(Saved,Ready)");
        } else endpoint.searchParams.delete("user_id");
        const write = await fetch(endpoint, {
          method: plan.mode === "insert" ? "POST" : "PATCH",
          cache: "no-store",
          redirect: "error",
          signal: AbortSignal.timeout(10000),
          headers: {
            ...headers,
            "Content-Type": "application/json",
            Prefer: "return=representation",
          },
          body: JSON.stringify(
            plan.mode === "insert"
              ? { ...plan.changes, user_id: user.id }
              : plan.changes,
          ),
        });
        if (!write.ok || (await write.json()).length !== 1)
          return res.status(409).end();
        return res.json({ recorded: "Applied", created: true });
      }
      let posting = "";
      if (
        req.body.jobUrl &&
        ["resume", "draft", "cover-letter"].includes(action)
      ) {
        try {
          posting = postingAddress(req.body.jobUrl);
        } catch {
          return res.status(400).end();
        }
        if (employerGuard(blocks)({ company, role, url: posting }))
          return res.status(403).end();
      }
      if (action === "resume") {
        const name =
          (p.full_name + "_" + company + "_Resume").replace(
            /[^a-z0-9-]+/gi,
            "_",
          ) + ".pdf";
        const exact = await read("career_daily_resumes", "pdf,snapshot", {
          ...(posting && !posting.startsWith("https://atoz.amazon.work/")
            ? { "snapshot->>postingUrl": "eq." + posting }
            : {
                "snapshot->>targetCompany": "eq." + company,
                "snapshot->>targetRole": "eq." + role,
              }),
          order: "run_day.desc",
          limit: "1",
        });
        if (
          exact?.pdf?.startsWith("JVBER") &&
          !employerGuard(blocks)({
            company: exact.snapshot.targetCompany,
            role: exact.snapshot.targetRole,
          }) &&
          ((posting && exact.snapshot.postingUrl === posting) ||
            (exact.snapshot.targetCompany === company &&
              exact.snapshot.targetRole === role))
        ) {
          const revised = refreshResume(exact.snapshot, p);
          const pdf =
            revised === exact.snapshot
              ? exact.pdf
              : Buffer.from((await onePage(p, revised)).pdf).toString("base64");
          return res.json({ name, pdf, source: "Daily match" });
        }
        const snapshot = buildTailoredResume(
          { company, role, description: jobDescription },
          p,
        );
        const { pdf } = await onePage(p, snapshot);
        return res.json({
          name,
          pdf: Buffer.from(pdf).toString("base64"),
          source: jobDescription
            ? "Tailored from your Experience Bank & job description"
            : "Generated from your Experience Bank for this title",
        });
      }
      if (action === "cover-letter") {
        const result = await generateCoverLetter(
          user,
          req.cookies["__Host-hb-access"],
          p,
          company.trim(),
          role.trim(),
          jobDescription,
        );
        return res.json(result);
      }
      if (!Array.isArray(questions) || questions.length > 50)
        return res.status(400).end();
      if (action === "draft") {
        const eligible = filterAnswerableQuestions(questions as QaItem[]);
        if (!eligible.length) return res.json({ answers: [], aiUsed: false });
        const saved = posting
          ? await read("career_daily_resumes", "snapshot", {
              "snapshot->>postingUrl": "eq." + posting,
              order: "run_day.desc",
              limit: "1",
            })
          : null;
        const cached: DraftAnswer[] =
          saved?.snapshot?.postingUrl === posting
            ? (saved.snapshot.screeningDrafts ?? [])
            : [];
        const ready = validateAiAnswers(
          eligible.flatMap((q) => {
            const answer = cached.find((a) => a.question === q.question);
            return answer ? [{ id: q.id, answer: answer.answer }] : [];
          }),
          eligible,
        );
        const missing = eligible.filter(
          (q) => !ready.some((a) => a.id === q.id),
        );
        // Reusing saved drafts never consumes the model request budget.
        if (
          missing.length &&
          (!(await allowRequest(req, res, "answers")) ||
            !(await allowRequest(req, res, "answers", user.id)))
        ) return;
        const more = missing.length
          ? await draftAnswers(
              user,
              req.cookies["__Host-hb-access"],
              p,
              company,
              role,
              jobDescription,
              missing,
            )
          : { answers: [] };
        return res.json({
          answers: [...ready, ...more.answers],
          aiUsed: !!(ready.length || more.answers.length),
        });
      }
      if (action !== "save" || !questions.length || version !== bank.updated_at)
        return res.status(409).end();
      const next = p.qa_defaults.slice();
      for (const q of questions) {
        if (
          typeof q?.question !== "string" ||
          typeof q.answer !== "string" ||
          !q.question.trim() ||
          !q.answer.trim() ||
          q.question.length > 500 ||
          q.answer.length > 4000
        )
          return res.status(400).end();
        const prior = next.find(
          (a) =>
            a.question.trim().toLowerCase() === q.question.trim().toLowerCase(),
        );
        if (prior) prior.answer = q.answer.trim();
        else {
          if (next.length >= 250) return res.status(409).end();
          next.push({
            id: "qa-" + crypto.randomUUID(),
            question: q.question.trim(),
            answer: q.answer.trim(),
          });
        }
      }
      const update = new URL(
        "/rest/v1/career_profiles",
        process.env.NEXT_PUBLIC_SUPABASE_URL!,
      );
      update.searchParams.set("user_id", "eq." + user.id);
      update.searchParams.set("updated_at", "eq." + version);
      update.searchParams.set("select", "updated_at");
      const result = await fetch(update, {
        method: "PATCH",
        redirect: "error",
        cache: "no-store",
        signal: AbortSignal.timeout(10000),
        headers: {
          apikey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
          Authorization: "Bearer " + req.cookies["__Host-hb-access"],
          "Content-Type": "application/json",
          Prefer: "return=representation",
        },
        body: JSON.stringify({
          qa_defaults: next,
          updated_at: new Date().toISOString(),
        }),
      });
      if (!result.ok) return res.status(503).end();
      const [row] = await result.json();
      if (!row) return res.status(409).end();
      return res.json({ version: row.updated_at });
    }
    const saved = fillAnswers([], p.qa_defaults);
    const parseDateRank = (raw: string | undefined) => {
      if (!raw) return 0;
      const s = raw.trim().toLowerCase();
      if (/present|current/.test(s)) return 999999;
      const months: Record<string, number> = {
        jan: 1,
        january: 1,
        feb: 2,
        february: 2,
        mar: 3,
        march: 3,
        apr: 4,
        april: 4,
        may: 5,
        jun: 6,
        june: 6,
        jul: 7,
        july: 7,
        aug: 8,
        august: 8,
        sep: 9,
        sept: 9,
        september: 9,
        oct: 10,
        october: 10,
        nov: 11,
        november: 11,
        dec: 12,
        december: 12,
      };
      const iso = s.match(/^(\d{4})-(\d{2})/);
      if (iso) return Number(iso[1]) * 100 + Number(iso[2]);
      const ym = s.match(/\b([a-z]+)\s+(\d{4})\b/);
      if (ym && months[ym[1]]) return Number(ym[2]) * 100 + months[ym[1]];
      const y = s.match(/\b((?:19|20)\d{2})\b/);
      return y ? Number(y[1]) * 100 : 0;
    };
    const splitLocation = (raw: string | undefined) => {
      const parts = (raw || "")
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
      if (!parts.length) return { city: "", state: "" };
      const city = parts[0] || "";
      const second = parts[1] || "";
      const state = /^(usa|us|united states)$/i.test(second) ? "" : second;
      return { city, state };
    };
    const workExps = p.experiences.filter((e) => e.kind !== "leadership");
    workExps.sort(
      (a, b) =>
        Number(!!b.current) - Number(!!a.current) ||
        parseDateRank(b.endDate || b.startDate) -
          parseDateRank(a.endDate || a.startDate) ||
        parseDateRank(b.startDate) - parseDateRank(a.startDate),
    );
    const job = workExps.find((e) => e.current);
    const work = workExps.map((e) => ({
      company: e.company,
      role: e.role,
      description: e.bullets?.filter(Boolean).join("\n"),
      start: e.startDate,
      end: e.current ? "" : e.endDate,
      ...splitLocation(e.location),
      phone: e.employerPhone,
      address: e.streetAddress,
      supervisor: e.supervisor,
      reason: e.leavingReason,
    }));
    const homeLoc = splitLocation(p.location);
    const jobLoc = splitLocation(job?.location);
    const fields = [
      ...contactDraft(p, "https://boards.greenhouse.io"),
      { question: "Full name", answer: p.full_name },
      { question: "Current location", answer: p.location },
      { question: "City", answer: homeLoc.city },
      { question: "State", answer: homeLoc.state },
      { question: "Current company", answer: job?.company },
      { question: "Current job title", answer: job?.role },
      {
        question: "Current job description",
        answer: job?.bullets
          ?.map((b) => b.trim())
          .filter(Boolean)
          .join("\n"),
      },
      { question: "Current job start date", answer: job?.startDate },
      {
        question: "Current job end date",
        answer: job?.current ? "Present" : job?.endDate,
      },
      { question: "Current job city", answer: jobLoc.city },
      { question: "Current job state", answer: jobLoc.state },
      { question: "Graduation date", answer: p.education[0]?.gradDate },
      { question: "Headline", answer: p.headline },
      { question: "Professional summary", answer: p.summary },
      {
        question: "Skills",
        answer: p.skills.flatMap((group) => group.items).join(", "),
      },
      {
        question: "Certifications",
        answer: p.certifications.map((cert) => cert.name).join(", "),
      },
      { question: "GPA", answer: p.education[0]?.gpa },
      ...p.projects
        .filter((project) => project.name && project.url)
        .map((project) => ({
          question: project.name + " URL",
          answer: project.url,
        })),
      ...p.links.flatMap(({ url }) => {
        if (/^https?:\/\/(?:www\.)?linkedin\.com\/in\//i.test(url))
          return [{ question: "LinkedIn", answer: url }];
        if (/^https?:\/\/(?:www\.)?github\.com\/[\w-]+\/?$/i.test(url))
          return [{ question: "GitHub", answer: url }];
        return [];
      }),
      ...p.links.map((link) => ({ question: link.label, answer: link.url })),
      ...extraFields(p, saved),
      { question: "Discipline", answer: p.education[0]?.field },
      ...saved,
    ]
      .filter((f) => f.question && f.answer?.trim())
      .map((f) => [f.question, f.answer]);
    return res.json({
      fields,
      work,
      blocks,
      owner: user.id,
      version: p.updated_at,
    });
  } catch {
    return res.status(503).end();
  }
}

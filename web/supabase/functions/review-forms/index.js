// A signed Actions job can trigger a refresh. The runner receives no account data.
import { createRemoteJWKSet, jwtVerify } from "npm:jose@6.1.3";
import { employerGuard, queueExpiry } from "../../../lib/dailyDiscovery.ts";
import { boardEndpoint, readForm } from "../../../lib/employerQuestions.ts";

const issuer = "https://token.actions.githubusercontent.com";
const keys = createRemoteJWKSet(new URL(issuer + "/.well-known/jwks"));
const workflow =
  "ethanbonsall/tools/.github/workflows/review-forms.yml@refs/heads/main";
const finish = (status) =>
  new Response(null, { status, headers: { "Cache-Control": "no-store" } });

async function rest(path, patch) {
  const secret = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const r = await fetch(Deno.env.get("SUPABASE_URL") + "/rest/v1/" + path, {
    headers: {
      apikey: secret,
      Authorization: "Bearer " + secret,
      "Content-Type": "application/json",
      Prefer: "return=representation",
    },
    method: patch ? "PATCH" : "GET",
    body: patch ? JSON.stringify(patch) : undefined,
    redirect: "error",
    signal: AbortSignal.timeout(9000),
  });
  if (!r.ok) throw Error("Storage unavailable");
  return r.json();
}

Deno.serve(async (request) => {
  if (request.method !== "POST") return finish(405);
  try {
    const token = request.headers
      .get("Authorization")
      ?.match(/^Bearer (\S+)$/)?.[1];
    if (!token) return finish(401);
    const { payload } = await jwtVerify(token, keys, {
      issuer,
      audience: "homebase-review-forms",
      algorithms: ["RS256"],
      maxTokenAge: "5m",
      requiredClaims: ["exp", "iat"],
    });
    if (
      payload.repository_id !== "1324419583" ||
      payload.repository_owner_id !== "123014150" ||
      payload.ref !== "refs/heads/main" ||
      payload.workflow_ref !== workflow ||
      !["schedule", "push", "workflow_dispatch"].includes(payload.event_name)
    )
      return finish(403);
  } catch {
    return finish(401);
  }
  try {
    const date = new Intl.DateTimeFormat("sv-SE", {
      timeZone: "America/New_York",
    }).format(new Date());
    const rows = await rest(
      "career_shortlists?select=user_id,jobs,review_forms,career_discovery!inner(employer_blocks)&career_discovery.enabled=eq.true&career_discovery.daily_resumes=eq.true&run_day=eq." +
        date,
    );
    let failed = false;
    for (const row of rows) {
      const blocked = employerGuard(row.career_discovery.employer_blocks);
      const forms = { ...row.review_forms };
      let changed = false;
      const jobs=row.jobs.filter(j=>j.fitMethod==="gemini");
      while(jobs.length) await Promise.all(
        jobs.splice(0, 8).map(async (job) => {
          if (
            blocked(job) ||
            job.fitScore < 70 || queueExpiry(job, Date.now()) <= Date.now() ||
            !boardEndpoint(job.url) ||
            Object.hasOwn(forms, job.url)
          )
            return;
          try {
            const fields = await readForm(job.url);
            if (
              blocked({
                ...job,
                description: fields.map((q) => q.question).join(" "),
              })
            )
              return;
            forms[job.url] = fields;
            changed = true;
          } catch {
            failed = true;
          }
        }),
      );
      if (changed) {
        const saved = await rest(
          "career_shortlists?select=run_day&user_id=eq." +
            encodeURIComponent(row.user_id) +
            "&run_day=eq." +
            date,
          { review_forms: forms },
        );
        if (saved.length !== 1) failed = true;
      }
    }
    return finish(failed ? 502 : 204);
  } catch {
    return finish(503);
  }
});

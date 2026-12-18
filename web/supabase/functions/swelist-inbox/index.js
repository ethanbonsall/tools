import { assess, fetchListing } from "../../../lib/swelist.ts";
import { employerGuard, newsKey } from "../../../lib/dailyDiscovery.ts";

const finish = (status) =>
  new Response(null, { status, headers: { "Cache-Control": "no-store" } });
async function storage(path, body, anonymous = false) {
  const key = Deno.env.get(
    anonymous ? "SUPABASE_ANON_KEY" : "SUPABASE_SERVICE_ROLE_KEY",
  );
  const response = await fetch(
    Deno.env.get("SUPABASE_URL") + "/rest/v1/" + path,
    {
      method: body ? "POST" : "GET",
      redirect: "error",
      signal: AbortSignal.timeout(10000),
      headers: {
        apikey: key,
        Authorization: "Bearer " + key,
        "Content-Type": "application/json",
        Prefer: "resolution=ignore-duplicates,return=representation",
      },
      body: body ? JSON.stringify(body) : undefined,
    },
  );
  if (!response.ok) throw Error("Storage unavailable");
  return response.json();
}
Deno.serve(async (req) => {
  if (req.method !== "POST") return finish(405);
  if (Number(req.headers.get("content-length")) > 16000) return finish(413);
  try {
    const { key, jobs, received } = await req.json();
    if (typeof key !== "string" || !/^[a-f0-9-]{36}:[a-f0-9-]{72}$/.test(key))
      return finish(403);
    if (
      !Array.isArray(jobs) ||
      jobs.length > 6 ||
      !jobs.length ||
      !/^\d{4}-\d{2}-\d{2}$/.test(received) ||
      jobs.some(
        (j) =>
          !/^[a-f0-9-]{36}$/.test(j.id) ||
          typeof j.company !== "string" ||
          typeof j.role !== "string" ||
          j.role.length > 240 ||
          j.company.length > 240,
      )
    )
      return finish(400);
    if (
      (await storage(
        "rpc/ingest_career_mail",
        { p_key: key, p_events: null },
        true,
      )) !== true
    )
      return finish(403);
    const owner = key.slice(0, 36);
    const where = "user_id=eq." + owner;
    const [[profile], [guard], saved] = await Promise.all([
      storage(
        "career_profiles?" +
          where +
          "&select=skills,experiences,projects,education,targeting,qa_defaults",
      ),
      storage("career_discovery?" + where + "&select=employer_blocks"),
      storage(
        "career_swelist?" +
          where +
          "&select=listing_id&listing_id=in.(" +
          jobs.map((j) => j.id).join(",") +
          ")",
      ),
    ]);
    if (!profile || !guard) return finish(409);
    const prefs = profile.targeting;
    const blocked = employerGuard([
      ...guard.employer_blocks,
      ...(prefs.excludedCompanies ?? []),
    ]);
    const skills = [
      ...profile.skills.flatMap((g) => g.items),
      ...profile.experiences.flatMap((e) => e.tools ?? []),
      ...profile.projects.flatMap((p) => p.tools ?? []),
    ];
    const policy = {
      defense:
        profile.qa_defaults.find((q) => q.id === "screening-defense")
          ?.answer !== "No",
      graduated: profile.education.some(
        (e) => Date.parse(e.gradDate) <= Date.now(),
      ),
    };
    const rows = await Promise.all(
      jobs
        .filter((j) => !saved.some((s) => s.listing_id === j.id))
        .map(async (job) => {
          const listing = blocked(job) ? null : await fetchListing(job.id);
          const details =
            listing &&
            !blocked({ ...listing, description: listing.requirements })
              ? assess(
                  listing,
                  skills,
                  prefs.salaryMin ?? 0,
                  prefs.excludedKeywords ?? [],
                  policy,
                )
              : null;
          return {
            user_id: owner,
            listing_id: job.id,
            received,
            manual_keys: [
              ...new Set([
                newsKey(job.company, job.role),
                ...(listing ? [newsKey(listing.company, listing.role)] : []),
              ]),
            ],
            details,
          };
        }),
    );
    if (rows.length) await storage("career_swelist?select=listing_id", rows);
    return finish(204);
  } catch {
    return finish(503);
  }
});

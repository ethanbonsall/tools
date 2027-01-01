import {
  DAY,
  newsletterJobs,
  samePostingTitle,
  shortlist,
  type DiscoveryInput,
} from "./dailyDiscovery";
import {
  repos,
  fetchRepo,
  fetchBoard,
  type Repo,
  type Listing,
} from "./jobFeeds";
import {
  type BoardSource,
  type DiscoveredJob,
  normalizeProfile,
} from "./career";
import { compareJobs, type FitReview } from "./jobFit";
import { compactReviews } from "./scanReview";
import { resumeKey } from "./resumeAi";
import { jobText } from "./postingText";
import { fetchListing } from "./swelist";
import { isDefenseCompany } from "./defenseFilter.mjs";
const defaults: BoardSource[] = [
  { kind: "greenhouse", slug: "imc", label: "IMC" },
  { kind: "greenhouse", slug: "optiverus", label: "Optiver" },
  { kind: "greenhouse", slug: "affirm", label: "Affirm" },
  { kind: "greenhouse", slug: "stripe", label: "Stripe" },
  { kind: "lever", slug: "zoox", label: "Zoox" },
  { kind: "greenhouse", slug: "oscar", label: "Oscar Health" },
  { kind: "greenhouse", slug: "twochairs", label: "Two Chairs" },
  { kind: "greenhouse", slug: "flexport", label: "Flexport" },
  { kind: "greenhouse", slug: "sofi", label: "SoFi" },
  { kind: "greenhouse", slug: "chime", label: "Chime" },
  { kind: "greenhouse", slug: "point72", label: "Point72" },
  { kind: "greenhouse", slug: "novacredit", label: "Nova Credit" },
  { kind: "greenhouse", slug: "instacart", label: "Instacart" },
  { kind: "greenhouse", slug: "doordashusa", label: "DoorDash" },
  { kind: "greenhouse", slug: "sweetgreen", label: "Sweetgreen" },
  { kind: "greenhouse", slug: "rocketlab", label: "Rocket Lab" },
  { kind: "greenhouse", slug: "duolingo", label: "Duolingo" },
  { kind: "greenhouse", slug: "brex", label: "Brex" },
  { kind: "greenhouse", slug: "figma", label: "Figma" },
  { kind: "ashby", slug: "Notion" },
  { kind: "ashby", slug: "ramp", label: "Ramp" },
];

async function resolvePosting(job: DiscoveredJob) {
  if (job.description.trim().length >= 180) return { job, recovered: false };
  // Match the 12k limit on board feeds and Simplify so late qualifications survive.
  let postedAt = job.postedAt;
  const direct = await jobText(job, 12000, date => {
    if (Date.parse(date) < Date.parse(postedAt)) postedAt = new Date(date).toISOString();
  }).catch(() => "");
  if (direct.length >= 180)
    return { job: { ...job, postedAt, description: direct }, recovered: false };
  // Only use a public Simplify copy with the feed's original ID and matching identity.
  const id = job.externalId.match(/^Simplify:([a-f0-9-]{36})$/)?.[1];
  if (!id) return null;
  const listing = await fetchListing(id).catch(() => null);
  if (
    !listing ||
    !listing.entry ||
    listing.company !== job.company ||
    !samePostingTitle(job.role, listing)
  )
    return null;
  const description =
    (listing.description?.length ?? 0) >= 180
      ? listing.description!
      : listing.requirements;
  if (description.trim().length < 180) return null;
  return {
    job: {
      ...job,
      description,
      salaryMin: listing.min ?? job.salaryMin,
      salaryMax: listing.max ?? job.salaryMax,
    },
    recovered: true,
  };
}

export async function scan(
  input: DiscoveryInput,
  replay: DiscoveredJob[] = [],
) {
  const profile = normalizeProfile({
    ...input.profile,
    targeting: input.targeting,
  });
  const key = resumeKey(profile.user_id);
  if (!key) throw Error("Gemini unavailable");
  const deadline = Date.now() + 46000;
  const since = Date.parse(input.started) - 3 * DAY;
  const feeds = new Map<string, Promise<Listing[]>>();
  for (const repo of Object.keys(repos) as Repo[])
    feeds.set(repo, fetchRepo(repo, since));
  for (const board of [...defaults, ...(input.targeting.boards ?? [])]) {
    if (isDefenseCompany(board.slug) || isDefenseCompany(board.label)) continue;
    const key = board.kind + ":" + board.slug;
    if (!feeds.has(key)) feeds.set(key, fetchBoard(board, since));
  }
  const errors: string[] = [];
  const batches = await Promise.all(
    [...feeds].map(async ([key, task]) => {
      try {
        return (await task).filter((j) => Date.parse(j.postedAt) > since);
      } catch {
        errors.push(key);
        return [];
      }
    }),
  );

  const listings = batches.flat();
  const discovered =
    listings.length +
    newsletterJobs(input.newsletter ?? [], Date.parse(input.started)).length;
  const decisions: {
    externalId: string; company: string; role: string; stage: string;
    reason: string; review?: FitReview;
  }[] = [];
  function record(j: Listing, stage: string, reason: string, review?: FitReview) {
    decisions.push({
      externalId: j.externalId.slice(0, 240), company: j.company.slice(0, 180),
      role: j.role.slice(0, 180), stage, reason, review,
    });
  }
  const candidates = shortlist(listings, input, (j, reason) => record(j, "initial", reason));
  let recovered = 0;
  const assessed: string[] = [];
  // Repeat the hard filters after resolving links, including employer blocks in the description.
  const ready: DiscoveredJob[] = [];
  const waiting = candidates.slice();
  await Promise.all(
    Array.from({ length: 14 }, async () => {
      while (waiting.length && Date.now() < deadline - 23000) {
        const job = waiting.shift()!;
        const result = await resolvePosting(job);
        if (result) {
          ready.push(result.job);
          if (result.recovered) recovered++;
        } else record(job, "retrieval", "description_unavailable");
      }
    }),
  );
  for (const j of waiting) record(j, "retrieval", "time_limit");
  const fresh = ready.filter((job) => {
    const date = job.description.match(
      /\bPosting Start Date:\s*(\d{1,2})\/(\d{1,2})\/(\d{2}|\d{4})\b/i,
    );
    if (!date) return true;
    const posted = Date.UTC(
      Number(date[3]) + (date[3].length === 2 ? 2000 : 0),
      Number(date[1]) - 1,
      Number(date[2]),
    );
    if (posted < Date.parse(job.postedAt))
      job.postedAt = new Date(posted).toISOString();
    if (posted <= since) record(job, "description", "expired");
    return posted > since;
  });
  const eligible = shortlist(fresh, { ...input, newsletter: [] },
    (j, reason) => record(j, "description", reason));
  const retained = new Set(eligible.map((j) => j.externalId));
  const excluded = ready
    .filter((j) => !retained.has(j.externalId))
    .map((j) => j.externalId);
  const eligibleCount = eligible.length;
  // A replay may include expired listings. Only live feed records can enter
  // the queue or replace previous results, even if a replay scores 100.
  const reviews = new Map<string, FitReview>();
  const comparisons = [
    ...replay.filter((j) => !retained.has(j.externalId)),
    ...eligible,
  ];
  const work = comparisons.slice();
  const jobs: DiscoveredJob[] = [];
  let incomplete = waiting.length > 0;
  await Promise.all(
    Array.from({ length: 3 }, async () => {
      while (work.length && Date.now() < deadline - 2000) {
        // Each response must cover every listing within the 24s request
        // window. Keep full descriptions and limit the group size instead.
        const group = work.splice(0, 4);
        try {
          jobs.push(
            ...(
              await compareJobs(
                profile,
                group,
                key,
                Math.min(24000, deadline - Date.now()),
                reviews,
              )
            ).filter((j) => retained.has(j.externalId)),
          );
          assessed.push(
            ...group.map((j) => j.externalId).filter((id) => retained.has(id)),
          );
        } catch {
          incomplete = true;
          break;
        }
      }
    }),
  );
  if (incomplete || work.length) errors.push("Gemini comparison incomplete");
  for (const job of comparisons) {
    const review = reviews.get(job.externalId);
    record(job, retained.has(job.externalId) ? "gemini" : "replay",
      review?.reason ?? (work.includes(job) ? "time_limit" : "comparison_failed"), review);
  }
  jobs.sort(
    (a, b) =>
      b.fitScore - a.fitScore ||
      Number(b.fitReasons.includes("Preferred location")) -
        Number(a.fitReasons.includes("Preferred location")),
  );
  return {
    decisions,
    jobs,
    assessed: [...assessed, ...excluded],
    stats: {
      ...(replay.length ? { replay: compactReviews(replay, reviews) } : {}),
      discovered,
      candidates: candidates.length,
      read: ready.length,
      eligible: eligibleCount,
      evaluated: assessed.length,
      matched: jobs.length,
      recovered,
      unattempted: waiting.length,
    },
    errors,
    sources:
      (input.newsletter?.length ? 1 : 0) +
      feeds.size -
      errors.filter((e) => feeds.has(e)).length,
  };
}

import { DAY, shortlist, type DiscoveryInput } from "./dailyDiscovery";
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
import { compareJobs } from "./jobFit";
import { resumeKey } from "./resumeAi";
import { jobText } from "./postingText";
import { fetchListing } from "./swelist";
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

async function description(job: DiscoveredJob) {
  const id = job.url.match(
    /^https:\/\/simplify\.jobs\/p\/([a-f0-9-]{36})/,
  )?.[1];
  if (id) {
    const listing = await fetchListing(id);
    if (
      !listing ||
      listing.company !== job.company ||
      listing.role !== job.role ||
      !listing.entry
    )
      return "";
    return listing.requirements;
  }
  return job.description.length >= 180 ? job.description : jobText(job);
}

export async function scan(input: DiscoveryInput) {
  const profile = normalizeProfile(input.profile);
  const key = resumeKey(profile.user_id);
  if (!key) throw Error("Gemini unavailable");
  const deadline = Date.now() + 46000;
  const since = Date.parse(input.started) - 3 * DAY;
  const feeds = new Map<string, Promise<Listing[]>>();
  for (const repo of Object.keys(repos) as Repo[])
    feeds.set(repo, fetchRepo(repo, since));
  for (const board of [...defaults, ...(input.targeting.boards ?? [])]) {
    if (/palantir/i.test(board.slug)) continue;
    const key = board.kind + ":" + board.slug;
    if (!feeds.has(key)) feeds.set(key, fetchBoard(board,since));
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

  const candidates = shortlist(batches.flat(), input);
  // Repeat the hard filters after resolving links, including employer blocks in the description.
  const ready: DiscoveredJob[] = [];
  const waiting = candidates.slice();
  await Promise.all(
    Array.from({ length: 10 }, async () => {
      while (waiting.length && Date.now() < deadline - 19000) {
        const job = waiting.shift()!;
        const text = await description(job).catch(() => "");
        if (text.trim().length >= 180)
          ready.push({ ...job, description: text });
      }
    }),
  );
  const eligible = shortlist(ready, { ...input, newsletter: [] });
  const jobs: DiscoveredJob[] = [];
  let incomplete = waiting.length > 0;
  await Promise.all(
    Array.from({ length: 3 }, async () => {
      while (eligible.length && Date.now() < deadline - 2000) {
        const group = eligible.splice(0, 8);
        try {
          jobs.push(
            ...(await compareJobs(
              profile,
              group,
              key,
              Math.min(24000, deadline - Date.now()),
            )),
          );
        } catch {
          incomplete = true;
          break;
        }
      }
    }),
  );
  if (incomplete || eligible.length)
    errors.push("Gemini comparison incomplete");
  jobs.sort(
    (a, b) =>
      b.fitScore - a.fitScore ||
      Number(b.fitReasons.includes("Preferred location")) -
        Number(a.fitReasons.includes("Preferred location")),
  );
  return {
    jobs,
    errors,
    sources: (input.newsletter?.length ? 1 : 0) + feeds.size - errors.filter((e) => feeds.has(e)).length,
  };
}

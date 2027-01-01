import { allowedEmploymentType } from "./entryRules.mjs";
import type { DiscoveredJob } from "./career";

export function postingText(html: string, limit = 6000) {
  return html
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/<[^>]*>/g, " ")
    .replace(/&(?:nbsp|#160);/gi, " ")
    .replace(/&(?:#39|#x27|rsquo|lsquo|apos);/gi, "'")
    .replace(/&(?:ndash|mdash);/gi, "-")
    .replace(/&quot;/gi, '"')
    .replace(/https?:\/\/\S+|[\w.+-]+@[\w.-]+|\+?(?:\d[ .()-]*){10,}/gi, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, limit);
}
async function read(url: string, html = false) {
  const r = await fetch(url, {
    redirect: "error",
    signal: AbortSignal.timeout(6500),
    headers: { Accept: html ? "text/html" : "application/json" },
  });
  if (!r.ok || !r.body) throw Error("Posting unavailable");
  const reader = r.body.getReader(),
    decoder = new TextDecoder();
  let raw = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    raw += decoder.decode(value, { stream: true });
    if (raw.length > 1500000) {
      await reader.cancel();
      throw Error("Oversized posting");
    }
  }
  raw += decoder.decode();
  return html ? raw : JSON.parse(raw);
}
function titleMatches(title: string, role?: string) {
  const normalize = (s: string) => postingText(s).toLowerCase()
    .replace(/^new grad \d{4}:\s*/, "").replace(/[^a-z0-9]+/g, " ").trim();
  return !!title && (!role || normalize(title) === normalize(role));
}
async function retrieve(url: string, role?: string, published?: (date: string) => void) {
  let u = new URL(url);
  if (u.origin === "https://go.vansh.nyc" && /^\/[\w-]+$/.test(u.pathname)) {
    const res = await fetch(u.origin + u.pathname, {
      method: "HEAD",
      redirect: "manual",
      signal: AbortSignal.timeout(3000),
    });
    u = new URL(res.headers.get("location") ?? "");
  }
  if (u.protocol !== "https:" || u.port || u.username || u.password) return "";
  const path = u.pathname,
    host = u.hostname;
  let m;
  if (host === "recruit.hirebridge.com" && /^\/v3\/jobs\/jobdetails\.aspx$/i.test(path)) {
    const cid = u.searchParams.get("cid"), jid = u.searchParams.get("jid");
    if (!cid || !jid || !/^\d+$/.test(cid) || !/^\d+$/.test(jid)) return "";
    const html: string = await read(u.origin + path + "?cid=" + cid + "&jid=" + jid, true);
    const title = html.match(/id="[^"]*_jobtitle"[^>]*>([\s\S]*?)<\/span>/i)?.[1];
    if (!titleMatches(title || "", role)) return "";
    return Array.from(html.matchAll(/<section\b[^>]*id="[^"]*_html_(?:job|skill)desc"[^>]*>([\s\S]*?)<\/section>/gi),
      section => section[1]).join(" ");
  }
  if (/^[a-z0-9-]+\.prismhr-hire\.com$/.test(host) &&
      (m = path.match(/^\/job\/(\d+)(?:\/[\w-]+)?\/?$/))) {
    const html: string = await read(u.origin + "/job/" + m[1], true);
    for (const tag of html.matchAll(/<script\b[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) {
      let item;
      try { item = JSON.parse(tag[1]); } catch { continue; }
      if (item?.["@type"] === "JobPosting" && typeof item.description === "string" &&
          typeof item.title === "string" && titleMatches(item.title, role) &&
          (!item.url || new URL(item.url).pathname.split("/")[2] === m[1])) {
        if (typeof item.datePosted === "string" && /^\d{4}-\d\d-\d\dT.*(?:Z|[+-]\d\d:\d\d)$/.test(item.datePosted))
          published?.(item.datePosted);
        return item.description;
      }
    }
  }
  if (
    host === "jobs.ashbyhq.com" &&
    (m = path.match(/^\/([\w-]+)\/([a-f0-9-]{36})(?:\/application)?\/?$/i))
  ) {
    const id = m[2];
    const board = await read(
      "https://api.ashbyhq.com/posting-api/job-board/" + m[1],
    );
    const posting = board.jobs?.find((j: { id: string }) => j.id === id);
    return posting?.isListed && allowedEmploymentType(posting.employmentType)
      ? posting.descriptionPlain
      : "";
  }
  if (
    host === "jobs.smartrecruiters.com" &&
    (m = path.match(/^\/([\w-]+)\/(\d+)(?:-|$)/))
  ) {
    const a = (
      await read(
        "https://api.smartrecruiters.com/v1/companies/" +
          m[1] +
          "/postings/" +
          m[2],
      )
    ).jobAd.sections;
    return [a.jobDescription?.text, a.qualifications?.text].join(" ");
  }
  if (
    /^(?:job-boards|boards)\.greenhouse\.io$/.test(host) &&
    (m = path.match(/^\/([\w-]+)\/jobs\/(\d+)\/?$/))
  )
    return (
      await read(
        "https://boards-api.greenhouse.io/v1/boards/" + m[1] + "/jobs/" + m[2],
      )
    ).content;
  if (
    host === "jobs.lever.co" &&
    (m = path.match(/^\/([\w-]+)\/([\w-]+)(?:\/apply)?\/?$/))
  ) {
    const a = await read(
      "https://api.lever.co/v0/postings/" + m[1] + "/" + m[2],
    );
    return [
      a.descriptionPlain,
      ...(a.lists ?? []).map((l: { content: string }) => l.content),
    ].join(" ");
  }
  if (
    /^[a-z0-9-]+\.fa\.[a-z0-9]+\.oraclecloud\.com$/.test(host) &&
    (m = path.match(
      /^\/hcmUI\/CandidateExperience\/en\/sites\/([\w-]+)\/job\/(\d+)\/?$/,
    ))
  ) {
    const a = (
      await read(
        u.origin +
          "/hcmRestApi/resources/latest/recruitingCEJobRequisitionDetails?finder=ById;Id=" +
          m[2] +
          ",siteNumber=" +
          m[1] +
          "&onlyData=true",
      )
    ).items[0];
    if (String(a.Id) !== m[2]) return "";
    return [
      a.ExternalDescriptionStr,
      a.ExternalQualificationsStr,
      a.ExternalResponsibilitiesStr,
    ].join(" ");
  }
  if (
    host === "jobs.nvidia.com" &&
    (m = path.match(/^\/careers\/job\/(\d+)\/?$/))
  )
    return (
      await read(
        "https://jobs.nvidia.com/api/apply/v2/jobs/" +
          m[1] +
          "?domain=nvidia.com",
      )
    ).job_description;
  if (
    /^[a-z0-9-]+\.wd\d+\.myworkdayjobs\.com$/.test(host) &&
    (m = path.match(/^\/(?:en-US\/)?([\w-]+)(\/job\/[\w-]+\/[\w-]+)$/))
  )
    return (
      await read(
        u.origin + "/wday/cxs/" + host.split(".")[0] + "/" + m[1] + m[2],
      )
    ).jobPostingInfo.jobDescription;
  return "";
}
export async function jobText(
  job: Pick<DiscoveredJob, "url" | "description"> & { role?: string },
  limit = 6000,
  published?: (date: string) => void,
) {
  const existing = postingText(job.description, limit);
  if (existing.length >= 180) return existing;
  const text = postingText((await retrieve(job.url, job.role, published)) ?? "", limit);
  return text.length >= 180 ? text : "";
}

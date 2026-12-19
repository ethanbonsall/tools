import { createHash } from "node:crypto";
import type { CareerApplication } from "./career";

export function postingAddress(raw: string) {
  if (!raw) return "";
  const u = new URL(raw);
  if (u.protocol !== "https:" || u.port || u.username || u.password)
    throw Error("Invalid address");
  const path = u.pathname.replace(/\/$/, "");
  if (
    u.hostname === "jobs.lever.co" &&
    /^\/[\w-]+\/[a-f0-9-]{36}(\/apply)?$/i.test(path)
  )
    return u.origin + path.replace(/\/apply$/, "");
  if (
    ["boards.greenhouse.io", "job-boards.greenhouse.io"].includes(u.hostname) &&
    /^\/[\w-]+\/jobs\/\d+$/.test(path)
  )
    return "https://job-boards.greenhouse.io" + path;
  const id =
    u.hostname === "atoz.amazon.work" &&
    path.match(/^\/[a-z-]+\/jobs\/(?:applications|job)\/(\d+)(?:\/apply)?$/i);
  if (id) return u.origin + "/en-us/jobs/job/" + id[1];
  throw Error("Unsupported posting");
}

type RecordRow = Pick<
  CareerApplication,
  | "id"
  | "company"
  | "role"
  | "job_url"
  | "status"
  | "stage_history"
  | "applied_at"
  | "updated_at"
>;
const norm = (s: string) =>
  s
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
export function recordPlan(
  rows: RecordRow[],
  company: string,
  role: string,
  url: string,
  at: string,
) {
  const direct = rows.filter((row) => {
    try {
      return url && postingAddress(row.job_url) === url;
    } catch {
      return false;
    }
  });
  const matches = direct.length
    ? direct
    : rows.filter(
        (row) =>
          norm(row.company) === norm(company) &&
          norm(row.role) === norm(role) &&
          (!url || !row.job_url),
      );
  if (matches.length > 1) throw Error("Ambiguous record");
  const prior = matches[0];
  if (prior && (prior.applied_at || !["Saved", "Ready"].includes(prior.status)))
    return { mode: "existing" as const, status: prior.status };
  const changes = {
    status: "Applied",
    applied_at: at,
    last_activity_at: at,
    updated_at: at,
    stage_history: [
      ...(prior?.stage_history ?? []),
      { stage: "Applied", at, note: "Confirmed in Homebase sidebar" },
    ],
  };
  if (prior) return { mode: "update" as const, prior, changes };
  return {
    mode: "insert" as const,
    changes: {
      ...changes,
      company,
      role,
      job_url: url,
      source: "Homebase extension",
      external_job_id: createHash("sha256")
        .update(url || JSON.stringify([norm(company), norm(role)]))
        .digest("hex"),
    },
  };
}

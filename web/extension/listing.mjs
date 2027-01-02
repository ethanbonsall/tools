// Save only the public listing and its owner. Never persist answers or documents.
export function listingRecord(input) {
  const url = new URL(input.url);
  if (
    url.protocol !== "https:" ||
    url.username ||
    url.password ||
    !input.owner ||
    !input.company?.trim() ||
    !input.role?.trim()
  )
    throw Error("Invalid listing");
  return {
    owner: input.owner,
    company: input.company.trim().slice(0, 180),
    role: input.role.trim().slice(0, 180),
    description: String(input.description || "").slice(0, 6000),
    url: url.href,
    expires: Date.now() + 4 * 3600000,
  };
}

function identity(raw) {
  const u = new URL(raw);
  if (u.protocol !== "https:" || u.username || u.password) return "";
  const amazon =
    u.hostname === "atoz.amazon.work" &&
    u.pathname.match(
      /^\/[a-z-]+\/jobs\/(?:applications|job)\/(\d+)(?:\/apply)?\/?$/i,
    );
  if (amazon) return "amazon:" + amazon[1];
  // Hirebridge opens its application in a popup under a different path.
  if (u.hostname === "recruit.hirebridge.com" &&
      /^\/v3\/(?:jobs\/jobdetails|applicationv2\/jobapplylogin)\.aspx$/i.test(u.pathname)) {
    const cid = u.searchParams.get("cid"), jid = u.searchParams.get("jid");
    return /^\d+$/.test(cid) && /^\d+$/.test(jid) ? "hirebridge:" + cid + ":" + jid : "";
  }
  if (u.hostname.endsWith(".prismhr-hire.com")) {
    const id = u.pathname.match(/^\/job\/(\d+)(?:\/|$)/)?.[1];
    if (id) return u.origin + "/job/" + id;
  }
  const origin = u.origin.replace(
    /^https:\/\/boards\.greenhouse\.io$/,
    "https://job-boards.greenhouse.io",
  );
  const path = u.pathname
    .replace(/\/(?:apply|application|apply-now)\/?$/i, "")
    .replace(/\/$/, "");
  // Workday keeps the location and requisition slug before /apply/autofillCV,
  // /apply/manually, etc. Retain the tenant, full job path and ID parameters.
  const workday = /(^|\.)(?:myworkdayjobs|myworkdaysite)\.com$/i.test(u.hostname);
  const listingPath = workday
    ? path.replace(/(\/job\/(?:[^/]+\/)*[^/]*\d[^/]*)\/apply\/.*$/i, "$1")
    : path;
  const jobPath = listingPath.replace(
    /(\/(?:job|jobs|requisitions)\/[a-z0-9_-]{4,})\/(?:apply|application|candidate|applynow)(?:\/.*)?$/i,
    "$1",
  );
  const ids = [...u.searchParams]
    .filter(([k]) =>
      /^(?:id|job_?id|job|jobkey|jobnumber|jobreqid|cid|ccid|req_?id|gh_jid|requisitionid|jid|positionid)$/i.test(
        k,
      ),
    )
    .sort();
  if (
    !ids.length &&
    (!path ||
      /^\/(?:jobs?|careers?|apply|application)$/i.test(path) ||
      /recruitment\.html$/i.test(path))
  )
    return "";
  return JSON.stringify([
    origin,
    jobPath,
    ids,
    u.hash.startsWith("#/") ? u.hash : "",
  ]);
}

export function sameListing(record, url, owner) {
  if (!record || record.owner !== owner || record.expires <= Date.now())
    return false;
  const key = identity(record.url);
  if (key && key === identity(url)) return true;
  const a = new URL(record.url),
    b = new URL(url);
  if (a.origin !== b.origin || b.protocol !== "https:") return false;
  const id = a.pathname.match(
    /\/(?:jobs?|requisitions)\/(?:[^/]+\/)?(\d{4,}|[a-f0-9-]{32,})\/?$/i,
  )?.[1];
  if (!id) return false;
  return (
    b.pathname.split("/").includes(id) &&
    /\/(?:apply|application|applynow|candidate)(?:\/|$)/i.test(b.pathname)
  );
}

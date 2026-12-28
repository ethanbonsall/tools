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
  const origin = u.origin.replace(
    /^https:\/\/boards\.greenhouse\.io$/,
    "https://job-boards.greenhouse.io",
  );
  const path = u.pathname
    .replace(/\/(?:apply|application|apply-now)\/?$/i, "")
    .replace(/\/$/, "");
  const ids = [...u.searchParams]
    .filter(([k]) =>
      /^(?:id|job_?id|job|req_?id|gh_jid|requisitionid|jid|positionid)$/i.test(
        k,
      ),
    )
    .sort();
  if (
    !ids.length &&
    (!path || /^\/(?:jobs?|careers?|apply|application)$/i.test(path))
  )
    return "";
  return JSON.stringify([
    origin,
    path,
    ids,
    u.hash.startsWith("#/") ? u.hash : "",
  ]);
}

export function sameListing(record, url, owner) {
  if (!record || record.owner !== owner || record.expires <= Date.now())
    return false;
  const key = identity(record.url);
  return !!key && key === identity(url);
}

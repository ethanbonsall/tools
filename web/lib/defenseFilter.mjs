const DEFENSE_COMPANIES =
  /\b(?:rocket\s*lab(?:corp)?|fairwinds\s*technologies|mit\s*lincoln\s*laboratory|lockheed\s*martin|northrop\s*grumman|general\s*dynamics|gdit|gdms|gd\s+electric\s+boat|bath\s+iron\s+works|ingalls\s+shipbuilding|newport\s+news\s+shipbuilding|raytheon|rtx|booz\s*allen|leidos|saic|l3\s*harris|bae\s*systems|huntington\s*ingalls|\bhii\b|seacorp|anduril|shield\s*ai|palantir|caci|mantech|peraton|amentum|boeing\s+defen[cs]e|textron|aerovironment|elbit|leonardo\s+drs|thales|kratos|v2x|vectrus|dynetics|general\s+atomics|ga[\s-]asi|oddball|rebellion\s+defen[cs]e|epirus|helsing|saronic|havocai|castelion|mach\s+industries)\b/i;

// Match these only on employer identities. MITRE ATT&CK and Starlink
// frequently appear as tools or services in unrelated job descriptions.
const CONTRACTOR_BRANDS =
  /\b(?:space\s*x|space\s*exploration\s*technologies|starlink|starshield|mitre(?:\s*(?:corp(?:oration)?|engenuity))?|themitrecorporation)\b/i;
const DEFENSE_NAME_WORD = /\b(?:munitions|ordnance|armaments?)\b/i;

const DEFENSE_ROLE =
  /\b(?:ts\/sci|top[\s-]?secret|weapons?\s+systems?|combat\s+systems?|missile\s+defen[cs]e|submarine\s+warfare|swfts|aegis\s+(?:combat|weapons?|missile)|warfighter)\b/i;

const NEGATED_CLEARANCE =
  /\b(?:no|without|not\s+requiring|(?:does|do)\s+not\s+require)\s+(?:(?:a|an|active|current|existing|security|secret|top[- ]secret|dod|ts\/sci)\s+)*clearance\b|\b(?:(?:top[- ]secret|secret|ts\/sci|security)\s+)*clearance[\s:,-]+(?:is\s+)?(?:not\s+(?:required|needed)|none|n\/a)\b/gi;

// Only a conditional, generic future clearance gets a review flag. Named
// clearance levels, active credentials and other clauses remain independent.
const CONDITIONAL_CLEARANCE =
  /\b(?:ability to|able to|may need to|may be required to) (?:obtain|acquire)(?: and maintain)? (?:a |an )?(?:U\.?S\.? (?:citizen )?)?security clearance\s*,?\s*(?:if required|if needed|when required)\b/i;

/** @param {string} text */
export function conditionalClearance(text) {
  return CONDITIONAL_CLEARANCE.test(text);
}

const REQUIRED_CLEARANCE =
  /\b(?:active|current|existing|must\s+(?:hold|possess|have|obtain|be\s+able\s+to\s+obtain)|able\s+to\s+obtain|eligible\s+to\s+obtain|requires?|required)\b[^.?!\n]{0,35}\b(?:top[\s-]?secret|ts\/sci|secret\s+(?:security\s+)?clearance|security\s+clearance|dod\s+(?:secret|top[\s-]?secret|clearance)|sci\s+clearance|ci\s+poly(?:graph)?|fs\s+poly(?:graph)?)\b|\b(?:top[\s-]?secret|ts\/sci|secret\s+(?:security\s+)?clearance|security\s+clearance|dod\s+clearance|sci\s+clearance|ci\s+poly(?:graph)?|fs\s+poly(?:graph)?)\b[^.?!\n]{0,25}\b(?:is\s+)?(?:required|mandatory|needed)\b/i;

// Some federal programs waive active clearance but require interim eligibility.
const CLEARANCE_ELIGIBILITY =
  /\b(?:must|need(?:s)? to|require[sd]?|required to)\s+(?:be\s+)?(?:eligible for|able to obtain|qualify for|obtain)\s+(?:an?\s+)?(?:interim\s+(?:top\s+)?secret|(?:top\s+)?secret\s+clearance|TS\/SCI)\b/i;

const SELF_DEFENSE_PROGRAM =
  /\b(?:(?:is|are|as)\s+a\s+(?:leading\s+|premier\s+|major\s+|small\s+|growing\s+|federal\s+|global\s+|trusted\s+|proud\s+)?defen[cs]e\s+contractor|submarine\s+warfare|missile\s+defen[cs]e|weapons?\s+systems?|combat\s+systems?|swfts|aegis\s+(?:combat|weapons?|missile)|warfighter|navy\s+fleet\s+operations)\b/i;

function urlIdentity(raw) {
  try {
    const u = new URL(raw || "");
    const host = u.hostname.toLowerCase();
    // Job titles and tracking parameters are not employer identifiers.
    const [first, second] = u.pathname.split("/").filter(Boolean);
    if (host === "boards-api.greenhouse.io" && first === "v1" && second === "boards")
      return u.pathname.split("/")[3] || "";
    if (
      /(^|\.)(greenhouse\.io|lever\.co|ashbyhq\.com|smartrecruiters\.com)$/.test(
        host,
      )
    )
      return first === "embed" ? u.searchParams.get("for") || "" : first || "";
    if (host === "jobs.jobvite.com") return first || "";
    if (host === "apply.workable.com") return first || "";
    return host.replace(/-/g, " ");
  } catch {
    return "";
  }
}

/**
 * Returns true if a company name or board slug/label belongs to a known defense contractor.
 * Conservative by design: errs on the side of keeping non-defense companies.
 * @param {string | undefined | null} value
 * @returns {boolean}
 */
export function isDefenseCompany(value) {
  const text = String(value || "")
    .replace(/[_-]+/g, " ")
    .trim();
  if (!text) return false;
  return CONTRACTOR_BRANDS.test(text) || DEFENSE_COMPANIES.test(text) || DEFENSE_NAME_WORD.test(text);
}

/**
 * Returns true if a job posting is from a known defense contractor or requires
 * security clearance / explicit weapons-defense program work.
 * Conservative by design: errs on the side of keeping non-defense companies.
 * @param {{ company?: string, role?: string, url?: string, description?: string, requirements?: string }} job
 * @returns {boolean}
 */
export function isDefenseJob(job) {
  if (!job || typeof job !== "object") return false;
  if (isDefenseCompany(job.company)) return true;
  if (isDefenseCompany(urlIdentity(job.url))) return true;
  const role = String(job.role || "").replace(NEGATED_CLEARANCE, " ");
  if (role && DEFENSE_ROLE.test(role)) return true;
  const text = [role, job.description, job.requirements]
    .filter(Boolean)
    .join(". ");
  if (!text) return false;
  const scrubbed = text
    .replace(NEGATED_CLEARANCE, " ")
    .replace(new RegExp(CONDITIONAL_CLEARANCE, "gi"), " ");
  return (
    REQUIRED_CLEARANCE.test(scrubbed) ||
    CLEARANCE_ELIGIBILITY.test(scrubbed) ||
    SELF_DEFENSE_PROGRAM.test(scrubbed)
  );
}

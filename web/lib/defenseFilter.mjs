const DEFENSE_COMPANIES =
  /\b(?:lockheed\s*martin|northrop\s*grumman|general\s*dynamics|gdit|gdms|gd\s+electric\s+boat|bath\s+iron\s+works|ingalls\s+shipbuilding|newport\s+news\s+shipbuilding|raytheon|rtx|booz\s*allen|leidos|saic|l3\s*harris|bae\s*systems|huntington\s*ingalls|\bhii\b|seacorp|anduril|shield\s*ai|palantir|caci|mantech|parsons|kbr|peraton|amentum|boeing\s+defen[cs]e|textron|aerovironment|draper|mitre|aerospace\s+corp(?:oration)?|battelle|teledyne|elbit|leonardo\s+drs|thales|kratos|v2x|serco|vectrus|dynetics|general\s+atomics|ga-asi|curtiss-wright|oddball|rebellion\s+defen[cs]e|epirus|helsing|saronic|havocai|castelion|mach\s+industries|mit\s+lincoln\s+lab(?:oratory)?|johns\s+hopkins\s+(?:apl|applied\s+physics)|sandia\s+national|los\s+alamos\s+national|lawrence\s+livermore|oak\s+ridge\s+national|pacific\s+northwest\s+national|radiance\s+technologies|alutiiq|torch\s+technologies|novetta)\b/i;

const DEFENSE_NAME_WORD =
  /(?<!cyber\s)(?<!network\s)(?<!threat\s)\b(?:defen[cs]e|munitions|ordnance|armaments?)\b/i;

const DEFENSE_ROLE =
  /\b(?:cleared|ts\/sci|top[\s-]?secret|weapons?\s+systems?|combat\s+systems?|missile\s+defen[cs]e|submarine\s+warfare|swfts|aegis|warfighter)\b/i;

const NEGATED_CLEARANCE =
  /\b(?:no|not|without|none|n\/a|does\s+not\s+require|do\s+not\s+require|not\s+required)\b[^.?!\n]{0,30}\bclearance\b|\bclearance\b[^.?!\n]{0,20}\b(?:not\s+required|none|n\/a)\b/gi;

const REQUIRED_CLEARANCE =
  /(?:active|current|existing|must\s+(?:hold|possess|have|obtain|be\s+able\s+to\s+obtain)|able\s+to\s+obtain|eligible\s+(?:for|to\s+obtain)|requires?|required)\b[^.?!\n]{0,40}\b(?:top[\s-]?secret|ts\/sci|secret\s+(?:security\s+)?clearance|security\s+clearance|dod\s+(?:secret|top[\s-]?secret|clearance)|sci\s+clearance|polygraph|ci\s+poly|fs\s+poly)\b|\b(?:top[\s-]?secret|ts\/sci|secret\s+(?:security\s+)?clearance|security\s+clearance|dod\s+clearance|sci\s+clearance|ci\s+poly(?:graph)?|fs\s+poly(?:graph)?)\b[^.?!\n]{0,25}\b(?:is\s+)?(?:required|mandatory|needed|preferred|eligibility)\b/i;

const SELF_DEFENSE_PROGRAM =
  /\b(?:(?:is|are|as)\s+a\s+(?:leading\s+|premier\s+|major\s+|small\s+|growing\s+|federal\s+|global\s+|trusted\s+|proud\s+)?defen[cs]e\s+contractor|(?:our|this)\s+(?:defen[cs]e\s+programs?|classified\s+programs?|military\s+contracts?|weapons?\s+systems?|combat\s+systems?)|submarine\s+warfare|missile\s+defen[cs]e|weapons?\s+systems?|combat\s+systems?|swfts|aegis|warfighter|navy\s+fleet\s+operations|u\.?s\.?\s+navy\s+(?:fleet|tactical|weapons?|combat))\b/i;

function urlIdentity(raw) {
  const s = String(raw || "").trim();
  if (!s) return "";
  try {
    const u = new URL(s);
    return (u.hostname + " " + u.pathname).replace(/[_-]+/g, " ");
  } catch {
    return s.split(/[?#]/)[0].replace(/[_-]+/g, " ");
  }
}

/**
 * Returns true if a company name or board slug/label belongs to a known defense contractor.
 * @param {string | undefined | null} value
 * @returns {boolean}
 */
export function isDefenseCompany(value) {
  const text = String(value || "")
    .replace(/[_-]+/g, " ")
    .trim();
  if (!text) return false;
  return DEFENSE_COMPANIES.test(text) || DEFENSE_NAME_WORD.test(text);
}

/**
 * Returns true if a job posting is from a defense contractor or requires clearance / weapons-defense work.
 * Intentionally avoids matching generic veteran EEO footers, compliance acronyms (e.g. DoD IL5),
 * negated clearance text ("no security clearance required"), or mentions of past employers/customers.
 * @param {{ company?: string, role?: string, url?: string, description?: string, requirements?: string }} job
 * @returns {boolean}
 */
export function isDefenseJob(job) {
  if (!job || typeof job !== "object") return false;
  if (isDefenseCompany(job.company)) return true;
  if (DEFENSE_COMPANIES.test(urlIdentity(job.url))) return true;
  const role = String(job.role || "");
  if (role && DEFENSE_ROLE.test(role)) return true;
  const text = [role, job.description, job.requirements]
    .filter(Boolean)
    .join(" ");
  if (!text) return false;
  const scrubbed = text.replace(NEGATED_CLEARANCE, " ");
  return (
    REQUIRED_CLEARANCE.test(scrubbed) || SELF_DEFENSE_PROGRAM.test(scrubbed)
  );
}

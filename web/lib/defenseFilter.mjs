const DEFENSE_COMPANIES =
  /\b(?:lockheed\s*martin|northrop\s*grumman|general\s*dynamics|gdit|gdms|gd\s+electric\s+boat|bath\s+iron\s+works|ingalls\s+shipbuilding|newport\s+news\s+shipbuilding|raytheon|rtx|booz\s*allen|leidos|saic|l3\s*harris|bae\s*systems|huntington\s*ingalls|\bhii\b|seacorp|anduril|shield\s*ai|palantir|caci|mantech|parsons|kbr|peraton|amentum|boeing\s+defen[cs]e|textron|aerovironment|draper|mitre|aerospace\s+corp(?:oration)?|battelle|teledyne|elbit|leonardo\s+drs|thales|kratos|v2x|serco|vectrus|dynetics|general\s+atomics|ga-asi|curtiss-wright|oddball|rebellion\s+defen[cs]e|epirus|helsing|saronic|havocai|castelion|mach\s+industries|mit\s+lincoln\s+lab(?:oratory)?|johns\s+hopkins\s+(?:apl|applied\s+physics)|sandia\s+national|los\s+alamos\s+national|lawrence\s+livermore|oak\s+ridge\s+national|pacific\s+northwest\s+national|radiance\s+technologies|alutiiq|torch\s+technologies|novetta)\b/i;

const DEFENSE_NAME_WORD = /\b(?:defen[cs]e|munitions|ordnance|armaments?)\b/i;

const DEFENSE_TEXT =
  /\b(?:(?:active\s+)?(?:top[\s-]?secret|ts\/sci|secret\s+(?:security\s+)?clearance|security\s+clearance|dod\s+(?:secret|top[\s-]?secret|clearance)|sci\s+clearance|polygraph|fsp|ci\s+poly)|(?:ability|eligible|must\s+be\s+able)\s+to\s+obtain\s+(?:a\s+|an\s+)?(?:secret|top[\s-]?secret|security|dod|ts\/sci)\s+clearance|clearance\s+(?:is\s+)?(?:required|mandatory|preferred|needed)|defen[cs]e\s+(?:contractor|company|firm|sector|industry|programs?|systems?|solutions?|tech(?:nology)?|contracts?)|department\s+of\s+defen[cs]e|dod|u\.?s\.?\s+navy|navy\s+(?:fleet|tactical|systems?|programs?|contracts?)|u\.?s\.?\s+army|u\.?s\.?\s+air\s+force|air\s+force\s+research|space\s+force|marine\s+corps|pentagon|darpa|diu|swfts|aegis|naval\s+surface|submarine\s+warfare|missile\s+defen[cs]e|weapons?\s+systems?|combat\s+systems?|tactical\s+(?:data|systems?|networks?)|classified\s+(?:programs?|environments?|networks?|data|systems?)|military\s+(?:systems?|contracts?|operations?|applications?|platforms?)|warfighter|govcon|cleared\s+(?:work|environment|engineer|developer|role|personnel))\b/i;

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
 * Returns true if a job posting is from a defense contractor or involves defense/military/clearance work.
 * @param {{ company?: string, role?: string, url?: string, description?: string, requirements?: string }} job
 * @returns {boolean}
 */
export function isDefenseJob(job) {
  if (!job || typeof job !== "object") return false;
  if (isDefenseCompany(job.company)) return true;
  const url = String(job.url || "").replace(/[_-]+/g, " ");
  if (DEFENSE_COMPANIES.test(url)) return true;
  const body = [job.role, job.description, job.requirements]
    .filter(Boolean)
    .join(" ");
  if (!body) return false;
  return DEFENSE_COMPANIES.test(body) || DEFENSE_TEXT.test(body);
}

const software =
  /\b(?:ui[/ -]ux (?:developer|engineer)|(?:ui|ux) developer|website (?:designer\/)?developer|junior engineer|research engineer|software|swe|sde|full[ -]?stack|back[ -]?end|front[ -]?end|(?:web|applications?|java|python|systems?|mobile|\.net) developer|programmer analyst|ios engineer|android engineer|platform engineer|cloud engineer|devops|site reliability)\b/i;
const data =
  /\b(?:data (?:science|scientist|engineer(?:ing)?|analy\w*|developer)|machine learning|ml|ai|artificial intelligence|analytics|business intelligence|bi analyst|applied scientist|quantitative (?:developer|analyst))\b/i;
const senior =
  /\b(?:sr|senior|mid(?:dle)?(?:[- ]level)?|intermediate|experienced|expert|ii|[2-9]|v|lead|staff|principal|director|manager|head of|architect|iii|iv|intern(?:ship)?|co[- ]?op|ph\.?d|contract(?:or)?|fellowship)\b/i;

// Level I is a valid option even when the employer advertises several levels.
const levels =
  /\b(?:1|I)(?:\s*(?:,\s*(?:or\s+)?|\/|[-–—]|or\s+|to\s+)(?:[2-9]|II|III|IV|V)\b)+/gi;

// A missing description defers the analyst decision until after retrieval.
// Once text is available require both a technical tool and actual data work.
const analyst = /\b(?:business(?: systems)?|insights?|product|operations|reporting|research|decision support|systems?) analysts?\b/i;
const analyticsTool = /\b(?:sql|python|snowflake|power\s*bi|tableau|pandas|dbt|bigquery|sas|r programming)\b/i;
const analyticsWork = /\b(?:dashboards?|quer(?:y|ies)|etl|data (?:models?|modeling|analysis|visualization|pipelines?|warehouse|validation)|statistical analysis|predictive modeling|a\/b testing|bi reports?)\b/i;
/** @param {string} role @param {string} [focus] @param {string} [description] */
export function targetTitle(role, focus = "both", description = "") {
  const rank = role
    .replace(/\bmembers? of (?:the )?technical staff\b/gi, "")
    .replace(levels, "I");
  return (
    !explicitlyPartTime(role, "") &&
    !senior.test(rank) &&
    !/\b(?:tutor|trainer|annotator|annotation|sales|marketing|recruiter|technician|resident)\b/i.test(
      role,
    ) &&
    ((focus !== "software" && (data.test(role) ||
      (analyst.test(role) && (!description.trim() ||
        (analyticsTool.test(description) && analyticsWork.test(description)))))) ||
      (focus !== "data" && software.test(role)))
  );
}

// Preserve a later mandatory section even when the employer lists preferences first.
/** @param {string} text */
export function requiredText(text) {
  return text.replace(
    /\b(?:additional or preferred qualifications|preferred qualifications|preferred skills(?: and experience)?|nice to have)\b[\s\S]*?(?=\b(?:(?:additional |minimum )?required (?:qualifications|experience|skills?)|minimum (?:qualifications|requirements)|mandatory skills|must have|basic qualifications|clearance requirements|requirements(?=:)|you must|applicants must|candidates must|must possess|must hold)\b|$)/gi,
    " ",
  );
}

// Keep only the degree path for the numeric experience check. A separate
// required minimum elsewhere still applies.
/** @param {string} text */
export function withoutEducationSubstitution(text) {
  return text.replace(
    /\b(?:\d+|one|two|three|four|five)\+?\s+years?\s+(?:of\s+)?(?:[\w-]+\s+){0,4}experience\b[^.!?;•\n]{0,70}?\b(?:in lieu of|for)\s+(?:each|every)\s+(?:missing\s+)?year of (?:formal )?education\b/gi,
    "education substitution",
  );
}

// Defer ambiguous alternatives, preferences and company history to the comparison.
// Only screen out a clear mandatory minimum before that step.
const years =
  /\b(?:[3-9]|[1-9]\d|three|four|five|six|seven|eight|nine|ten)\s*(?:\+|[-–—]\s*\d+|to\s+\d+|or more)?\s*[- ]?(?:years?|yrs?)\b/gi;
const doctorate =
  /\b(?:ph\.?d\.?|doctorate|doctoral degree)\s+(?:is )?(?:mandatory|required)|\brequires? (?:an? )?(?:ph\.?d|doctorate)|\b(?:required education|minimum (?:education|qualifications?)(?:\s+education)?)[:\s]+(?:a )?(?:ph\.?d|doctorate|doctoral degree)\b/i;

/** @param {string} role @param {string} description */
export function exceedsEntryRequirements(role, description) {
  const multipleLevels = !!role.match(levels);
  const text = withoutEducationSubstitution(requiredText(description)).replace(
    /\b(?:[012]|zero|one|two)\s*(?:-|–|—|to)\s*\d+\b/gi,
    "2",
  );
  if (
    !multipleLevels &&
    /\b(?:range of year experience[- ]min year|minimum years of experience)\s*[:=-]?\s*(?:[3-9]|\d{2,})\b/i.test(
      text,
    )
  )
    return true;
  for (const clause of text.split(/[!?•;\n]|\.(?=\s|$)/)) {
    if (
      /\b(?:preferred|nice to have|a plus|optional|not required|or equivalent|or alternatively)\b/i.test(
        clause,
      )
    )
      continue;
    if (
      doctorate.test(clause) &&
      /\b(?:or|and\/or)\s+(?:an?\s+)?(?:bachelor|master|BS|MS|Ph\.?D)|\b(?:bachelor|master|BS|MS)\b.*\bor\b/i.test(
        clause,
      )
    )
      continue;
    if (doctorate.test(clause)) return true;
    if (multipleLevels) continue;
    for (const m of clause.matchAll(years)) {
      const before = clause.slice(0, m.index).trim();
      const after = clause.slice(m.index + m[0].length).trim();
      if (
        /\bor\s*(?:(?:a\s+)?minimum(?: of)?|at least)?$/i.test(before) ||
        /\bor\s+(?:an?\s+)?(?:bachelor|master|BS|MS|Ph\.?D|[012]\b)/i.test(
          after,
        )
      )
        continue;
      if (
        /\b(?:minimum(?: of)?|at least|requires?|required|must have)[:\s]*$/i.test(
          before,
        ) ||
        /^(?:['’]?\s*(?:of )?(?:(?:professional|related|relevant|industry|work|software|development|engineering|hands-on|prior) )*(?:experience|required)\b)/i.test(
          after,
        ) ||
        (!before && (!after || /^in\b/i.test(after)))
      )
        return true;
    }
  }
  return false;
}

// The feed can omit education fields and still describe mandatory research output.
/** @param {string} description @param {string | null} proof @param {unknown} gap */
export function lacksResearchEvidence(description, proof, gap) {
  const required = description.split(
    /\b(?:preferred qualifications|preferred experience|nice to have|optional qualifications)\b/i,
  )[0];
  const needsPapers =
    /\b(?:experience (?:with |in )?(?:publishing|communicating research findings through publications)|(?:required|must have)[^.!?]{0,80}publications?|required top[- ]tier outlets)\b/i.test(
      required,
    );
  return (
    needsPapers &&
    ((proof !== null &&
      !/\b(?:published (?:a |an )?(?:research|paper|article|in |at )|publications?|peer.reviewed|conference papers?|co.authored)\b/i.test(
        proof,
      )) ||
      (typeof gap === "string" &&
        /\b(?:publications?|publishing|papers?)\b/i.test(gap)))
  );
}

const doctoralDegree =
  /\b(?:ph\.?\s?d|dphil|doctorate|doctoral degree|doctor of philosophy)\b/i;
const lowerDegree =
  /\b(?:bachelor|master|b\.?s|m\.?s|bsc|msc|undergraduate)\b/i;
const optional =
  /\b(?:preferred|nice to have|optional|a plus|not required|not necessary|future|plan to (?:attend|pursue))\b/i;

// A generic "equivalent experience" clause isn't evidence of equivalence.
// Only accept a documented qualification, never infer it from related tools.
/** @param {string} description @param {{education?: {degree?:string}[], experiences?:unknown[], projects?:unknown[]}} [bank] */
export function qualificationGap(description, bank = {}) {
  const required = (description || "").split(
    /\b(?:preferred qualifications|nice to have|ways to stand out|bonus qualifications|optional qualifications)\b/i,
  )[0];
  const degrees = (bank.education ?? []).map((e) => e.degree || "").join(" ");
  const proof = JSON.stringify([
    bank.experiences,
    bank.projects,
    bank.education,
  ]);
  for (const clause of required.split(/[•;\n]|[.!?](?=\s|$)/)) {
    if (optional.test(clause)) continue;
    if (
      doctoralDegree.test(clause) &&
      !lowerDegree.test(clause) &&
      /\b(?:must|require[ds]?|needed|mandatory|what (?:we|you) need|minimum qualifications|pursuing|completed|enrolled|recent ph\.?d|ph\.?d\.? (?:in|candidate|student|graduate))\b/i.test(
        clause,
      ) &&
      !doctoralDegree.test(degrees)
    ) {
      const equivalent = /equivalent (?:work |professional )?experience/i.test(
        clause,
      );
      if (
        !equivalent ||
        !/\b(?:doctoral[- ]level|ph\.?d\.?[- ]equivalent|postdoctoral) research\b/i.test(
          proof,
        )
      )
        return equivalent
          ? "Doctorate or documented equivalent experience missing"
          : "Required doctorate missing";
    }
  }
  return "";
}

// Silence about hours is not evidence of part-time work. Preserve separate
// exclusions for temporary, contract and internship listings.
/** @param {unknown} kind */
export function allowedEmploymentType(kind) {
  if (Array.isArray(kind))
    return !kind.length || kind.some(allowedEmploymentType);
  const value = String(kind ?? "")
    .replace(/[ _-]/g, "")
    .toLowerCase();
  if (/fulltime/.test(value)) return true;
  return !/parttime|internship|contract|temporary|seasonal|freelance|^pt$/.test(
    value,
  );
}

/** @param {string} role @param {string} description */
export function explicitlyPartTime(role, description) {
  if (
    /\bfull[- ]?time\s*(?:or|\/)\s*part[- ]?time|\bpart[- ]?time\s*(?:or|\/)\s*full[- ]?time/i.test(
      role,
    )
  )
    return false;
  if (/\bpart[- ]?time\b/i.test(role)) return true;
  const text = (description || "").replace(
    /\b(?:full[- ]?time\s*(?:or|and|\/)\s*part[- ]?time|part[- ]?time\s*(?:or|and|\/)\s*full[- ]?time|not (?:a )?part[- ]?time)\b/gi,
    "",
  );
  return /\b(?:employment type|job type|work schedule|time type|schedule|hours|position type|this (?:position|job|role) is)\s*[:–-]?\s*(?:a\s+)?part[- ]?time\b|\bpart[- ]?time (?:position|role|job|only)\b/i.test(
    text,
  );
}

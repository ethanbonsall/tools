export const CAREER_STATUSES = [
  "Saved",
  "Ready",
  "Applied",
  "Assessment",
  "Interview",
  "Offer",
  "Accepted",
  "Rejected",
  "Withdrawn",
  "Position closed",
  "No response",
] as const;

export type CareerStatus = (typeof CAREER_STATUSES)[number];

export type CareerLink = {
  id: string;
  label: string;
  url: string;
};

export type ExperienceItem = {
  kind?: "work" | "leadership";
  id: string;
  company: string;
  role: string;
  location: string;
  startDate: string;
  endDate: string;
  current: boolean;
  bullets: string[];
  tools: string[];
  metrics: string;
};

export type ProjectItem = {
  id: string;
  name: string;
  role: string;
  url: string;
  dates: string;
  bullets: string[];
  tools: string[];
};

export type EducationItem = {
  id: string;
  school: string;
  degree: string;
  field: string;
  gradDate: string;
  gpa: string;
  highlights: string[];
};

export type SkillGroup = {
  id: string;
  category: string;
  items: string[];
};

export type CertificationItem = {
  id: string;
  name: string;
  issuer: string;
  date: string;
};

export type QaItem = {
  id: string;
  question: string;
  answer: string;
  choices?: string[];
  multiple?: boolean;
  required?: boolean;
};

export type BoardSource = {
  kind: "greenhouse" | "lever" | "ashby";
  slug: string;
  label?: string;
};

export type TargetingPrefs = {
  targetTitles: string[];
  salaryMin: number | null;
  salaryMax: number | null;
  currency: string;
  locations: string[];
  remotePref: "any" | "remote" | "hybrid" | "onsite";
  experienceLevel: string;
  excludedCompanies: string[];
  excludedKeywords: string[];
  boards: BoardSource[];
  dismissedJobs?: string[];
};

export type CareerProfile = {
  user_id: string;
  full_name: string;
  email: string;
  phone: string;
  location: string;
  headline: string;
  summary: string;
  links: CareerLink[];
  experiences: ExperienceItem[];
  projects: ProjectItem[];
  education: EducationItem[];
  skills: SkillGroup[];
  certifications: CertificationItem[];
  qa_defaults: QaItem[];
  targeting: TargetingPrefs;
  updated_at?: string;
};

export type StageEvent = {
  postedAt?: string;
  stage: CareerStatus;
  at: string;
  note?: string;
};

export type TailoredExperience = {
  kind?: ExperienceItem["kind"];
  tools?: string[];
  sourceId: string;
  company: string;
  role: string;
  location: string;
  dates: string;
  bullets: string[];
};

export type TailoredProject = {
  tools?: string[];
  sourceId: string;
  name: string;
  role: string;
  url: string;
  dates: string;
  bullets: string[];
};

export type ResumeSnapshot = {
  postingUrl?: string;
  screeningDrafts?: {id:string; question:string; answer:string}[];
  layoutVersion?: number;
  version: number;
  generatedAt: string;
  mode: "deterministic" | "gemini" | "posting";
  targetRole: string;
  targetCompany: string;
  summary: string;
  experiences: TailoredExperience[];
  projects: TailoredProject[];
  skills: { category: string; items: string[] }[];
  education: EducationItem[];
  certifications: CertificationItem[];
  matchedKeywords: string[];
  omittedExperiences: string[];
};

export type CareerApplication = {
  id: number;
  user_id: string;
  legacy_entry_id?: number | null;
  company: string;
  role: string;
  status: CareerStatus;
  source: string;
  external_job_id?: string | null;
  job_url: string;
  location: string;
  remote_type: string;
  salary_min: number | null;
  salary_max: number | null;
  salary_currency: string;
  job_description: string;
  fit_score: number | null;
  fit_reasons: string[];
  applied_at?: string | null;
  last_activity_at: string;
  stage_history: StageEvent[];
  resume_snapshot: ResumeSnapshot | null;
  cover_letter: string;
  qa_answers: QaItem[];
  notes: string;
  gmail_thread_id?: string | null;
  last_email_at?: string | null;
  created_at?: string;
  updated_at?: string;
};

export type DiscoveredJob = {
  externalId: string;
  source: "Greenhouse" | "Lever" | "Ashby" | "Simplify" | "New Grad 2027";
  company: string;
  role: string;
  location: string;
  remoteType: string;
  salaryMin: number | null;
  salaryMax: number | null;
  salaryCurrency: string;
  url: string;
  description: string;
  postedAt: string;
  fitScore: number;
  fitReasons: string[];
  excluded: boolean;
};

export const DEFAULT_TARGETING: TargetingPrefs = {
  targetTitles: [],
  salaryMin: null,
  salaryMax: null,
  currency: "USD",
  locations: [],
  remotePref: "any",
  experienceLevel: "",
  excludedCompanies: [],
  excludedKeywords: [],
  boards: [],
  dismissedJobs: [],
};

export function emptyProfile(userId = ""): CareerProfile {
  return {
    user_id: userId,
    full_name: "",
    email: "",
    phone: "",
    location: "",
    headline: "",
    summary: "",
    links: [],
    experiences: [],
    projects: [],
    education: [],
    skills: [],
    certifications: [],
    qa_defaults: [],
    targeting: { ...DEFAULT_TARGETING },
  };
}

export function normalizeProfile(
  row: Partial<CareerProfile> | null | undefined,
  userId = "",
): CareerProfile {
  const base = emptyProfile(userId);
  if (!row) return base;
  const t: Partial<TargetingPrefs> =
    row.targeting && typeof row.targeting === "object" ? row.targeting : {};
  return {
    ...base,
    ...row,
    user_id: row.user_id || userId,
    links: Array.isArray(row.links) ? row.links : [],
    experiences: Array.isArray(row.experiences) ? row.experiences : [],
    projects: Array.isArray(row.projects) ? row.projects : [],
    education: Array.isArray(row.education) ? row.education : [],
    skills: Array.isArray(row.skills) ? row.skills : [],
    certifications: Array.isArray(row.certifications) ? row.certifications : [],
    qa_defaults: Array.isArray(row.qa_defaults) ? row.qa_defaults : [],
    targeting: {
      ...DEFAULT_TARGETING,
      ...t,
      targetTitles: Array.isArray(t.targetTitles) ? t.targetTitles : [],
      locations: Array.isArray(t.locations) ? t.locations : [],
      excludedCompanies: Array.isArray(t.excludedCompanies)
        ? t.excludedCompanies
        : [],
      excludedKeywords: Array.isArray(t.excludedKeywords)
        ? t.excludedKeywords
        : [],
      boards: Array.isArray(t.boards) ? t.boards : [],
      dismissedJobs: Array.isArray(t.dismissedJobs)
        ? t.dismissedJobs.filter((x): x is string => typeof x === "string").slice(-500)
        : [],
    },
  };
}

export function jobDismissKey(job: Pick<DiscoveredJob, "externalId" | "company" | "role" | "url">): string {
  return (
    job.externalId ||
    [job.company, job.role, job.url].map((v) => (v || "").trim().toLowerCase()).join("|")
  );
}

const STOP_WORDS = new Set([
  "the",
  "and",
  "for",
  "with",
  "that",
  "this",
  "from",
  "your",
  "you",
  "our",
  "are",
  "will",
  "have",
  "has",
  "had",
  "can",
  "able",
  "work",
  "working",
  "team",
  "teams",
  "role",
  "about",
  "into",
  "over",
  "such",
  "more",
  "than",
  "who",
  "what",
  "when",
  "where",
  "all",
  "any",
  "not",
  "but",
  "use",
  "using",
  "used",
  "experience",
  "years",
  "year",
  "strong",
  "skills",
  "preferred",
  "required",
  "including",
  "build",
  "building",
  "develop",
  "development",
]);

export function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9+#./-]+/g, " ")
    .split(/\s+/)
    .map((w) => w.replace(/^[.-]+|[.-]+$/g, ""))
    .filter((w) => w.length >= 2 && !STOP_WORDS.has(w));
}

export function extractKeywords(text: string, limit = 30): string[] {
  const counts = new Map<string, number>();
  for (const token of tokenize(text)) {
    counts.set(token, (counts.get(token) ?? 0) + 1);
  }
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, limit)
    .map(([word]) => word);
}

export function scoreJobFit(
  job: {
    company: string;
    role: string;
    location?: string;
    remoteType?: string;
    salaryMin?: number | null;
    salaryMax?: number | null;
    description?: string;
  },
  profile: CareerProfile,
): { score: number; reasons: string[]; excluded: boolean } {
  const targeting = profile.targeting;
  const companyLower = job.company.toLowerCase();
  const textLower = `${job.role} ${job.description ?? ""}`.toLowerCase();

  const excludedCo = targeting.excludedCompanies.find(
    (c) => c.trim() && companyLower.includes(c.trim().toLowerCase()),
  );
  if (excludedCo) {
    return {
      score: 0,
      reasons: [`Excluded company: ${excludedCo}`],
      excluded: true,
    };
  }
  const excludedKw = targeting.excludedKeywords.find(
    (kw) => kw.trim() && textLower.includes(kw.trim().toLowerCase()),
  );
  if (excludedKw) {
    return {
      score: 0,
      reasons: [`Excluded keyword: ${excludedKw}`],
      excluded: true,
    };
  }

  let points = 0;
  const reasons: string[] = [];

  // 1. Title alignment (up to 28 pts)
  const roleTokens = new Set(tokenize(job.role));
  if (targeting.targetTitles.length > 0) {
    let bestOverlap = 0;
    let bestTitle = "";
    for (const target of targeting.targetTitles) {
      const targetTokens = tokenize(target);
      if (!targetTokens.length) continue;
      const hits = targetTokens.filter((t) => roleTokens.has(t)).length;
      const ratio = hits / targetTokens.length;
      if (ratio > bestOverlap) {
        bestOverlap = ratio;
        bestTitle = target;
      }
    }
    const titlePts = Math.round(bestOverlap * 28);
    points += titlePts;
    if (titlePts >= 14 && bestTitle) reasons.push(`Title matches "${bestTitle}"`);
  } else if (profile.headline) {
    const headTokens = tokenize(profile.headline);
    const hits = headTokens.filter((t) => roleTokens.has(t)).length;
    const titlePts = headTokens.length
      ? Math.round((hits / headTokens.length) * 20)
      : 10;
    points += titlePts;
  } else {
    points += 14;
  }

  // 2. Skill & Experience overlap (up to 47 pts)
  const bankSkills = [
    ...profile.skills.flatMap((g) => g.items),
    ...profile.experiences.flatMap((e) => e.tools),
    ...profile.projects.flatMap((p) => p.tools),
  ]
    .map((s) => s.trim())
    .filter(Boolean);
  const uniqueSkills = [...new Set(bankSkills.map((s) => s.toLowerCase()))];

  const jdTokens = new Set(tokenize(`${job.role} ${job.description ?? ""}`));
  if (uniqueSkills.length > 0 && jdTokens.size > 0) {
    const matched = uniqueSkills.filter(
      (sk) => textLower.includes(sk) || jdTokens.has(sk),
    );
    const coverage = Math.min(1, matched.length / Math.min(8, uniqueSkills.length));
    points += Math.round(coverage * 47);
    if (matched.length > 0) {
      reasons.push(
        `${matched.length} skill match${matched.length === 1 ? "" : "es"} (${matched.slice(0, 4).join(", ")})`,
      );
    }
  } else {
    // Fallback token overlap against all experience bullets
    const bankTokens = new Set(
      tokenize(
        [
          profile.summary,
          ...profile.experiences.flatMap((e) => [e.role, ...e.bullets]),
          ...profile.projects.flatMap((p) => [p.name, ...p.bullets]),
        ].join(" "),
      ),
    );
    const jdList = [...jdTokens];
    const hits = jdList.filter((t) => bankTokens.has(t)).length;
    const ratio = jdList.length ? Math.min(1, hits / Math.min(12, jdList.length)) : 0.4;
    points += Math.round(ratio * 42);
  }

  // 3. Location / Remote alignment (up to 15 pts)
  const locText = `${job.location ?? ""} ${job.remoteType ?? ""}`.toLowerCase();
  const isRemoteJob = locText.includes("remote");
  if (targeting.remotePref === "remote") {
    if (isRemoteJob) {
      points += 15;
      reasons.push("Remote match");
    }
  } else if (targeting.locations.length > 0) {
    const locHit = targeting.locations.find(
      (l) => l.trim() && locText.includes(l.trim().toLowerCase()),
    );
    if (locHit || isRemoteJob) {
      points += 15;
      reasons.push(locHit ? `Location: ${locHit}` : "Remote available");
    }
  } else {
    points += 12;
  }

  // 4. Salary overlap (up to 10 pts)
  if (targeting.salaryMin !== null && (job.salaryMax || job.salaryMin)) {
    const maxPay = job.salaryMax ?? job.salaryMin ?? 0;
    if (maxPay >= targeting.salaryMin) {
      points += 10;
      reasons.push("Meets salary target");
    } else {
      reasons.push("Below target salary");
    }
  } else {
    points += 7;
  }

  return {
    score: Math.max(0, Math.min(100, points)),
    reasons,
    excluded: false,
  };
}

function formatDates(start: string, end: string, current: boolean) {
  if (!start && !end) return current ? "Present" : "";
  if (current) return `${start || "Start"} – Present`;
  if (start && end) return `${start} – ${end}`;
  return start || end;
}

export function buildTailoredResume(
  job: { company: string; role: string; description?: string },
  profile: CareerProfile,
  options?: { priorities?:string[]; maxRoles?: number; maxProjects?: number; maxBullets?: number; version?: number },
): ResumeSnapshot {
  const maxRoles = options?.maxRoles ?? 4;
  const maxProjects = options?.maxProjects ?? 3;
  const maxBullets = options?.maxBullets ?? 6;
  const jdKeywords = extractKeywords(`${job.role} ${job.description ?? ""}`, 35);
  const jdSet = new Set(jdKeywords);
  const priorities = new Set((options?.priorities ?? []).flatMap(tokenize));

  const scoreText = (text: string) => {
    const tokens = tokenize(text);
    let hits = 0;
    for (const t of tokens) {
      if (jdSet.has(t)) hits++;
      if (priorities.has(t)) hits+=3;
    }
    return hits;
  };

  // Rank experiences while preserving grounded data strictly from profile
  const rankedExp = profile.experiences.map((exp, idx) => {
    const combined = `${exp.role} ${exp.company} ${exp.tools.join(" ")} ${exp.bullets.join(" ")} ${exp.metrics}`;
    return {
      exp,
      idx,
      relevance: scoreText(combined) + (exp.current ? 1 : 0),
    };
  });

  const sortedExp = rankedExp
    .slice()
    .sort((a, b) => b.relevance - a.relevance || a.idx - b.idx);
  const selectedExp = sortedExp.slice(0, maxRoles);
  const omittedExperiences = sortedExp
    .slice(maxRoles)
    .map((x) => `${x.exp.role} at ${x.exp.company}`);

  const experiences: TailoredExperience[] = selectedExp.map(({ exp }) => {
    const scoredBullets = exp.bullets
      .map((b, i) => ({ b, i, pts: scoreText(b) }))
      .sort((a, b) => b.pts - a.pts || a.i - b.i)
      .slice(0, maxBullets)
      .map((item) => item.b);
    return {
      sourceId: exp.id,
      kind: exp.kind,
      tools: exp.tools,
      company: exp.company,
      role: exp.role,
      location: exp.location,
      dates: formatDates(exp.startDate, exp.endDate, exp.current),
      bullets: scoredBullets,
    };
  });

  const rankedProj = profile.projects
    .map((proj, idx) => ({
      proj,
      idx,
      relevance: scoreText(`${proj.name} ${proj.tools.join(" ")} ${proj.bullets.join(" ")}`),
    }))
    .sort((a, b) => b.relevance - a.relevance || a.idx - b.idx)
    .slice(0, maxProjects);

  const projects: TailoredProject[] = rankedProj.map(({ proj }) => ({
    sourceId: proj.id,
    tools: proj.tools,
    name: proj.name,
    role: proj.role,
    url: proj.url,
    dates: proj.dates,
    bullets: proj.bullets
      .map((b, i) => ({ b, i, pts: scoreText(b) }))
      .sort((a, b) => b.pts - a.pts || a.i - b.i)
      .slice(0, maxBullets)
      .map((item) => item.b),
  }));

  const skills = profile.skills
    .map((group) => ({
      category: group.category,
      items: group.items
        .slice()
        .sort((a, b) => scoreText(b) - scoreText(a)),
    }))
    .filter((g) => g.items.length > 0);

  const matchedText = [
    profile.summary,
    ...experiences.flatMap((e) => [e.role,...(e.tools??[]), ...e.bullets]),
    ...projects.flatMap((p) => [p.name,...(p.tools??[]), ...p.bullets]),
    ...skills.flatMap((s) => s.items),
  ]
    .join(" ")
    .toLowerCase();

  const matchedKeywords = jdKeywords.filter((kw) => matchedText.includes(kw));

  return {
    version: options?.version ?? 1,
    generatedAt: new Date().toISOString(),
    mode: "deterministic",
    targetRole: job.role,
    targetCompany: job.company,
    summary: profile.summary,
    experiences,
    projects,
    skills,
    education: profile.education,
    certifications: profile.certifications,
    matchedKeywords: matchedKeywords.slice(0, 14),
    omittedExperiences,
  };
}

export function transitionStatus(
  app: CareerApplication,
  nextStatus: CareerStatus,
  at = new Date().toISOString(),
  note?: string,
): CareerApplication {
  const history = [...(app.stage_history ?? [])];
  if (app.status !== nextStatus || history.length === 0) {
    history.push({ stage: nextStatus, at, ...(note ? { note } : {}) });
  }
  const isAppliedOrLater = (
    ["Applied", "Assessment", "Interview", "Offer"] as CareerStatus[]
  ).includes(nextStatus);
  return {
    ...app,
    status: nextStatus,
    applied_at:
      app.applied_at ?? (isAppliedOrLater && !isReturnOffer(app) ? at : null),
    last_activity_at: at,
    stage_history: history,
  };
}

export type FunnelSummary = {
  totalTracked: number;
  totalSubmitted: number;
  noResponse: number;
  assessment: number;
  interview: number;
  offer: number;
  rejected: number;
  withdrawn: number;
  closed: number;
  responseRate: number;
  interviewRate: number;
  offerRate: number;
};

export function isReturnOffer(app: Pick<CareerApplication, "source">) {
  return app.source.trim().toLowerCase() === "return offer";
}

export function isSubmitted(app: CareerApplication) {
  return !isReturnOffer(app) && (Boolean(app.applied_at) ||
    [app.status, ...(app.stage_history ?? []).map(h => h.stage)]
      .some(stage => stage !== "Saved" && stage !== "Ready"));
}

export type CareerPath = { source: "Submitted" | "Return offer"; steps: CareerStatus[]; outcome: CareerStatus; count: number };

// Screening includes both coding assessments and first interviews. Group these
// for the chart only, preserving the original milestones in the application.
export function careerPaths(apps: readonly CareerApplication[]): CareerPath[] {
  const paths = new Map<string, CareerPath>();
  for (const app of apps) {
    const returning = isReturnOffer(app);
    if (!returning && !isSubmitted(app)) continue;
    const source = returning ? "Return offer" : "Submitted";
    const visited = new Set((app.stage_history ?? []).map(h => h.stage));
    const steps: CareerStatus[] = [];
    if (!returning && app.status !== "Assessment" &&
        (visited.has("Interview") || visited.has("Assessment") || app.status === "Interview")) {
      steps.push("Assessment");
      if (visited.has("Interview") && app.status !== "Interview") steps.push("Interview");
    }
    if (!returning && visited.has("Offer") && app.status !== "Offer") steps.push("Offer");
    const key = [source, ...steps, app.status].join("/");
    const path = paths.get(key) ?? { source, steps, outcome: app.status, count: 0 };
    path.count++;
    paths.set(key, path);
  }
  return [...paths.values()].sort((a,b) =>
    Number(a.source === "Return offer") - Number(b.source === "Return offer") ||
    a.steps.length - b.steps.length || b.count - a.count || a.outcome.localeCompare(b.outcome));
}

export function computeFunnel(apps: readonly CareerApplication[]): FunnelSummary {
  let totalSubmitted = 0;
  let noResponse = 0;
  let assessment = 0;
  let interview = 0;
  let offer = 0;
  let submittedOffers = 0;
  let rejected = 0;
  let withdrawn = 0;
  let closed = 0;

  for (const app of apps) {
    const visited = new Set<CareerStatus>([
      app.status,
      ...(app.stage_history ?? []).map((h) => h.stage),
    ]);
    if (visited.has("Offer") || visited.has("Accepted")) offer++;
    if (!isSubmitted(app)) continue;
    totalSubmitted++;
    if (visited.has("Offer") || visited.has("Accepted")) submittedOffers++;

    if (visited.has("Assessment")) assessment++;
    if (visited.has("Interview")) interview++;


    if (app.status === "Applied" || app.status === "No response") noResponse++;
    else if (app.status === "Position closed") closed++;
    else if (app.status === "Rejected") rejected++;
    else if (app.status === "Withdrawn") withdrawn++;
  }

  const responded = totalSubmitted - noResponse;
  return {
    totalTracked: apps.length,
    totalSubmitted,
    noResponse,
    assessment,
    interview,
    offer,
    rejected,
    withdrawn,
    closed,
    responseRate: totalSubmitted
      ? Math.round((responded / totalSubmitted) * 100)
      : 0,
    interviewRate: totalSubmitted
      ? Math.round((interview / totalSubmitted) * 100)
      : 0,
    offerRate: totalSubmitted ? Math.round((submittedOffers / totalSubmitted) * 100) : 0,
  };
}

export type ActivityPoint = {
  week: string;
  label: string;
  submitted: number;
  responses: number;
};

function startOfWeekISO(date: Date) {
  const d = new Date(date);
  d.setUTCHours(0, 0, 0, 0);
  d.setUTCDate(d.getUTCDate() - d.getUTCDay());
  return d.toISOString().slice(0, 10);
}

export function computeActivityTrend(
  apps: readonly CareerApplication[],
  weeks = 8,
  now = new Date(),
): ActivityPoint[] {
  const buckets = new Map<string, { submitted: number; responses: number }>();
  const currentWeek = new Date(startOfWeekISO(now) + "T00:00:00Z");

  for (let i = weeks - 1; i >= 0; i--) {
    const d = new Date(currentWeek);
    d.setUTCDate(d.getUTCDate() - i * 7);
    const key = d.toISOString().slice(0, 10);
    buckets.set(key, { submitted: 0, responses: 0 });
  }

  const responseStages = new Set<CareerStatus>([
    "Assessment",
    "Interview",
    "Offer",
    "Rejected",
    "Position closed",
  ]);

  for (const app of apps) {
    if (isReturnOffer(app)) continue;
    if (app.applied_at) {
      const wk = startOfWeekISO(new Date(app.applied_at));
      const b = buckets.get(wk);
      if (b) b.submitted++;
    }
    const firstResponse = (app.stage_history ?? []).find((e) =>
      responseStages.has(e.stage),
    );
    if (firstResponse) {
      const wk = startOfWeekISO(new Date(firstResponse.at));
      const b = buckets.get(wk);
      if (b) b.responses++;
    }
  }

  return [...buckets.entries()].map(([week, counts]) => ({
    week,
    label: new Date(week + "T12:00:00Z").toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
    }),
    ...counts,
  }));
}

export function formatSalary(
  min: number | null,
  max: number | null,
  currency = "USD",
) {
  if (min === null && max === null) return "";
  const fmt = (n: number) =>
    n >= 1000 ? `${currency === "USD" ? "$" : currency + " "}${Math.round(n / 1000)}k` : `${currency === "USD" ? "$" : currency + " "}${n}`;
  if (min !== null && max !== null && min !== max) return `${fmt(min)}–${fmt(max)}`;
  return fmt(min ?? max ?? 0);
}

export const CAREER_PROFILE_TITLE = "__career_profile__";
const PROFILE_PREFIX = "homebase:career:profile:1\n";
const APP_PREFIX = "homebase:career:app:1\n";

export function toLegacyCareerStage(
  status: CareerStatus,
): "Saved" | "Applied" | "Interview" | "Offer" | "Closed" {
  if (status === "Accepted") return "Offer";
  if (status === "Interview" || status === "Offer") return status;
  if (status === "Applied" || status === "Assessment") return "Applied";
  if (status === "Rejected" || status === "Withdrawn" || status === "Position closed" || status === "No response") return "Closed";
  return "Saved";
}

export function writeCareerProfileEntry(profile: CareerProfile) {
  return PROFILE_PREFIX + JSON.stringify(profile);
}

export function readCareerProfileEntry(
  details: string | null | undefined,
  userId: string,
): CareerProfile {
  if (details?.startsWith(PROFILE_PREFIX)) {
    try {
      return normalizeProfile(
        JSON.parse(details.slice(PROFILE_PREFIX.length)) as Partial<CareerProfile>,
        userId,
      );
    } catch {
      /* fallback to empty profile */
    }
  }
  return emptyProfile(userId);
}

export function writeCareerAppEntry(
  app: Omit<CareerApplication, "id" | "user_id">,
) {
  return {
    title: `${app.company} - ${app.role}`.slice(0, 180),
    stage: toLegacyCareerStage(app.status),
    details: APP_PREFIX + JSON.stringify(app),
  };
}

export function readCareerAppEntry(
  row: { id: number; title: string; details: string; stage?: string | null; created_at?: string },
  userId: string,
): CareerApplication | null {
  if (!row.details.startsWith(APP_PREFIX)) return null;
  try {
    const parsed = JSON.parse(
      row.details.slice(APP_PREFIX.length),
    ) as Partial<CareerApplication>;
    return {
      id: row.id,
      user_id: userId,
      legacy_entry_id: parsed.legacy_entry_id ?? null,
      company: parsed.company || row.title,
      role: parsed.role || row.title,
      status: CAREER_STATUSES.includes(parsed.status as CareerStatus)
        ? (parsed.status as CareerStatus)
        : "Saved",
      source: parsed.source || "Manual",
      external_job_id: parsed.external_job_id ?? null,
      job_url: parsed.job_url ?? "",
      location: parsed.location ?? "",
      remote_type: parsed.remote_type ?? "",
      salary_min: parsed.salary_min ?? null,
      salary_max: parsed.salary_max ?? null,
      salary_currency: parsed.salary_currency || "USD",
      job_description: parsed.job_description ?? "",
      fit_score: parsed.fit_score ?? null,
      fit_reasons: Array.isArray(parsed.fit_reasons) ? parsed.fit_reasons : [],
      applied_at: parsed.applied_at ?? null,
      last_activity_at:
        parsed.last_activity_at || row.created_at || new Date().toISOString(),
      stage_history: Array.isArray(parsed.stage_history)
        ? parsed.stage_history
        : [],
      resume_snapshot: parsed.resume_snapshot ?? null,
      cover_letter: parsed.cover_letter ?? "",
      qa_answers: Array.isArray(parsed.qa_answers) ? parsed.qa_answers : [],
      notes: parsed.notes ?? "",
      gmail_thread_id: parsed.gmail_thread_id ?? null,
      last_email_at: parsed.last_email_at ?? null,
      created_at: row.created_at,
    };
  } catch {
    return null;
  }
}

export type ParsedResume = Pick<
  CareerProfile,
  | "full_name"
  | "email"
  | "phone"
  | "location"
  | "headline"
  | "summary"
  | "links"
  | "experiences"
  | "projects"
  | "education"
  | "skills"
  | "certifications"
>;

const SECTION_PATTERNS: { key: keyof ParsedResume; re: RegExp }[] = [
  {
    key: "summary",
    re: /^(?:summary|professional\s+summary|profile|about(?:\s+me)?|objective|career\s+objective)$/i,
  },
  {
    key: "experiences",
    re: /^(?:experience|work\s+experience|professional\s+experience|employment(?:\s+history)?|relevant\s+experience|internships?)$/i,
  },
  {
    key: "projects",
    re: /^(?:projects?|selected\s+projects?|personal\s+projects?|academic\s+projects?)$/i,
  },
  {
    key: "education",
    re: /^(?:education|academic\s+background|academics?)$/i,
  },
  {
    key: "skills",
    re: /^(?:skills?\s*(?:&|and)\s*interests|skills?|technical\s+skills?|core\s+competencies|technologies|tools(?:\s*&\s*technologies)?)$/i,
  },
  {
    key: "certifications",
    re: /^(?:certifications?|licenses?(?:\s*&\s*certifications?)?|certificates?)$/i,
  },
];

const DATE_RANGE_RE =
  /((?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\s+\d{4}|\d{1,2}\/\d{4}|\b(?:19|20)\d{2}\b)\s*(?:[-–—]+|to)\s*((?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\s+\d{4}|\d{1,2}\/\d{4}|\b(?:19|20)\d{2}\b|present|current|now)/i;

const SINGLE_DATE_RE =
  /((?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\s+\d{4}|\d{1,2}\/\d{4}|\b(?:19|20)\d{2}\b)/i;

const LOCATION_RE =
  /\b([A-Z][a-zA-Z.\s]{1,24},\s*(?:[A-Z]{2}|Remote|USA|UK|Canada))\b|\b(Remote)\b/;

const BULLET_PREFIX_RE = /^\s*(?:[•●▪◦○‣\-–—*]|\d+\.)\s+/;

function cleanHeading(line: string) {
  return line
    .replace(/^#+\s*/, "")
    .replace(/[*_`]+/g, "")
    .replace(/[:\-–—\s]+$/, "")
    .trim();
}

function detectSection(line: string): keyof ParsedResume | null {
  const cleaned = cleanHeading(line);
  if (!cleaned || cleaned.length > 42) return null;
  for (const { key, re } of SECTION_PATTERNS) {
    if (re.test(cleaned)) return key;
  }
  return null;
}

function makeId(prefix: string, index: number) {
  return `${prefix}-${index + 1}-${Math.random().toString(36).slice(2, 7)}`;
}

function labelForUrl(url: string) {
  const lower = url.toLowerCase();
  if (lower.includes("github.com")) return "GitHub";
  if (lower.includes("linkedin.com")) return "LinkedIn";
  if (lower.includes("x.com") || lower.includes("twitter.com")) return "X";
  return "Website";
}

function splitRoleCompany(headerText: string): { role: string; company: string } {
  const cleaned = headerText
    .replace(/\s*[|•·]\s*$/, "")
    .replace(/^\s*[|•·]\s*/, "")
    .trim();
  const atMatch = cleaned.match(/^(.+?)\s+at\s+(.+)$/i);
  if (atMatch) return { role: atMatch[1].trim(), company: atMatch[2].trim() };
  const sep = cleaned.split(/\s*(?:\||—|–| - )\s*/).filter(Boolean);
  if (sep.length >= 2) {
    return { role: sep[0].trim(), company: sep.slice(1).join(" · ").trim() };
  }
  return { role: cleaned, company: "" };
}

function extractBullets(lines: string[]): string[] {
  const bullets: string[] = [];
  for (const raw of lines) {
    const trimmed = raw.trim();
    if (!trimmed) continue;
    if (BULLET_PREFIX_RE.test(raw)) {
      bullets.push(trimmed.replace(BULLET_PREFIX_RE, "").trim());
    } else if (bullets.length > 0) {
      bullets[bullets.length - 1] += " " + trimmed;
    } else {
      bullets.push(trimmed);
    }
  }
  return bullets.filter(Boolean);
}

function chunkBlocks(lines: string[]): string[][] {
  const blocks: string[][] = [];
  let cur: string[] = [];
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) {
      if (cur.length) {
        blocks.push(cur);
        cur = [];
      }
      continue;
    }
    const isBullet = BULLET_PREFIX_RE.test(line);
    if (
      !isBullet &&
      cur.some((l) => BULLET_PREFIX_RE.test(l)) &&
      (DATE_RANGE_RE.test(trimmed) ||
        /\s(?:\||—|–|-)\s/.test(trimmed) ||
        /(?:github\.com|https?:\/\/)/i.test(trimmed))
    ) {
      blocks.push(cur);
      cur = [trimmed];
      continue;
    }
    cur.push(line);
  }
  if (cur.length) blocks.push(cur);
  return blocks;
}

export function parseResumeText(rawText: string): ParsedResume {
  const lines = rawText.replace(/\r\n?/g, "\n").split("\n");
  const headerLines: string[] = [];
  const buckets: Record<
    | "summary"
    | "experiences"
    | "projects"
    | "education"
    | "skills"
    | "certifications",
    string[]
  > = {
    summary: [],
    experiences: [],
    projects: [],
    education: [],
    skills: [],
    certifications: [],
  };

  let activeSection: keyof typeof buckets | null = null;
  const leadership: string[] = [];
  let club = false;
  for (const line of lines) {
    if (
      /^(?:(?:university|campus|student) )?(?:leadership|clubs?|extracurricular activities|activities)(?: (?:and|&) (?:activities|leadership|involvement))?$/i.test(
        cleanHeading(line),
      )
    ) {
      club = true;
      continue;
    }
    const sec = detectSection(line);
    if (sec && sec in buckets) {
      club = false;
      activeSection = sec as keyof typeof buckets;
      continue;
    }
    if (club) leadership.push(line);
    else if (activeSection) buckets[activeSection].push(line);
    else headerLines.push(line);
  }

  const headerText = headerLines.join("\n");
  const emailMatch = headerText.match(
    /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/,
  );
  const phoneMatch = headerText.match(
    /(?:\+?1[-.\s]?)?\(?\d{3}\)?[-.\s]?\d{3}[-.\s]?\d{4}/,
  );
  const urlMatches =
    headerText
      .replace(emailMatch?.[0] ?? "", "")
      .match(
        /(?:https?:\/\/)?(?:www\.)?(?:github\.com|linkedin\.com|gitlab\.com|[a-z0-9-]+\.(?:dev|io|me|com|org|net))(?:\/[^\s|,;)]*)?/gi,
      ) ?? [];
  const links: CareerLink[] = [];
  const seenUrls = new Set<string>();
  urlMatches.forEach((u, i) => {
    const clean = u.replace(/[.,;)]+$/, "");
    if (emailMatch && clean.toLowerCase() === emailMatch[0].toLowerCase())
      return;
    if (clean.includes("@")) return;
    const normalized = clean.startsWith("http") ? clean : `https://${clean}`;
    if (seenUrls.has(normalized.toLowerCase())) return;
    seenUrls.add(normalized.toLowerCase());
    links.push({
      id: makeId("lnk", i),
      label: labelForUrl(normalized),
      url: normalized,
    });
  });

  const nonEmptyHeader = headerLines.map((l) => l.trim()).filter(Boolean);
  let full_name = "";
  let headline = "";
  let location = "";

  for (const hLine of nonEmptyHeader) {
    if (!full_name) {
      const stripped = hLine
        .replace(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g, "")
        .replace(/(?:\+?1[-.\s]?)?\(?\d{3}\)?[-.\s]?\d{3}[-.\s]?\d{4}/g, "")
        .split(/\s*[|•·]\s*/)[0]
        .trim();
      if (stripped && stripped.length <= 64 && !/https?:\/\//i.test(stripped)) {
        full_name = stripped;
        continue;
      }
    }
    if (!location) {
      const locMatch = hLine.match(LOCATION_RE);
      if (locMatch) location = (locMatch[1] || locMatch[2] || "").trim();
    }
    if (
      full_name &&
      !headline &&
      !hLine.includes("@") &&
      !/\d{3}[-.\s]?\d{4}/.test(hLine) &&
      !/https?:\/\//i.test(hLine) &&
      hLine !== location &&
      hLine.length <= 90
    ) {
      headline = hLine.replace(/\s*[|•·]\s*$/, "").trim();
    }
  }

  const summary = buckets.summary
    .map((l) => l.trim())
    .filter(Boolean)
    .join(" ");

  const workBlocks = chunkBlocks(buckets.experiences);
  const experiences: ExperienceItem[] = [
    ...workBlocks,
    ...chunkBlocks(leadership),
  ].map((block, idx) => {
    const metaLines: string[] = [];
    const bulletLines: string[] = [];
    for (const l of block) {
      if (
        !bulletLines.length &&
        !BULLET_PREFIX_RE.test(l) &&
        metaLines.length < 2
      ) {
        metaLines.push(l.trim());
      } else {
        bulletLines.push(l);
      }
    }
    const combinedMeta = metaLines.join(" | ");
    const dateMatch = combinedMeta.match(DATE_RANGE_RE);
    const startDate = dateMatch ? dateMatch[1].trim() : "";
    const rawEnd = dateMatch ? dateMatch[2].trim() : "";
    const current = /^(?:present|current|now)$/i.test(rawEnd);
    const endDate = current ? "" : rawEnd;

    const locMatch = combinedMeta.match(LOCATION_RE);
    const expLoc = locMatch ? (locMatch[1] || locMatch[2] || "").trim() : "";

    const cleanLine1 = (metaLines[0] ?? "")
      .replace(DATE_RANGE_RE, "")
      .replace(LOCATION_RE, "")
      .trim();
    const cleanLine2 = (metaLines[1] ?? "")
      .replace(DATE_RANGE_RE, "")
      .replace(LOCATION_RE, "")
      .replace(/\(remote\)$/i, "")
      .replace(/^\s*[|•·,\-–—]+\s*/, "")
      .replace(/\s*[|•·,\-–—]+\s*$/, "")
      .trim();

    let role = "";
    let company = "";
    if (cleanLine1 && cleanLine2) {
      role = cleanLine1.replace(/\s*[|•·\-–—]+\s*$/, "").trim();
      company = cleanLine2;
    } else {
      const split = splitRoleCompany(cleanLine1);
      role = split.role;
      company = split.company;
    }

    return {
      id: makeId("exp", idx),
      kind: idx >= workBlocks.length ? "leadership" : "work",
      company,
      role,
      location: expLoc,
      startDate,
      endDate,
      current,
      bullets: extractBullets(bulletLines),
      tools: [],
      metrics: "",
    };
  });

  const projects: ProjectItem[] = chunkBlocks(buckets.projects).map(
    (block, idx) => {
      const head = (block[0] ?? "").trim();
      const dateMatch = head.match(DATE_RANGE_RE) || head.match(SINGLE_DATE_RE);
      const dates = dateMatch ? dateMatch[0].trim() : "";
      const url =
        head.match(
          /(?:https?:\/\/|www\.)[^\s|]+|\b[\w-]+\.(?:com|org|net|dev|io)(?:\/[^\s|]*)?/i,
        )?.[0] ?? "";
      const withoutDate = head
        .replace(url, "")
        .replace(dates, "")
        .replace(/[:|\s]+$/, "")
        .trim();
      const parts = withoutDate.split(/\s*(?:\||—|–)\s*/).filter(Boolean);
      const name = parts[0] ?? withoutDate;
      const tools =
        parts.length > 1
          ? parts
              .slice(1)
              .join(",")
              .split(",")
              .map((t) => t.trim())
              .filter(Boolean)
          : [];
      return {
        id: makeId("proj", idx),
        name,
        role: "",
        url,
        dates,
        bullets: extractBullets(block.slice(1)),
        tools,
      };
    },
  );

  const education: EducationItem[] = chunkBlocks(buckets.education).map(
    (block, idx) => {
      const text = block.map((l) => l.trim()).join(" · ");
      const dateMatch = text.match(DATE_RANGE_RE) || text.match(SINGLE_DATE_RE);
      const gradDate = dateMatch ? dateMatch[0].trim() : "";
      const gpaMatch = text.match(/GPA[:\s]*(\d\.\d+(?:\s*\/\s*\d\.\d+)?)/i);
      const gpa = gpaMatch ? gpaMatch[1].replace(/\s+/g, "") : "";
      const degreeText = text
        .replace(DATE_RANGE_RE, "")
        .replace(SINGLE_DATE_RE, "");
      const degreeMatch = degreeText.match(
        /\b((?:B\.S\.?|B\.A\.?|M\.S\.?|M\.A\.?|M\.B\.A\.?|Ph\.?D\.?|BS|BA|MS|MA|MBA|[Bb]achelor(?:'s)?|[Mm]aster(?:'s)?|[Aa]ssociate(?:'s)?)(?:\s+(?:of|in)\s+[^,·|\n]+)?)(?=\s|,|·|\||$)/,
      );
      let degree = "";
      let field = "";
      if (degreeMatch) {
        const fullDeg = degreeMatch[1].trim();
        const inSplit = fullDeg.split(/\s+in\s+/i);
        degree = inSplit[0].trim();
        field = inSplit.slice(1).join(" in ").trim();
      }
      const school = (block[0] ?? "")
        .replace(DATE_RANGE_RE, "")
        .replace(SINGLE_DATE_RE, "")
        .replace(/\s*[|•·,\-–—]+\s*$/, "")
        .trim();
      return {
        id: makeId("edu", idx),
        school,
        degree,
        field,
        gradDate,
        gpa,
        highlights: block.slice(2).filter(Boolean),
      };
    },
  );

  const skills: SkillGroup[] = [];
  const ungroupedSkills: string[] = [];
  buckets.skills.forEach((rawLine, idx) => {
    const trimmed = rawLine.trim().replace(BULLET_PREFIX_RE, "");
    if (!trimmed) return;
    const colonIdx = trimmed.indexOf(":");
    if (colonIdx > 0 && colonIdx < 32) {
      const category = trimmed.slice(0, colonIdx).trim();
      const items = trimmed
        .slice(colonIdx + 1)
        .split(/[,|•·]/)
        .map((s) => s.trim())
        .filter(Boolean);
      if (items.length) skills.push({ id: makeId("sk", idx), category, items });
    } else {
      ungroupedSkills.push(
        ...trimmed
          .split(/[,|•·]/)
          .map((s) => s.trim())
          .filter(Boolean),
      );
    }
  });
  if (ungroupedSkills.length) {
    skills.push({
      id: makeId("sk", skills.length),
      category: "Skills",
      items: [...new Set(ungroupedSkills)],
    });
  }

  const certifications: CertificationItem[] = buckets.certifications
    .map((l) => l.trim().replace(BULLET_PREFIX_RE, ""))
    .filter(Boolean)
    .map((line, idx) => {
      const dateMatch = line.match(SINGLE_DATE_RE);
      const date = dateMatch ? dateMatch[0].trim() : "";
      const rest = line.replace(date, "").replace(/[()]+/g, "").trim();
      const parts = rest.split(/\s*(?:\||—|–|-)\s*/).filter(Boolean);
      return {
        id: makeId("cert", idx),
        name: parts[0] ?? rest,
        issuer: parts.slice(1).join(" · "),
        date,
      };
    });

  // Only attach tools explicitly mentioned in this entry, never infer proficiency.
  const vocabulary = new Set([
    ...skills.flatMap((g) => g.items.flatMap((t) => t.split(/\s*\/\s*/))),
    "Python",
    "TypeScript",
    "JavaScript",
    "FastAPI",
    "PostgreSQL",
    "React",
    "SQL",
    "PyTorch",
    "NumPy",
    "Databricks",
    "Power BI",
    "GitLab CI/CD",
    "MNE-Python",
    "Jest",
    "Microsoft Azure",
    "Next.js",
    "Docker",
    "AWS",
    "CSS",
    "HTML",
  ]);
  for (const entry of [...experiences, ...projects]) {
    const body = entry.bullets.join(" ").toLowerCase();
    for (const word of vocabulary) {
      if (
        word.length < 2 ||
        word.length > 48 ||
        entry.tools.some((t) => t.toLowerCase() === word.toLowerCase())
      )
        continue;
      const token = word.toLowerCase();
      const pos = body.indexOf(token);
      if (
        pos >= 0 &&
        !/[a-z0-9]/.test(body[pos - 1] ?? "") &&
        !/[a-z0-9]/.test(body[pos + token.length] ?? "")
      )
        entry.tools.push(word);
    }
  }
  return {
    full_name,
    email: emailMatch ? emailMatch[0] : "",
    phone: phoneMatch ? phoneMatch[0] : "",
    location,
    headline,
    summary,
    links,
    experiences,
    projects,
    education,
    skills,
    certifications,
  };
}

export function mergeParsedIntoProfile(
  current: CareerProfile,
  parsed: ParsedResume,
  mode: "merge" | "replace",
): CareerProfile {
  if (mode === "replace") {
    return {
      ...current,
      full_name: parsed.full_name || current.full_name,
      email: parsed.email || current.email,
      phone: parsed.phone || current.phone,
      location: parsed.location || current.location,
      headline: parsed.headline || current.headline,
      summary: parsed.summary || current.summary,
      links: parsed.links.length ? parsed.links : current.links,
      experiences: parsed.experiences.length
        ? parsed.experiences
        : current.experiences,
      projects: parsed.projects.length ? parsed.projects : current.projects,
      education: parsed.education.length ? parsed.education : current.education,
      skills: parsed.skills.length ? parsed.skills : current.skills,
      certifications: parsed.certifications.length
        ? parsed.certifications
        : current.certifications,
    };
  }
  // Re-reading a document generates new local IDs. Do not duplicate identical entries.
  function mergeRows<T extends { id: string }>(existing: T[], incoming: T[]) {
    const signature = (item: T) =>
      JSON.stringify(
        item,
        Object.keys(item)
          .filter((k) => k !== "id")
          .sort(),
      );
    const seen = new Set(existing.map(signature));
    return [
      ...existing,
      ...incoming.filter((item) => !seen.has(signature(item))),
    ];
  }
  const seenUrls = new Set(current.links.map((l) => l.url.toLowerCase()));
  const mergedLinks = [
    ...current.links,
    ...parsed.links.filter((l) => !seenUrls.has(l.url.toLowerCase())),
  ];
  return {
    ...current,
    full_name: current.full_name || parsed.full_name,
    email: current.email || parsed.email,
    phone: current.phone || parsed.phone,
    location: current.location || parsed.location,
    headline: current.headline || parsed.headline,
    summary: current.summary || parsed.summary,
    links: mergedLinks,
    experiences: mergeRows(current.experiences, parsed.experiences),
    projects: mergeRows(current.projects, parsed.projects),
    education: mergeRows(current.education, parsed.education),
    skills: mergeRows(current.skills, parsed.skills),
    certifications: mergeRows(current.certifications, parsed.certifications),
  };
}

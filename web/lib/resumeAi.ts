import type { CareerProfile } from "./career";

// Never return the key to a browser. Access is scoped to authenticated Supabase IDs.
export function resumeKey(owner: string) {
  const allowed = process.env.GEMINI_ALLOWED_USER_IDS?.split(",").map((v) =>
    v.trim(),
  );
  if (!owner || !allowed?.includes(owner)) return undefined;
  return process.env.GEMINI_API_KEY?.trim() || undefined;
}

export function tailoringFacts(profile: CareerProfile) {
  // Keep contact fields, profile links, job search preferences and Q&A out of the prompt.
  return {
    summary: profile.summary,
    experiences: profile.experiences.map(
      ({ id, role, kind, bullets, tools, metrics }) => ({
        id,
        role,
        kind,
        bullets,
        tools,
        metrics,
      }),
    ),
    projects: profile.projects.map(({ id, role, bullets, tools }) => ({
      id,
      role,
      bullets,
      tools,
    })),
  };
}

export type ResumeMode = "off" | "posting" | "profile";
export function resumeMode(owner: string): ResumeMode {
  if (!resumeKey(owner)) return "off";
  return process.env.GEMINI_RESUME_MODE === "profile" ? "profile" : "posting";
}

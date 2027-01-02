import { defaultModel, priorityOwner, priorityModel } from "./geminiPolicy.mjs";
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
export type UserGeminiInput = {
  api_key: string;
  mode: "posting" | "profile";
  model?: string;
};
export function resumeMode(owner: string): ResumeMode {
  if (!resumeKey(owner)) return "off";
  return process.env.GEMINI_RESUME_MODE === "profile" ? "profile" : "posting";
}

export function resolveResumeAi(
  owner: string,
  userCreds?: UserGeminiInput | null,
): {
  apiKey?: string;
  mode: ResumeMode;
  model: string;
  source: "user" | "server" | "none";
} {
  const standardModel = priorityOwner(owner) ? priorityModel : defaultModel();
  if (!priorityOwner(owner) && userCreds?.api_key?.trim()) {
    return {
      apiKey: userCreds.api_key.trim(),
      mode: userCreds.mode === "profile" ? "profile" : "posting",
      model: userCreds.model?.trim() || standardModel,
      source: "user",
    };
  }
  const srvKey = resumeKey(owner);
  if (!srvKey) {
    return { mode: "off", model: standardModel, source: "none" };
  }
  return {
    apiKey: srvKey,
    mode: resumeMode(owner),
    model: standardModel,
    source: "server",
  };
}

import type { CareerProfile, DiscoveredJob } from "./career";

// Resolve the proof against the current bank, without copying private résumé text into shortlist records.
export function evidenceEntries(profile: CareerProfile) {
  return [
    ...profile.experiences.map((x) => ({
      label: x.role,
      id: x.id,
      tools: x.tools ?? [],
      bullets: x.bullets ?? [],
    })),
    ...profile.projects.map((x) => ({
      label: x.name,
      id: x.id,
      tools: x.tools ?? [],
      bullets: x.bullets ?? [],
    })),
    ...profile.education.map((x) => ({
      label: [x.degree, x.field].filter(Boolean).join(" "),
      id: x.id,
      tools: [],
      bullets: x.highlights ?? [],
    })),
  ];
}
export function supportedReasons(job: DiscoveredJob, profile: CareerProfile) {
  const entries = evidenceEntries(profile);
  const words = (s: string) => s.toLowerCase().match(/[a-z0-9+#]{3,}/g) ?? [];
  const tokens = new Set(words(job.role + " " + job.description));
  const overlap = (text: string) =>
    new Set(
      words(text).filter(
        (w) =>
          tokens.has(w) &&
          !/^(and|with|for|the|from|are|that|this|our|you|will|have|their|can|into|through|your|other|has|was|all|were|using)$/.test(
            w,
          ),
      ),
    ).size;
  const selected =
    job.evidenceId && entries.find((e) => e.id === job.evidenceId);
  const options = (selected ? [selected] : entries)
    .flatMap((e) =>
      e.bullets.map((text) => ({
        text,
        label: e.label,
        weight: overlap(text) + 2 * overlap(e.tools.join(" ")),
      })),
    )
    .sort((a, b) => b.weight - a.weight);
  const best = options[0];
  const reasons = job.fitReasons.filter((r) =>
    /^(Preferred location$|Inferred · |Degree accepted instead of experience$|Check relocation willingness$|Listed only · |Gap · |Check degree and start date requirements$|Check local residency requirement$)/.test(
      r,
    ),
  );
  if (best && best.weight > 0) reasons.unshift(best.label + " · " + best.text);
  else if (selected) reasons.unshift("Experience Bank · " + selected.label);
  return reasons;
}

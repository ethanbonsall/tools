import { useQuery } from "@tanstack/react-query";
import { ArrowRight, Sparkles } from "lucide-react";
import Link from "next/link";
import { section, useWorkspace, type Section } from "@/lib/workspace";

import { rankHighlights, type LocalModel } from "@/lib/briefing";

export type Highlight = { id: Section; text: string };

export function Briefing({
  highlights,
  pending,
}: {
  highlights: Highlight[];
  pending: boolean;
}) {
  const { ai, enabled } = useWorkspace();
  // Only let the model rank verified, anonymous facts. Never display generated claims.
  const { data: choice } = useQuery({
    queryKey: ["home", "briefing", highlights],
    enabled: ai && !pending && highlights.length > 2,
    staleTime: Infinity,
    gcTime: 60000,
    queryFn: () =>
      rankHighlights(
        highlights.map((h) => h.text),
        (globalThis as { LanguageModel?: LocalModel }).LanguageModel,
      ),
  });
  const ranked =
    ai && choice ? choice.map((i) => highlights[i]) : highlights.slice(0, 2);
  const target = ranked[0]?.id ?? enabled[1]?.id;
  return (
    <section className="hb-brief">
      <h2>
        <Sparkles />
        {ai && choice ? "AI briefing" : "Daily briefing"}
      </h2>
      <p className={ranked.length || !pending ? "hb-reveal" : undefined}>
        {ranked.length
          ? ranked.map((h) => h.text).join(" ")
          : pending
            ? "Gathering your updates…"
            : target
              ? "Start with one small plan for today. Your highlights will appear here."
              : "Choose sections to build your daily briefing."}
      </p>
      {target && (
        <Link href={"/" + target} prefetch={false}>
          Open {section(target).label}
          <ArrowRight />
        </Link>
      )}
    </section>
  );
}

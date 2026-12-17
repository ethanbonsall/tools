export type LocalModel = {
  availability(): Promise<string>;
  create(): Promise<{
    prompt(input: string): Promise<string>;
    destroy(): void;
  }>;
};

// Never display generated text. Only allow a permutation of two verified updates.
export async function rankHighlights(facts: string[], model?: LocalModel) {
  if (!model || facts.length < 3) return null;
  try {
    if ((await model.availability()) !== "available") return null;
    const session = await model.create();
    try {
      const answer = await session.prompt(
        "Pick the two most actionable updates for today. Return only their zero-based indices as a JSON array. " +
          JSON.stringify(facts),
      );
      const indices = JSON.parse(answer);
      if (
        Array.isArray(indices) &&
        indices.length === 2 &&
        indices[0] !== indices[1] &&
        indices.every((i) => Number.isInteger(i) && i >= 0 && i < facts.length)
      )
        return indices as number[];
    } finally {
      session.destroy();
    }
  } catch {
    // The model may be removed or become unavailable during a session.
  }
  return null;
}

export function beforeEvent(remaining: number, now: Date, next: Date) {
  const minutes = Math.floor((next.getTime() - now.getTime()) / 60000);
  if (remaining < 1 || minutes < 15 || minutes > 90) return null;
  return (
    "Your next event starts in " +
    minutes +
    " minutes. " +
    (remaining === 1
      ? "Could you finish your last to-do before then?"
      : "Pick one of your " + remaining + " remaining to-dos to tackle first.")
  );
}

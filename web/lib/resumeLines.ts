type Run = { str: string; transform: number[]; width: number };
type Link = { url?: string; rect: number[] };

// PDF drawing order and font changes are not line or paragraph boundaries.
export function resumeLines(items: Run[], links: Link[] = []) {
  const rows: { y: number; parts: Run[] }[] = [];
  for (const part of items
    .filter((t) => t.str.trim())
    .sort((a, b) => b.transform[5] - a.transform[5])) {
    const y = part.transform[5];
    const last = rows.at(-1);
    if (last && last.y - y < 2.5) last.parts.push(part);
    else rows.push({ y, parts: [part] });
  }
  const lines: string[] = [];
  let bulletIndent: number | undefined;
  for (const { parts, y } of rows) {
    parts.sort((a, b) => a.transform[4] - b.transform[4]);
    let text = "",
      right = 0;
    for (const part of parts) {
      const gap = part.transform[4] - right;
      if (text && gap > 1) text += gap > 36 ? " | " : " ";
      text += part.str;
      right = part.transform[4] + part.width;
    }
    text = text.replace(/\s+/g, " ").trim();
    const x = parts[0].transform[4];
    if (/^[•●▪◦○‣*–-]/.test(text)) bulletIndent = x;
    else if (
      bulletIndent !== undefined &&
      x > bulletIndent + 5 &&
      !text.includes(" | ")
    ) {
      lines[lines.length - 1] += " " + text;
      continue;
    } else bulletIndent = undefined;
    for (const { url, rect } of links) {
      if (
        !url ||
        !/^https?:\/\//i.test(url) ||
        y < rect[1] - 2 ||
        y > rect[3] + 2
      )
        continue;
      const label = parts
        .filter(
          (p) =>
            p.transform[4] + p.width / 2 >= rect[0] &&
            p.transform[4] + p.width / 2 <= rect[2],
        )
        .map((p) => p.str.trim())
        .join(" ");
      if (
        label &&
        !label.includes("@") &&
        !label.includes(" ") &&
        text.includes(label)
      )
        text = text.replace(label, () => url);
    }
    lines.push(text);
  }
  return lines.join("\n");
}

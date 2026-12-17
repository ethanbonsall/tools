import { readFileSync } from "node:fs";
import { join } from "node:path";
import { gunzipSync } from "node:zlib";
import type { Food } from "./foods";

const normalize = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f'’]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

function loadIndex() {
  const source = gunzipSync(
    readFileSync(join(process.cwd(), "data", "branded.tsv.gz")),
  ).toString("utf8");
  const records = new Map<number, string>();
  const names: string[] = [];
  const ids: number[] = [];
  for (const line of source.trimEnd().split("\n")) {
    const [id, name] = line.split("\t", 2);
    records.set(Number(id), line);
    names.push(normalize(name) + " " + line.slice(line.lastIndexOf("\t") + 1));
    ids.push(Number(id));
  }
  return { records, names, ids };
}
let cached: ReturnType<typeof loadIndex> | undefined;
function index() {
  return (cached ??= loadIndex());
}

function product(line: string): Food {
  const [id, name, label, size, unit, kcal, protein, carbs, fat] =
    line.split("\t");
  // Use reported label values per serving. Liquid products stay in mL.
  const scale = 100 / Number(size);
  return {
    id: Number(id),
    name,
    branded: true,
    unit: unit === "ml" ? "ml" : "g",
    portions: [
      [/^(none|n\/a|null)$/i.test(label) ? "1 serving" : label, Number(size)],
    ],
    per100: [
      Number(kcal) * scale,
      Number(protein) * scale,
      Number(carbs) * scale,
      Number(fat) * scale,
    ],
  };
}
export function productsById(ids: number[]) {
  const { records } = index();
  return ids.flatMap((id) => {
    const row = records.get(id);
    return row ? [product(row)] : [];
  });
}
export function brandedMatches(raw: string) {
  const query = normalize(raw);
  if (query.length < 3) return [];
  const terms = query.split(" ").sort((a, b) => b.length - a.length);
  const { names, ids } = index();
  const hits: { score: number; id: number }[] = [];
  const seen = new Set<string>();
  for (let i = 0; i < names.length; i++) {
    const text = names[i];
    if (!text.includes(terms[0]) || !terms.every((word) => text.includes(word)))
      continue;
    const name = text.slice(0, text.lastIndexOf(" "));
    if (seen.has(name)) continue;
    seen.add(name);
    const score =
      (name.startsWith(query) ? 0 : name.includes(query) ? 40 : 80) +
      name.length;
    hits.push({ score, id: ids[i] });
  }
  return productsById(
    hits
      .sort((a, b) => a.score - b.score || b.id - a.id)
      .slice(0, 12)
      .map((h) => h.id),
  );
}

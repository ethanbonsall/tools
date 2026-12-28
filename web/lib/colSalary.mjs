export const DEFAULT_RALEIGH_MIN_SALARY = 85_000;

/**
 * Approximate composite cost-of-living multipliers relative to Raleigh, NC = 1.00.
 * Never scales below 1.00 so effective minimum pay never drops below the Raleigh floor.
 */
const CITY_COL = [
  {
    factor: 1.55,
    pattern:
      /\b(?:san francisco|sf|bay area|san jose|palo alto|mountain view|sunnyvale|cupertino|menlo park|redwood city|foster city|santa clara|oakland|berkeley)\b/i,
  },
  {
    factor: 1.5,
    pattern:
      /\b(?:new york(?: city)?|nyc|manhattan|brooklyn|queens|bronx|staten island)\b/i,
  },
  {
    factor: 1.35,
    pattern:
      /\b(?:seattle|bellevue|redmond|kirkland|boston|cambridge|waltham)\b/i,
  },
  {
    factor: 1.3,
    pattern:
      /\b(?:san diego|los angeles|santa monica|culver city|irvine|pasadena|washington,?\s*d\.?c\.?|arlington,?\s*va|bethesda|mclean|tysons|reston|rockville|silver spring|hoboken|jersey city|honolulu)\b/i,
  },
  {
    factor: 1.2,
    pattern: /\b(?:denver|boulder|miami|fort lauderdale)\b/i,
  },
  {
    factor: 1.15,
    pattern: /\b(?:chicago|evanston|austin|portland,?\s*or|sacramento)\b/i,
  },
  {
    factor: 1.08,
    pattern: /\b(?:atlanta|nashville|minneapolis|st\.?\s*paul|philadelphia)\b/i,
  },
  {
    factor: 1.05,
    pattern:
      /\b(?:salt lake city|tampa|phoenix|scottsdale|houston|dallas|plano|irving|fort worth)\b/i,
  },
];

/**
 * @param {string} place
 * @returns {number}
 */
export function locationColFactor(place) {
  const s = String(place || "").trim();
  if (!s) return 1;
  // Remote roles can be worked from Raleigh, so they use the 1.00 baseline.
  if (/\bremote\b/i.test(s) && !/\b(?:no|not|non)[ -]remote\b/i.test(s)) {
    return 1;
  }
  for (const entry of CITY_COL) {
    if (entry.pattern.test(s)) return entry.factor;
  }
  return 1;
}

/**
 * Split multi-location strings (e.g. "Raleigh, NC · San Francisco, CA").
 * For multi-hub postings, use the lowest COL factor among listed options so a role
 * available in Raleigh or Remote is not rejected due to an optional SF office.
 * @param {string} location
 * @returns {number}
 */
export function jobColFactor(location) {
  const parts = String(location || "")
    .split(/ · |;|\s+\/\s+|\s+or\s+(?=[A-Z])|\s*\|\s*/)
    .map((p) => p.trim())
    .filter(Boolean);
  if (!parts.length) return 1;
  return Math.min(...parts.map(locationColFactor));
}

/**
 * Compute the COL-adjusted minimum annual USD salary for a job location.
 * Baseline is Raleigh, NC (1.00x) with a hard floor of $85,000.
 * Higher-COL cities scale upward; lower-COL cities never drop below the Raleigh base.
 * @param {string} location
 * @param {number | null | undefined} configuredMin
 * @returns {number}
 */
export function effectiveMinSalary(location, configuredMin = null) {
  const numeric =
    typeof configuredMin === "number" && Number.isFinite(configuredMin)
      ? configuredMin
      : 0;
  const base = Math.max(DEFAULT_RALEIGH_MIN_SALARY, numeric);
  const factor = Math.max(1, jobColFactor(location));
  return Math.max(base, Math.round((base * factor) / 1000) * 1000);
}

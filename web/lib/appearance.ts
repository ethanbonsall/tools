export type ThemeMode = "system" | "dark" | "light";
export type SurfaceStyle = "minimal" | "glass";

/** Default appearance: system color mode, soft glass surface, charcoal/indigo dark fallback */
export const DEFAULT_APPEARANCE = {
  background: "#0b0c0e",
  accent: "#9395ff",
  text: "#f4f4f5",
  boxes: "#15171b",
  mode: "system" as ThemeMode,
  style: "glass" as SurfaceStyle,
};

/** Light preset: pale canvas, slate text, blue accent, white boxes */
export const LIGHT_APPEARANCE = {
  background: "#fafafa",
  accent: "#5452da",
  text: "#0f172a",
  boxes: "#ffffff",
};

export type Appearance = {
  background: string;
  accent: string;
  text: string;
  boxes: string;
  mode: ThemeMode;
  style: SurfaceStyle;
};

export type AppearancePresetId = "dark" | "light";

export type AppearanceColors = Pick<
  Appearance,
  "background" | "accent" | "text" | "boxes"
>;

export const APPEARANCE_PRESETS: {
  id: AppearancePresetId;
  label: string;
  description: string;
  colors: AppearanceColors;
}[] = [
  {
    id: "dark",
    label: "Dark",
    description: "Charcoal and indigo",
    colors: {
      background: DEFAULT_APPEARANCE.background,
      accent: DEFAULT_APPEARANCE.accent,
      text: DEFAULT_APPEARANCE.text,
      boxes: DEFAULT_APPEARANCE.boxes,
    },
  },
  {
    id: "light",
    label: "Light",
    description: "Off-white and indigo",
    colors: {
      background: LIGHT_APPEARANCE.background,
      accent: LIGHT_APPEARANCE.accent,
      text: LIGHT_APPEARANCE.text,
      boxes: LIGHT_APPEARANCE.boxes,
    },
  },
];

export function matchingPresetId(a: AppearanceColors): AppearancePresetId | null {
  for (const preset of APPEARANCE_PRESETS) {
    if (
      a.background.toLowerCase() === preset.colors.background.toLowerCase() &&
      a.accent.toLowerCase() === preset.colors.accent.toLowerCase() &&
      a.text.toLowerCase() === preset.colors.text.toLowerCase() &&
      a.boxes.toLowerCase() === preset.colors.boxes.toLowerCase()
    ) {
      return preset.id;
    }
  }
  return null;
}

function hexLuminance(hex: string): number {
  const cleaned = hex.replace("#", "").trim();
  const full =
    cleaned.length === 3
      ? cleaned
          .split("")
          .map((c) => c + c)
          .join("")
      : cleaned;
  const n = parseInt(full, 16);
  if (Number.isNaN(n) || full.length !== 6) return 0;
  const r = ((n >> 16) & 255) / 255;
  const g = ((n >> 8) & 255) / 255;
  const b = (n & 255) / 255;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function isLightAppearance(a: Pick<Appearance, "background">): boolean {
  return hexLuminance(a.background) > 0.55;
}

/** Fallback box color when migrating older prefs without an explicit boxes value */
export function defaultBoxesForBackground(background: string): string {
  if (isLightAppearance({ background })) {
    return hexLuminance(background) > 0.9
      ? mixToward(background, false, 0.06)
      : "#ffffff";
  }
  return mixToward(background, true, 0.12);
}

export type UserAppearanceRow = {
  color?: string | null;
  text?: string | null;
  accent?: string | null;
  boxes?: string | null;
  theme_mode?: string | null;
  surface_style?: string | null;
};
export function appearanceFromRow(row: UserAppearanceRow | null | undefined): Appearance {
  if (!row) return { ...DEFAULT_APPEARANCE };
  const mode: ThemeMode =
    row.theme_mode === "light" || row.theme_mode === "dark" || row.theme_mode === "system"
      ? row.theme_mode
      : "system";
  const style: SurfaceStyle =
    row.surface_style === "minimal" || row.surface_style === "glass"
      ? row.surface_style
      : "glass";
  if (!row.color || (row.color === "#0a0a0a" && row.accent === "#5eead4" && row.boxes === "#1f1f1f")) {
    return { ...DEFAULT_APPEARANCE, mode, style };
  }
  const background = row.color;
  return {
    background,
    text: row.text || DEFAULT_APPEARANCE.text,
    accent: row.accent || DEFAULT_APPEARANCE.accent,
    boxes: row.boxes || defaultBoxesForBackground(background),
    mode,
    style,
  };
}

export function appearanceToRow(a: Appearance): UserAppearanceRow {
  return {
    color: a.background,
    text: a.text,
    accent: a.accent,
    boxes: a.boxes,
    theme_mode: a.mode,
    surface_style: a.style,
  };
}

export function resolveAppearanceColors(
  a: Appearance,
  systemLight: boolean,
): AppearanceColors {
  if (a.mode === "system") {
    const preset = systemLight ? LIGHT_APPEARANCE : DEFAULT_APPEARANCE;
    return {
      background: preset.background,
      accent: preset.accent,
      text: preset.text,
      boxes: preset.boxes,
    };
  }
  return {
    background: a.background,
    accent: a.accent,
    text: a.text,
    boxes: a.boxes,
  };
}

/** Convert #RRGGBB to "H S% L%" for hsl(var(--x) / alpha) */
export function hexToHslChannels(hex: string): string {
  const cleaned = hex.replace("#", "").trim();
  const full =
    cleaned.length === 3
      ? cleaned
          .split("")
          .map((c) => c + c)
          .join("")
      : cleaned;
  const n = parseInt(full, 16);
  if (Number.isNaN(n) || full.length !== 6) return "0 0% 4%";
  let r = ((n >> 16) & 255) / 255;
  let g = ((n >> 8) & 255) / 255;
  let b = (n & 255) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  let h = 0;
  let s = 0;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    switch (max) {
      case r:
        h = ((g - b) / d + (g < b ? 6 : 0)) / 6;
        break;
      case g:
        h = ((b - r) / d + 2) / 6;
        break;
      default:
        h = ((r - g) / d + 4) / 6;
    }
  }
  return `${Math.round(h * 360)} ${Math.round(s * 100)}% ${Math.round(l * 100)}%`;
}

function mixToward(hex: string, towardWhite: boolean, amount: number): string {
  const cleaned = hex.replace("#", "");
  const full =
    cleaned.length === 3
      ? cleaned
          .split("")
          .map((c) => c + c)
          .join("")
      : cleaned;
  const n = parseInt(full, 16);
  if (Number.isNaN(n)) return hex;
  let r = (n >> 16) & 255;
  let g = (n >> 8) & 255;
  let b = n & 255;
  const t = towardWhite ? 255 : 0;
  r = Math.round(r + (t - r) * amount);
  g = Math.round(g + (t - g) * amount);
  b = Math.round(b + (t - b) * amount);
  return `#${[r, g, b].map((x) => x.toString(16).padStart(2, "0")).join("")}`;
}

function contrastText(hex: string): string {
  const cleaned = hex.replace("#", "").trim();
  const full =
    cleaned.length === 3
      ? cleaned
          .split("")
          .map((c) => c + c)
          .join("")
      : cleaned;
  const n = parseInt(full, 16);
  if (Number.isNaN(n) || full.length !== 6) return "#ffffff";
  const channel = (v: number) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  const lum =
    0.2126 * channel((n >> 16) & 255) +
    0.7152 * channel((n >> 8) & 255) +
    0.0722 * channel(n & 255);
  return lum > 0.32 ? "#0b0c0e" : "#ffffff";
}

export function applyAppearance(a: Appearance, systemLight = false) {
  const root = document.documentElement;
  const resolved = resolveAppearanceColors(a, systemLight);
  const light = isLightAppearance(resolved);
  root.dataset.mode = light ? "light" : "dark";
  root.dataset.style = a.style;
  const bg = hexToHslChannels(resolved.background);
  const accent = hexToHslChannels(resolved.accent);
  const accentFg = contrastText(resolved.accent);
  const accentHover = mixToward(resolved.accent, light ? false : true, light ? 0.12 : 0.08);
  const text = hexToHslChannels(resolved.text);
  const surface = hexToHslChannels(resolved.boxes);
  const lineHex = mixToward(resolved.text, light, light ? 0.88 : 0.83);
  const mutedHex = mixToward(resolved.text, light, light ? 0.36 : 0.34);
  const softHex = mixToward(resolved.accent, light, light ? 0.88 : 0.75);

  root.style.setProperty("--paper", bg);
  root.style.setProperty("--background", bg);
  root.style.setProperty("--ink", text);
  root.style.setProperty("--text", text);
  root.style.setProperty("--mint", accent);
  root.style.setProperty("--primary", accent);
  root.style.setProperty("--accent", accent);
  root.style.setProperty("--pop", accent);
  root.style.setProperty("--accent-fg", accentFg);
  root.style.setProperty("--accent-hover", accentHover);
  root.style.setProperty("--surface", surface);
  root.style.setProperty("--secondary", surface);
  root.style.setProperty("--line", hexToHslChannels(lineHex));
  root.style.setProperty("--muted", hexToHslChannels(mutedHex));
  root.style.setProperty("--mint-soft", hexToHslChannels(softHex));
  root.style.setProperty("--reverse", bg);
  root.style.setProperty("--scroll", resolved.accent + "66");
  root.style.setProperty("color-scheme", light ? "light" : "dark");
}

import { skipToken, useQuery, useQueryClient } from "@tanstack/react-query";
import { useOptionalAuth } from "./auth";
import {
  House,
  SquareCheckBig,
  CalendarDays,
  Wallet,
  HeartPulse,
  BriefcaseBusiness,
  Lightbulb,
  Target,
  Gamepad2,
} from "lucide-react";

export const groups = ["Core", "Track", "Think & Play"] as const;
export const sections = [
  { id: "app", label: "Home", icon: House, group: 0 },
  { id: "todo", label: "ToDo", icon: SquareCheckBig, group: 0 },
  { id: "calendar", label: "Smart Calendar", icon: CalendarDays, group: 0 },
  { id: "finances", label: "Finances", icon: Wallet, group: 1 },
  { id: "health", label: "Health", icon: HeartPulse, group: 1 },
  { id: "career", label: "Career", icon: BriefcaseBusiness, group: 1 },
  { id: "ideas", label: "Ideas", icon: Lightbulb, group: 2 },
  { id: "goals", label: "Future Goals", icon: Target, group: 2 },
  { id: "games", label: "Daily Games", icon: Gamepad2, group: 2 },
] as const;

export type Section = (typeof sections)[number]["id"];
export const section = (id: Section) => sections.find((s) => s.id === id)!;
export type Preferences = {
  goalOrder?: number[];
  ideaOrder?: number[];
  healthNotesVisible?: boolean;
  hidden: Section[];
  pins: Section[];
  collapsed: boolean;
  style: "minimal" | "glass";
  ai: boolean;
};
const defaults: Preferences = {
  hidden: [],
  pins: ["todo", "calendar", "finances"],
  collapsed: false,
  style: "glass",
  ai: false,
};

export function readRailCookie(): boolean | null {
  if (typeof document === "undefined") return null;
  const match = document.cookie.match(/(?:^|;\s*)hb-rail=([01])(?:;|$)/);
  return match ? match[1] === "1" : null;
}

export function writeRailCookie(collapsed: boolean) {
  if (typeof document === "undefined") return;
  document.cookie = `hb-rail=${collapsed ? "1" : "0"}; path=/; max-age=31536000; SameSite=Lax`;
}

// Local UI preferences share TanStack's per-account IndexedDB lifecycle.
export function useWorkspace() {
  const { userId } = useOptionalAuth();
  const client = useQueryClient();
  const key = ["appearance", userId, "workspace"];
  const { data } = useQuery<Preferences>({
    queryKey: key,
    queryFn: skipToken,
  });
  const loaded = data !== undefined;
  const current: Preferences = data ?? defaults;
  function update(patch: Partial<Preferences>) {
    client.setQueryData<Preferences>(key, (prev) => {
      const base = prev ?? current;
      const next = { ...defaults, ...base, ...patch };
      next.pins = next.pins
        .filter((p) => p !== "app" && !next.hidden.includes(p))
        .slice(0, 3);
      if (patch.collapsed !== undefined) writeRailCookie(next.collapsed);
      return next;
    });
  }
  const enabled = sections.filter(
    (s) => s.id === "app" || !current.hidden.includes(s.id),
  );
  function toggle(id: Section) {
    if (id === "app") return;
    update({
      hidden: current.hidden.includes(id)
        ? current.hidden.filter((p) => p !== id)
        : [...current.hidden, id],
    });
  }
  function pin(id: Section) {
    const pins = current.pins;
    update({
      pins: pins.includes(id)
        ? pins.filter((p) => p !== id)
        : [...pins.slice(0, 2), id],
    });
  }
  return { ...current, loaded, enabled, update, toggle, pin };
}

export function dateKey(date = new Date()) {
  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, "0"),
    String(date.getDate()).padStart(2, "0"),
  ].join("-");
}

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

// Local UI preferences share TanStack's per-account IndexedDB lifecycle.
export function useWorkspace() {
  const { userId } = useOptionalAuth();
  const client = useQueryClient();
  const key = ["appearance", userId, "workspace"];
  const { data = defaults } = useQuery<Preferences>({
    queryKey: key,
    queryFn: skipToken,
  });
  function update(patch: Partial<Preferences>) {
    client.setQueryData<Preferences>(key, (prev) => {
      const next = { ...defaults, ...prev, ...patch };
      next.pins = next.pins
        .filter((p) => p !== "app" && !next.hidden.includes(p))
        .slice(0, 3);
      return next;
    });
  }
  const enabled = sections.filter(
    (s) => s.id === "app" || !data.hidden.includes(s.id),
  );
  function toggle(id: Section) {
    if (id === "app") return;
    update({
      hidden: data.hidden.includes(id)
        ? data.hidden.filter((p) => p !== id)
        : [...data.hidden, id],
    });
  }
  function pin(id: Section) {
    const pins = data.pins;
    update({
      pins: pins.includes(id)
        ? pins.filter((p) => p !== id)
        : [...pins.slice(0, 2), id],
    });
  }
  return { ...data, enabled, update, toggle, pin };
}

export function dateKey(date = new Date()) {
  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, "0"),
    String(date.getDate()).padStart(2, "0"),
  ].join("-");
}

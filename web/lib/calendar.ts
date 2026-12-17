import type { Entry } from "./entries";

export const CALENDAR_COLORS = [
  { id: "indigo", label: "Indigo", hex: "#818cf8" },
  { id: "sky", label: "Sky", hex: "#38bdf8" },
  { id: "sage", label: "Sage", hex: "#34d399" },
  { id: "amber", label: "Amber", hex: "#fbbf24" },
  { id: "rose", label: "Rose", hex: "#fb7185" },
] as const;

export type CalendarColor = (typeof CALENDAR_COLORS)[number]["id"];

export type CalendarEvent = {
  id: number;
  title: string;
  day: string; // YYYY-MM-DD (start date)
  endDay?: string; // YYYY-MM-DD (inclusive end date, defaults to day)
  startTime: string; // HH:MM
  endTime: string; // HH:MM (up to 24:00)
  allDay: boolean;
  location: string;
  color: CalendarColor;
  notes: string;
};

export type PositionedEvent = {
  event: CalendarEvent;
  startMin: number;
  endMin: number;
  col: number;
  cols: number;
  segmentRole: "single" | "start" | "middle" | "end";
};

export type AllDaySpan = {
  event: CalendarEvent;
  startCol: number;
  span: number;
  continuesLeft: boolean;
  continuesRight: boolean;
  lane: number;
};

const PREFIX = "homebase:cal:1\n";

export function clamp(val: number, min: number, max: number) {
  return Math.max(min, Math.min(max, val));
}

export function effectiveEndDay(ev: Pick<CalendarEvent, "day" | "endDay">): string {
  return ev.endDay && ev.endDay >= ev.day ? ev.endDay : ev.day;
}

export function timeToMinutes(time: string | null | undefined): number {
  if (!time) return 9 * 60;
  const [hh, mm] = time.slice(0, 5).split(":").map(Number);
  if (!Number.isFinite(hh) || !Number.isFinite(mm)) return 9 * 60;
  return clamp(hh * 60 + mm, 0, 24 * 60);
}

export function minutesToTime(totalMinutes: number): string {
  const clamped = clamp(Math.round(totalMinutes), 0, 24 * 60);
  if (clamped === 24 * 60) return "24:00";
  const hh = Math.floor(clamped / 60);
  const mm = clamped % 60;
  return `${String(hh).padStart(2, "0")}:${String(mm).padStart(2, "0")}`;
}

export function snapMinutes(totalMinutes: number, step = 15): number {
  return Math.round(totalMinutes / step) * step;
}

export function addMinutesToTime(time: string, deltaMinutes: number): string {
  const next = clamp(timeToMinutes(time) + deltaMinutes, 15, 24 * 60);
  return minutesToTime(next);
}

export function formatHourLabel(hour: number): string {
  if (hour === 0) return "";
  if (hour < 12) return `${hour} AM`;
  if (hour === 12) return "12 PM";
  return `${hour - 12} PM`;
}

export function formatShortTime(time: string): string {
  const [hh, mm] = time.slice(0, 5).split(":").map(Number);
  if (!Number.isFinite(hh) || !Number.isFinite(mm)) return time;
  const period = hh >= 12 && hh < 24 ? "PM" : "AM";
  const h12 = hh % 12 === 0 ? 12 : hh % 12;
  return mm === 0
    ? `${h12} ${period}`
    : `${h12}:${String(mm).padStart(2, "0")} ${period}`;
}

export function formatDurationCompact(minutes: number): string {
  if (minutes <= 0) return "";
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h === 0) return `${m}m`;
  if (m === 0) return `${h}h`;
  return `${h}h ${m}m`;
}

/**
 * Parse flexible user time input (e.g. "9:07 AM", "21:33", "907p", "midnight") into "HH:MM".
 */
export function parseFlexibleTime(
  raw: string,
  allowMidnight24 = false,
): string | null {
  const s = raw.trim().toLowerCase();
  if (!s) return null;
  if (allowMidnight24 && (s === "midnight" || s === "24:00" || s === "2400")) {
    return "24:00";
  }
  if (s === "noon") return "12:00";

  const m = s.match(/^(\d{1,2})(?::?(\d{2}))?\s*(a|am|p|pm)?$/);
  if (!m) return null;

  let hh = Number(m[1]);
  const mm = m[2] !== undefined ? Number(m[2]) : 0;
  const meridiem = m[3];

  if (!Number.isFinite(hh) || !Number.isFinite(mm) || mm < 0 || mm > 59) {
    return null;
  }

  if (meridiem) {
    if (hh < 1 || hh > 12) return null;
    if (meridiem.startsWith("p") && hh !== 12) hh += 12;
    if (meridiem.startsWith("a") && hh === 12) hh = 0;
    if (allowMidnight24 && meridiem.startsWith("a") && hh === 0 && mm === 0) {
      return "24:00";
    }
  } else {
    if (hh === 24 && mm === 0 && allowMidnight24) return "24:00";
    if (hh < 0 || hh > 23) return null;
  }

  return `${String(hh).padStart(2, "0")}:${String(mm).padStart(2, "0")}`;
}

export function addDaysISO(day: string, offset: number): string {
  const d = new Date(day + "T12:00:00Z");
  d.setUTCDate(d.getUTCDate() + offset);
  return d.toISOString().slice(0, 10);
}

export function diffDaysISO(fromDay: string, toDay: string): number {
  const a = Date.parse(fromDay + "T12:00:00Z");
  const b = Date.parse(toDay + "T12:00:00Z");
  return Math.round((b - a) / 86400000);
}

export function startOfWeekSunday(day: string): string {
  const d = new Date(day + "T12:00:00Z");
  d.setUTCDate(d.getUTCDate() - d.getUTCDay());
  return d.toISOString().slice(0, 10);
}

export function weekDays(anchorDay: string): string[] {
  const sun = startOfWeekSunday(anchorDay);
  return Array.from({ length: 7 }, (_, i) => addDaysISO(sun, i));
}

export function formatWeekHeading(days: string[]): string {
  if (!days.length) return "";
  const first = new Date(days[0] + "T12:00:00");
  const last = new Date(days[days.length - 1] + "T12:00:00");
  const sameMonth = first.getMonth() === last.getMonth();
  const sameYear = first.getFullYear() === last.getFullYear();
  if (sameMonth) {
    return first.toLocaleDateString("en-US", { month: "long", year: "numeric" });
  }
  if (sameYear) {
    const m1 = first.toLocaleDateString("en-US", { month: "short" });
    const m2 = last.toLocaleDateString("en-US", { month: "short" });
    return `${m1} – ${m2} ${last.getFullYear()}`;
  }
  return `${first.toLocaleDateString("en-US", { month: "short", year: "numeric" })} – ${last.toLocaleDateString("en-US", { month: "short", year: "numeric" })}`;
}

export function readCalendarEvent(entry: Entry): CalendarEvent {
  const startTime = (entry.starts_at ?? "09:00").slice(0, 5);
  const fallbackEnd = addMinutesToTime(startTime, 60);
  const day = entry.day ?? new Date().toISOString().slice(0, 10);

  if (entry.details?.startsWith(PREFIX)) {
    try {
      const parsed = JSON.parse(entry.details.slice(PREFIX.length)) as {
        endDay?: string;
        endTime?: string;
        allDay?: boolean;
        location?: string;
        color?: CalendarColor;
        notes?: string;
      };
      const color = CALENDAR_COLORS.some((c) => c.id === parsed.color)
        ? (parsed.color as CalendarColor)
        : "indigo";
      const endDay =
        typeof parsed.endDay === "string" && parsed.endDay >= day
          ? parsed.endDay
          : day;
      const isMulti = endDay > day;
      const rawEnd = timeToMinutes(parsed.endTime || fallbackEnd);
      const endMin = isMulti
        ? clamp(rawEnd, 0, 24 * 60)
        : Math.max(timeToMinutes(startTime) + 1, rawEnd);
      return {
        id: entry.id,
        title: entry.title,
        day,
        endDay,
        startTime,
        endTime: minutesToTime(endMin),
        allDay: Boolean(parsed.allDay),
        location: typeof parsed.location === "string" ? parsed.location : "",
        color,
        notes: typeof parsed.notes === "string" ? parsed.notes : "",
      };
    } catch {
      /* Fall through to plain text */
    }
  }

  return {
    id: entry.id,
    title: entry.title,
    day,
    endDay: day,
    startTime,
    endTime: fallbackEnd,
    allDay: false,
    location: "",
    color: "indigo",
    notes: entry.details ?? "",
  };
}

export function writeCalendarEvent(event: CalendarEvent): Entry {
  const endDay = effectiveEndDay(event);
  const isMulti = endDay > event.day;
  const startTime = event.allDay
    ? "00:00"
    : minutesToTime(clamp(timeToMinutes(event.startTime), 0, 23 * 60 + 59));
  const startMin = timeToMinutes(startTime);
  const endMin = event.allDay
    ? 24 * 60
    : isMulti
      ? clamp(timeToMinutes(event.endTime), 0, 24 * 60)
      : clamp(
          Math.max(startMin + 1, timeToMinutes(event.endTime)),
          1,
          24 * 60,
        );
  const payload = {
    endDay,
    endTime: minutesToTime(endMin),
    allDay: event.allDay,
    location: event.location.trim(),
    color: event.color,
    notes: event.notes,
  };
  return {
    id: event.id,
    title: event.title.trim(),
    day: event.day,
    starts_at: startTime,
    details: PREFIX + JSON.stringify(payload),
  };
}

/**
 * Compute horizontal spanning bars for all-day events intersecting a 7-day week.
 */
export function layoutAllDayWeek(
  events: readonly CalendarEvent[],
  days: readonly string[],
): { spans: AllDaySpan[]; laneCount: number } {
  if (!days.length) return { spans: [], laneCount: 0 };
  const weekStart = days[0];
  const weekEnd = days[days.length - 1];

  const intersecting = events
    .filter((ev) => {
      if (!ev.allDay) return false;
      const eEnd = effectiveEndDay(ev);
      return ev.day <= weekEnd && eEnd >= weekStart;
    })
    .map((event) => {
      const eEnd = effectiveEndDay(event);
      const startCol = Math.max(0, diffDaysISO(weekStart, event.day));
      const endCol = Math.min(days.length - 1, diffDaysISO(weekStart, eEnd));
      return {
        event,
        startCol,
        endCol,
        span: endCol - startCol + 1,
        continuesLeft: event.day < weekStart,
        continuesRight: eEnd > weekEnd,
      };
    })
    .sort(
      (a, b) =>
        a.startCol - b.startCol ||
        b.span - a.span ||
        a.event.title.localeCompare(b.event.title),
    );

  const laneEnds: number[] = [];
  const spans: AllDaySpan[] = [];
  for (const item of intersecting) {
    let lane = laneEnds.findIndex((lastCol) => lastCol < item.startCol);
    if (lane === -1) {
      lane = laneEnds.length;
      laneEnds.push(item.endCol);
    } else {
      laneEnds[lane] = item.endCol;
    }
    spans.push({
      event: item.event,
      startCol: item.startCol,
      span: item.span,
      continuesLeft: item.continuesLeft,
      continuesRight: item.continuesRight,
      lane,
    });
  }
  return { spans, laneCount: laneEnds.length };
}

/**
 * Lay out timed events (single-day and multi-day segments) overlapping a given day
 * into Google Calendar-style side-by-side / overlapping columns.
 */
export function layoutDayEvents(
  events: readonly CalendarEvent[],
  targetDay?: string,
): PositionedEvent[] {
  const timed: {
    event: CalendarEvent;
    startMin: number;
    endMin: number;
    segmentRole: PositionedEvent["segmentRole"];
  }[] = [];

  for (const event of events) {
    if (event.allDay) continue;
    const endDay = effectiveEndDay(event);

    if (!targetDay || (event.day === targetDay && endDay === targetDay)) {
      const startMin = timeToMinutes(event.startTime);
      const endMin = Math.max(startMin + 1, timeToMinutes(event.endTime));
      timed.push({ event, startMin, endMin, segmentRole: "single" });
      continue;
    }

    if (targetDay < event.day || targetDay > endDay) continue;

    if (targetDay === event.day) {
      const startMin = timeToMinutes(event.startTime);
      timed.push({
        event,
        startMin,
        endMin: 24 * 60,
        segmentRole: "start",
      });
    } else if (targetDay < endDay) {
      timed.push({
        event,
        startMin: 0,
        endMin: 24 * 60,
        segmentRole: "middle",
      });
    } else {
      // targetDay === endDay
      const endMin = timeToMinutes(event.endTime);
      if (endMin <= 0) continue; // Ends cleanly at 12:00 AM of endDay
      timed.push({
        event,
        startMin: 0,
        endMin: Math.max(1, endMin),
        segmentRole: "end",
      });
    }
  }

  timed.sort((a, b) => a.startMin - b.startMin || b.endMin - a.endMin);

  const clusters: (typeof timed)[] = [];
  let clusterEnd = -1;
  for (const item of timed) {
    if (clusters.length === 0 || item.startMin >= clusterEnd) {
      clusters.push([item]);
      clusterEnd = item.endMin;
    } else {
      clusters[clusters.length - 1].push(item);
      clusterEnd = Math.max(clusterEnd, item.endMin);
    }
  }

  const out: PositionedEvent[] = [];
  for (const cluster of clusters) {
    const colEnds: number[] = [];
    const placed: {
      item: (typeof timed)[number];
      col: number;
    }[] = [];

    for (const item of cluster) {
      let col = colEnds.findIndex((end) => end <= item.startMin);
      if (col === -1) {
        col = colEnds.length;
        colEnds.push(item.endMin);
      } else {
        colEnds[col] = item.endMin;
      }
      placed.push({ item, col });
    }

    const totalCols = Math.max(1, colEnds.length);
    for (const { item, col } of placed) {
      out.push({
        event: item.event,
        startMin: item.startMin,
        endMin: item.endMin,
        col,
        cols: totalCols,
        segmentRole: item.segmentRole,
      });
    }
  }
  return out;
}

/**
 * Google Calendar-style cascading horizontal geometry (percentages) for an event
 * in an overlap cluster so stacked events visibly overlap cleanly while staying legible.
 */
export function eventColumnBox(col: number, cols: number): {
  leftPct: number;
  widthPct: number;
  zIndex: number;
} {
  if (cols <= 1) {
    return { leftPct: 0, widthPct: 100, zIndex: 2 };
  }
  const step = 100 / cols;
  const leftPct = col === 0 ? 0 : Math.max(0, col * step - 5);
  const widthPct =
    col === cols - 1
      ? 100 - leftPct
      : Math.min(100 - leftPct, step * 1.35 + (col > 0 ? 5 : 0));
  return { leftPct, widthPct, zIndex: 2 + col };
}

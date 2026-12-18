import type { Entry } from "./entries";

export const CALENDAR_COLORS = [
  { id: "indigo", label: "Indigo", hex: "#818cf8" },
  { id: "sky", label: "Sky", hex: "#38bdf8" },
  { id: "sage", label: "Sage", hex: "#34d399" },
  { id: "amber", label: "Amber", hex: "#fbbf24" },
  { id: "rose", label: "Rose", hex: "#fb7185" },
] as const;

export type CalendarColor = (typeof CALENDAR_COLORS)[number]["id"];

export type CalendarRecurrenceFreq = "daily" | "weekly" | "monthly" | "yearly";

export type CalendarRecurrence = {
  freq: CalendarRecurrenceFreq;
  interval?: number;
  weekdays?: number[];
  monthBy?: "day" | "weekday";
  until?: string;
  count?: number;
  exdates?: string[];
};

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
  recurrence?: CalendarRecurrence | null;
  seriesDay?: string;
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

const RECURRENCE_FREQS = new Set<CalendarRecurrenceFreq>([
  "daily",
  "weekly",
  "monthly",
  "yearly",
]);

function isIsoDate(val: unknown): val is string {
  return typeof val === "string" && /^\d{4}-\d{2}-\d{2}$/.test(val);
}

export function normalizeRecurrence(
  raw: unknown,
  startDay: string,
): CalendarRecurrence | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  if (!RECURRENCE_FREQS.has(r.freq as CalendarRecurrenceFreq)) return null;
  const freq = r.freq as CalendarRecurrenceFreq;
  const interval =
    typeof r.interval === "number" && Number.isFinite(r.interval)
      ? clamp(Math.floor(r.interval), 1, 99)
      : 1;
  const weekdays =
    freq === "weekly" && Array.isArray(r.weekdays)
      ? Array.from(
          new Set(
            r.weekdays.filter(
              (d): d is number => typeof d === "number" && Number.isInteger(d) && d >= 0 && d <= 6,
            ),
          ),
        ).sort((a, b) => a - b)
      : undefined;
  const monthBy =
    freq === "monthly" && r.monthBy === "weekday" ? "weekday" : undefined;
  const count =
    typeof r.count === "number" && Number.isFinite(r.count) && r.count >= 1
      ? clamp(Math.floor(r.count), 1, 999)
      : undefined;
  const until =
    !count && isIsoDate(r.until) && r.until >= startDay ? r.until : undefined;
  const exdates = Array.isArray(r.exdates)
    ? Array.from(new Set(r.exdates.filter(isIsoDate))).sort()
    : undefined;
  return {
    freq,
    ...(interval > 1 ? { interval } : {}),
    ...(weekdays && weekdays.length > 0 ? { weekdays } : {}),
    ...(monthBy ? { monthBy } : {}),
    ...(until ? { until } : {}),
    ...(count ? { count } : {}),
    ...(exdates && exdates.length > 0 ? { exdates } : {}),
  };
}

function dayOfWeekUTC(day: string): number {
  return new Date(day + "T12:00:00Z").getUTCDay();
}

function daysInMonthUTC(year: number, month1to12: number): number {
  return new Date(Date.UTC(year, month1to12, 0)).getUTCDate();
}

function formatYMD(year: number, month1to12: number, day: number): string {
  return `${String(year).padStart(4, "0")}-${String(month1to12).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

function monthlyWeekdayOrdinal(day: string): { weekday: number; nth: number } {
  const [, , d] = day.split("-").map(Number);
  const [y, m] = day.split("-").map(Number);
  const weekday = dayOfWeekUTC(day);
  const dim = daysInMonthUTC(y, m);
  const rawNth = Math.ceil(d / 7);
  const isLast = d + 7 > dim && rawNth >= 5;
  return { weekday, nth: isLast ? -1 : rawNth };
}

function resolveNthWeekdayDom(
  year: number,
  month1to12: number,
  weekday: number,
  nth: number,
): number | null {
  const dim = daysInMonthUTC(year, month1to12);
  if (nth === -1) {
    const lastWd = new Date(Date.UTC(year, month1to12 - 1, dim)).getUTCDay();
    return dim - ((lastWd - weekday + 7) % 7);
  }
  const firstWd = new Date(Date.UTC(year, month1to12 - 1, 1)).getUTCDay();
  const dom = 1 + ((weekday - firstWd + 7) % 7) + (nth - 1) * 7;
  return dom <= dim ? dom : null;
}

const LONG_WEEKDAYS = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
] as const;

const ORDINAL_LABELS: Record<number, string> = {
  1: "first",
  2: "second",
  3: "third",
  4: "fourth",
  [-1]: "last",
};

export function formatMonthlyWeekdayLabel(day: string): string {
  const { weekday, nth } = monthlyWeekdayOrdinal(day);
  return `Monthly on the ${ORDINAL_LABELS[nth] ?? `${nth}th`} ${LONG_WEEKDAYS[weekday]}`;
}

export function expandRecurringEvents(
  events: readonly CalendarEvent[],
  rangeStart: string,
  rangeEnd: string,
): CalendarEvent[] {
  const out: CalendarEvent[] = [];

  for (const ev of events) {
    if (!ev.recurrence) {
      out.push(ev);
      continue;
    }

    const rec = ev.recurrence;
    const spanDays = Math.max(0, diffDaysISO(ev.day, effectiveEndDay(ev)));
    const minOccStart = addDaysISO(rangeStart, -spanDays);
    const maxOccStart = rec.until && rec.until < rangeEnd ? rec.until : rangeEnd;
    if (maxOccStart < ev.day || maxOccStart < minOccStart) continue;

    const ex = rec.exdates ? new Set(rec.exdates) : null;
    const step = Math.max(1, rec.interval ?? 1);
    const maxCount = rec.count;
    const occDays: string[] = [];

    if (rec.freq === "daily") {
      const startK = Math.max(0, Math.ceil(diffDaysISO(ev.day, minOccStart) / step));
      for (let k = startK; ; k++) {
        if (maxCount !== undefined && k >= maxCount) break;
        const occ = addDaysISO(ev.day, k * step);
        if (occ > maxOccStart) break;
        occDays.push(occ);
      }
    } else if (rec.freq === "weekly") {
      const anchorSun = startOfWeekSunday(ev.day);
      const targets =
        rec.weekdays && rec.weekdays.length > 0 ? rec.weekdays : [dayOfWeekUTC(ev.day)];
      if (maxCount !== undefined) {
        let generated = 0;
        for (let w = 0; generated < maxCount; w += step) {
          const weekSun = addDaysISO(anchorSun, w * 7);
          if (weekSun > maxOccStart) break;
          for (const wd of targets) {
            const occ = addDaysISO(weekSun, wd);
            if (occ < ev.day) continue;
            if (generated >= maxCount || occ > maxOccStart) {
              generated = maxCount;
              break;
            }
            generated++;
            if (occ >= minOccStart) occDays.push(occ);
          }
        }
      } else {
        const minWeek = Math.max(
          0,
          Math.floor(diffDaysISO(anchorSun, minOccStart) / (7 * step)) * step,
        );
        for (let w = minWeek; ; w += step) {
          const weekSun = addDaysISO(anchorSun, w * 7);
          if (weekSun > maxOccStart) break;
          for (const wd of targets) {
            const occ = addDaysISO(weekSun, wd);
            if (occ < ev.day || occ < minOccStart) continue;
            if (occ > maxOccStart) continue;
            occDays.push(occ);
          }
        }
      }
    } else if (rec.freq === "monthly") {
      const [baseY, baseM, baseD] = ev.day.split("-").map(Number);
      const useWeekday = rec.monthBy === "weekday";
      const { weekday, nth } = monthlyWeekdayOrdinal(ev.day);
      if (maxCount !== undefined) {
        let generated = 0;
        for (let k = 0; generated < maxCount && k < 5000; k++) {
          const totalM = baseM - 1 + k * step;
          const y = baseY + Math.floor(totalM / 12);
          const m = (totalM % 12) + 1;
          const dom = useWeekday
            ? resolveNthWeekdayDom(y, m, weekday, nth)
            : Math.min(baseD, daysInMonthUTC(y, m));
          if (dom === null) continue;
          const occ = formatYMD(y, m, dom);
          if (occ < ev.day) continue;
          if (occ > maxOccStart) break;
          generated++;
          if (occ >= minOccStart) occDays.push(occ);
        }
      } else {
        const [minY, minM] = minOccStart.split("-").map(Number);
        const monthsSince = Math.max(0, (minY - baseY) * 12 + (minM - baseM));
        const startK = Math.max(0, Math.floor(monthsSince / step));
        for (let k = startK; ; k++) {
          const totalM = baseM - 1 + k * step;
          const y = baseY + Math.floor(totalM / 12);
          const m = (totalM % 12) + 1;
          const dom = useWeekday
            ? resolveNthWeekdayDom(y, m, weekday, nth)
            : Math.min(baseD, daysInMonthUTC(y, m));
          if (dom === null) continue;
          const occ = formatYMD(y, m, dom);
          if (occ > maxOccStart) break;
          if (occ >= ev.day && occ >= minOccStart) occDays.push(occ);
        }
      }
    } else if (rec.freq === "yearly") {
      const [baseY, baseM, baseD] = ev.day.split("-").map(Number);
      const minY = Number(minOccStart.slice(0, 4));
      const startK =
        maxCount !== undefined
          ? 0
          : Math.max(0, Math.floor((minY - baseY) / step));
      for (let k = startK; ; k++) {
        if (maxCount !== undefined && k >= maxCount) break;
        const y = baseY + k * step;
        const dom = Math.min(baseD, daysInMonthUTC(y, baseM));
        const occ = formatYMD(y, baseM, dom);
        if (occ > maxOccStart) break;
        if (occ >= ev.day && occ >= minOccStart) occDays.push(occ);
      }
    }

    for (const occDay of occDays) {
      if (ex?.has(occDay)) continue;
      out.push({
        ...ev,
        day: occDay,
        endDay: addDaysISO(occDay, spanDays),
        seriesDay: ev.day,
      });
    }
  }

  return out;
}

const SHORT_WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;

export function formatRecurrenceSummary(
  recurrence?: CalendarRecurrence | null,
): string {
  if (!recurrence) return "Does not repeat";
  const interval = Math.max(1, recurrence.interval ?? 1);
  if (recurrence.freq === "daily") {
    return interval === 1 ? "Daily" : `Every ${interval} days`;
  }
  if (recurrence.freq === "weekly") {
    const base =
      interval === 1
        ? "Weekly"
        : interval === 2
          ? "Every 2 weeks"
          : `Every ${interval} weeks`;
    if (recurrence.weekdays && recurrence.weekdays.length > 0) {
      return `${base} (${recurrence.weekdays.map((d) => SHORT_WEEKDAYS[d]).join(", ")})`;
    }
    return base;
  }
  if (recurrence.freq === "monthly") {
    return interval === 1 ? "Monthly" : `Every ${interval} months`;
  }
  return interval === 1 ? "Yearly" : `Every ${interval} years`;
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
        recurrence?: unknown;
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
      const recurrence = normalizeRecurrence(parsed.recurrence, day);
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
        ...(recurrence ? { recurrence } : {}),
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
  const recurrence = event.recurrence
    ? normalizeRecurrence(event.recurrence, event.day)
    : null;
  const payload = {
    endDay,
    endTime: minutesToTime(endMin),
    allDay: event.allDay,
    location: event.location.trim(),
    color: event.color,
    notes: event.notes,
    ...(recurrence ? { recurrence } : {}),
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

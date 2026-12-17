import Head from "next/head";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock,
  Plus,
  Trash2,
} from "lucide-react";
import { Modal } from "@/components/homebase/Modal";
import { Skeleton } from "@/components/tools/Skeleton";
import { useRequireAuth } from "@/lib/auth";
import {
  CALENDAR_COLORS,
  addDaysISO,
  addMinutesToTime,
  clamp,
  diffDaysISO,
  effectiveEndDay,
  eventColumnBox,
  formatDurationCompact,
  formatHourLabel,
  formatShortTime,
  formatWeekHeading,
  layoutAllDayWeek,
  layoutDayEvents,
  minutesToTime,
  parseFlexibleTime,
  readCalendarEvent,
  snapMinutes,
  startOfWeekSunday,
  timeToMinutes,
  weekDays,
  writeCalendarEvent,
  type CalendarColor,
  type CalendarEvent,
} from "@/lib/calendar";
import { useEntries } from "@/lib/entries";
import { useToday } from "@/lib/useToday";
import s from "@/styles/calendar.module.css";

const HOUR_PX = 56;
const DAY_MIN = 24 * 60;
const HOURS = Array.from({ length: 24 }, (_, i) => i);

const COLOR_HEX: Record<CalendarColor, string> = Object.fromEntries(
  CALENDAR_COLORS.map((c) => [c.id, c.hex]),
) as Record<CalendarColor, string>;

function emptyEvent(
  day: string,
  startTime = "09:00",
  endTime = "10:00",
  endDay = day,
  allDay = false,
): CalendarEvent {
  return {
    id: -Date.now(),
    title: "",
    day,
    endDay,
    startTime,
    endTime,
    allDay,
    location: "",
    color: "indigo",
    notes: "",
  };
}

function formatTimeOptionLabel(time: string): string {
  if (time === "24:00") return "12:00 AM (midnight)";
  const [hh, mm] = time.slice(0, 5).split(":").map(Number);
  if (!Number.isFinite(hh) || !Number.isFinite(mm)) return time;
  const period = hh >= 12 ? "PM" : "AM";
  const h12 = hh % 12 === 0 ? 12 : hh % 12;
  return `${h12}:${String(mm).padStart(2, "0")} ${period}`;
}

function TimeSelect({
  label,
  value,
  minMinutes = 0,
  maxMinutes = 23 * 60 + 45,
  allowMidnight24 = false,
  durationFromMin,
  onChange,
}: {
  label: string;
  value: string;
  minMinutes?: number;
  maxMinutes?: number;
  allowMidnight24?: boolean;
  durationFromMin?: number;
  onChange: (nextTime: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState(false);
  const [rawText, setRawText] = useState("");
  const wrapRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const options = useMemo(() => {
    const out: string[] = [];
    const start = Math.ceil(minMinutes / 15) * 15;
    for (let m = start; m <= maxMinutes; m += 15) {
      out.push(minutesToTime(m));
    }
    return out;
  }, [maxMinutes, minMinutes]);

  const closestQuarter = useMemo(() => {
    const cur = timeToMinutes(value);
    return options.reduce(
      (best, opt) =>
        Math.abs(timeToMinutes(opt) - cur) < Math.abs(timeToMinutes(best) - cur)
          ? opt
          : best,
      options[0] ?? value,
    );
  }, [options, value]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        setOpen(false);
      }
    };
    window.addEventListener("pointerdown", onDown);
    window.addEventListener("keydown", onKey, true);
    return () => {
      window.removeEventListener("pointerdown", onDown);
      window.removeEventListener("keydown", onKey, true);
    };
  }, [open]);

  useEffect(() => {
    if (!open || !listRef.current) return;
    const targetEl =
      listRef.current.querySelector<HTMLElement>('[aria-selected="true"]') ??
      listRef.current.querySelector<HTMLElement>(
        `[data-opt="${closestQuarter}"]`,
      );
    targetEl?.scrollIntoView({ block: "center" });
  }, [closestQuarter, open]);

  function commitText(text: string) {
    const parsed = parseFlexibleTime(text, allowMidnight24);
    if (!parsed) return;
    const m = timeToMinutes(parsed);
    if (m >= minMinutes && m <= maxMinutes) {
      onChange(parsed);
    }
  }

  return (
    <div ref={wrapRef} className={s.timeField}>
      <span>{label}</span>
      <div className={s.timeInputWrap}>
        <Clock size={15} className={s.timeClockIcon} />
        <input
          ref={inputRef}
          type="text"
          aria-label={label}
          className={s.hbFormTimeOverride}
          placeholder="9:07 AM"
          value={editing ? rawText : formatTimeOptionLabel(value)}
          onFocus={(e) => {
            setEditing(true);
            setRawText(formatTimeOptionLabel(value));
            requestAnimationFrame(() => e.target.select());
          }}
          onChange={(e) => {
            const next = e.target.value;
            setRawText(next);
            commitText(next);
          }}
          onBlur={() => {
            commitText(rawText);
            setEditing(false);
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              commitText(rawText);
              setEditing(false);
              setOpen(false);
              inputRef.current?.blur();
            } else if (e.key === "ArrowDown") {
              e.preventDefault();
              setOpen(true);
            }
          }}
        />
        <button
          type="button"
          className={s.timeDropBtn}
          aria-label={`Choose ${label.toLowerCase()} presets`}
          aria-haspopup="listbox"
          aria-expanded={open}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => setOpen((o) => !o)}
        >
          <ChevronDown size={15} className={s.timeChevron} />
        </button>
      </div>

      <AnimatePresence>
        {open && (
          <motion.div
            ref={listRef}
            role="listbox"
            aria-label={label}
            className={s.timePopover}
            initial={{ opacity: 0, y: -4, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -4, scale: 0.98 }}
            transition={{ duration: 0.14, ease: "easeOut" }}
          >
            {options.map((opt) => {
              const optMin = timeToMinutes(opt);
              const dur =
                durationFromMin !== undefined && optMin > durationFromMin
                  ? formatDurationCompact(optMin - durationFromMin)
                  : "";
              return (
                <button
                  key={opt}
                  type="button"
                  role="option"
                  data-opt={opt}
                  aria-selected={opt === value}
                  className={s.timeOption}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    onChange(opt);
                    setRawText(formatTimeOptionLabel(opt));
                    setEditing(false);
                    setOpen(false);
                  }}
                >
                  <span>{formatTimeOptionLabel(opt)}</span>
                  {dur && <span className={s.timeDur}>{dur}</span>}
                </button>
              );
            })}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

type CreatingDrag =
  | {
      kind: "timed";
      originDay: string;
      originMin: number;
      curDay: string;
      curMin: number;
    }
  | {
      kind: "allday";
      originDay: string;
      curDay: string;
    };

type EventDrag = {
  event: CalendarEvent;
  mode: "move" | "resize";
  startClientX: number;
  startClientY: number;
  anchorDay: string;
  origDay: string;
  origEndDay: string;
  origStartMin: number;
  origEndMin: number;
  curDay: string;
  curEndDay: string;
  curStartMin: number;
  curEndMin: number;
  moved: boolean;
};

function resolveTimedCreation(drag: Extract<CreatingDrag, { kind: "timed" }>) {
  if (drag.originDay === drag.curDay) {
    const sMin = Math.min(drag.originMin, drag.curMin);
    const rawE = Math.max(drag.originMin, drag.curMin);
    const eMin = rawE - sMin < 15 ? clamp(sMin + 60, 15, DAY_MIN) : rawE;
    return {
      day: drag.originDay,
      endDay: drag.originDay,
      startMin: sMin,
      endMin: eMin,
    };
  }
  const forward = drag.curDay > drag.originDay;
  return {
    day: forward ? drag.originDay : drag.curDay,
    endDay: forward ? drag.curDay : drag.originDay,
    startMin: forward ? drag.originMin : drag.curMin,
    endMin: forward ? drag.curMin : drag.originMin,
  };
}

export default function CalendarPage() {
  const { loading } = useRequireAuth();
  const { query, save, items } = useEntries("calendar");
  const today = useToday();

  const [weekNav, setWeekNav] = useState<{ anchor: string; dir: -1 | 0 | 1 }>({
    anchor: today,
    dir: 0,
  });
  const [draft, setDraft] = useState<CalendarEvent | null>(null);
  const [pendingSaves, setPendingSaves] = useState<Record<number, CalendarEvent>>(
    {},
  );
  const [nowMinutes, setNowMinutes] = useState(() => {
    const d = new Date();
    return d.getHours() * 60 + d.getMinutes();
  });

  const [creating, setCreating] = useState<CreatingDrag | null>(null);
  const [draggingEvent, setDraggingEvent] = useState<EventDrag | null>(null);

  const scrollRef = useRef<HTMLDivElement>(null);
  const gridBodyRef = useRef<HTMLDivElement>(null);
  const scrolledOnce = useRef(false);
  const pointerPosRef = useRef<{ x: number; y: number } | null>(null);
  const days = useMemo(() => weekDays(weekNav.anchor), [weekNav.anchor]);
  const daysRef = useRef(days);
  useEffect(() => {
    daysRef.current = days;
  }, [days]);

  const navigateWeek = useCallback((nextAnchor: string) => {
    setWeekNav((prev) => {
      const prevSun = startOfWeekSunday(prev.anchor);
      const nextSun = startOfWeekSunday(nextAnchor);
      const dir: -1 | 0 | 1 =
        nextSun === prevSun ? 0 : nextSun > prevSun ? 1 : -1;
      return { anchor: nextAnchor, dir };
    });
  }, []);

  const creatingRef = useRef<CreatingDrag | null>(null);
  const draggingRef = useRef<EventDrag | null>(null);

  useEffect(() => {
    if (!query.isPending && !scrolledOnce.current && scrollRef.current) {
      scrolledOnce.current = true;
      scrollRef.current.scrollTop = 7 * HOUR_PX - 12;
    }
  }, [query.isPending]);

  useEffect(() => {
    const id = window.setInterval(() => {
      const d = new Date();
      setNowMinutes(d.getHours() * 60 + d.getMinutes());
    }, 60000);
    return () => window.clearInterval(id);
  }, []);

  const events = useMemo(
    () => items.map((entry) => pendingSaves[entry.id] ?? readCalendarEvent(entry)),
    [items, pendingSaves],
  );

  const effectiveEvents = useMemo(() => {
    if (!draggingEvent) return events;
    return events.map((ev) =>
      ev.id === draggingEvent.event.id
        ? {
            ...ev,
            day: draggingEvent.curDay,
            endDay: draggingEvent.curEndDay,
            startTime: minutesToTime(draggingEvent.curStartMin),
            endTime: minutesToTime(draggingEvent.curEndMin),
          }
        : ev,
    );
  }, [draggingEvent, events]);

  const allDayLayout = useMemo(
    () => layoutAllDayWeek(effectiveEvents, days),
    [days, effectiveEvents],
  );

  const gutterWidth = useCallback(() => {
    const gutterEl = gridBodyRef.current?.firstElementChild;
    return gutterEl ? gutterEl.getBoundingClientRect().width : 58;
  }, []);

  const minutesFromClientY = useCallback(
    (clientY: number, allowEndOfDay: boolean): number => {
      const rect = gridBodyRef.current?.getBoundingClientRect();
      if (!rect) return 9 * 60;
      const relY = clientY - rect.top;
      return clamp(
        snapMinutes((relY / HOUR_PX) * 60, 15),
        0,
        allowEndOfDay ? DAY_MIN : DAY_MIN - 15,
      );
    },
    [],
  );

  const dayIdxFromClientX = useCallback(
    (clientX: number): number => {
      const rect = gridBodyRef.current?.getBoundingClientRect();
      if (!rect) return 0;
      const gutter = gutterWidth();
      const colW = (rect.width - gutter) / 7;
      return clamp(Math.floor((clientX - rect.left - gutter) / colW), 0, 6);
    },
    [gutterWidth],
  );

  const applyDragPointer = useCallback(
    (clientX: number, clientY: number, updateDay = true) => {
      const c = creatingRef.current;
      if (c) {
        const hoverDay = updateDay
          ? (daysRef.current[dayIdxFromClientX(clientX)] ?? c.curDay)
          : c.curDay;
        if (c.kind === "allday") {
          const next: CreatingDrag = { ...c, curDay: hoverDay };
          creatingRef.current = next;
          setCreating(next);
          return;
        }
        const curMin = minutesFromClientY(clientY, true);
        const next: CreatingDrag = { ...c, curDay: hoverDay, curMin };
        creatingRef.current = next;
        setCreating(next);
        return;
      }

      const d = draggingRef.current;
      if (!d) return;

      const dx = clientX - d.startClientX;
      const dy = clientY - d.startClientY;
      const moved = d.moved || Math.hypot(dx, dy) > 5;
      const deltaMin = snapMinutes((dy / HOUR_PX) * 60, 15);
      const hoverDay = updateDay
        ? (daysRef.current[dayIdxFromClientX(clientX)] ?? d.curDay)
        : d.curDay;

      if (d.mode === "resize") {
        const endDay = hoverDay >= d.origDay ? hoverDay : d.origDay;
        const rawEnd = minutesFromClientY(clientY, true);
        const nextEnd =
          endDay === d.origDay
            ? clamp(rawEnd, d.origStartMin + 15, DAY_MIN)
            : clamp(rawEnd, 15, DAY_MIN);
        const updated: EventDrag = {
          ...d,
          curEndDay: endDay,
          curEndMin: nextEnd,
          moved,
        };
        draggingRef.current = updated;
        setDraggingEvent(updated);
        return;
      }

      if (d.event.allDay) {
        const dayShift = diffDaysISO(d.anchorDay, hoverDay);
        const updated: EventDrag = {
          ...d,
          curDay: addDaysISO(d.origDay, dayShift),
          curEndDay: addDaysISO(d.origEndDay, dayShift),
          moved,
        };
        draggingRef.current = updated;
        setDraggingEvent(updated);
        return;
      }

      const dayShift = diffDaysISO(d.anchorDay, hoverDay);
      const spanDays = diffDaysISO(d.origDay, d.origEndDay);
      const baseDay = addDaysISO(d.origDay, dayShift);
      const baseEndDay = addDaysISO(d.origEndDay, dayShift);

      if (spanDays === 0) {
        const duration = d.origEndMin - d.origStartMin;
        const nextStart = clamp(d.origStartMin + deltaMin, 0, DAY_MIN - duration);
        const updated: EventDrag = {
          ...d,
          curDay: baseDay,
          curEndDay: baseEndDay,
          curStartMin: nextStart,
          curEndMin: nextStart + duration,
          moved,
        };
        draggingRef.current = updated;
        setDraggingEvent(updated);
        return;
      }

      // Multi-day timed event: preserve exact continuous duration across midnight
      const totalDuration = spanDays * DAY_MIN + (d.origEndMin - d.origStartMin);
      const shiftedStart = d.origStartMin + deltaMin;
      const startDayCarry = Math.floor(shiftedStart / DAY_MIN);
      const curStartMin = shiftedStart - startDayCarry * DAY_MIN;
      const curDay = addDaysISO(baseDay, startDayCarry);

      const endTotal = curStartMin + totalDuration;
      const endDayCarry = Math.floor((endTotal - 1) / DAY_MIN);
      const curEndMin = endTotal - endDayCarry * DAY_MIN;
      const curEndDay = addDaysISO(curDay, Math.max(0, endDayCarry));

      const updated: EventDrag = {
        ...d,
        curDay,
        curEndDay,
        curStartMin,
        curEndMin,
        moved,
      };
      draggingRef.current = updated;
      setDraggingEvent(updated);
    },
    [dayIdxFromClientX, minutesFromClientY],
  );

  const isDraggingAny = Boolean(creating || draggingEvent);
  useEffect(() => {
    if (!isDraggingAny) return;

    let rafId = 0;
    let edgeTimer: number | null = null;
    let edgeDir: -1 | 0 | 1 = 0;

    const autoScrollStep = () => {
      const pos = pointerPosRef.current;
      const scroller = scrollRef.current;
      const c = creatingRef.current;
      const d = draggingRef.current;
      const needsVerticalScroll =
        (c && c.kind === "timed") || (d && !d.event.allDay);
      if (pos && scroller && needsVerticalScroll) {
        const rect = scroller.getBoundingClientRect();
        const topZone = rect.top + 96;
        const botZone = rect.bottom - 36;
        let speed = 0;
        if (pos.y < topZone && pos.y >= rect.top - 40) {
          speed = -Math.max(4, Math.min(18, (topZone - pos.y) * 0.35));
        } else if (pos.y > botZone && pos.y <= rect.bottom + 40) {
          speed = Math.max(4, Math.min(18, (pos.y - botZone) * 0.35));
        }
        if (speed !== 0) {
          scroller.scrollTop += speed;
          applyDragPointer(pos.x, pos.y, false);
        }
      }
      rafId = window.requestAnimationFrame(autoScrollStep);
    };
    rafId = window.requestAnimationFrame(autoScrollStep);

    const checkWeekEdge = (clientX: number) => {
      const gridRect = gridBodyRef.current?.getBoundingClientRect();
      const d = draggingRef.current;
      const c = creatingRef.current;
      const active =
        (d && d.moved) || (c && (c.kind === "allday" || c.curDay !== c.originDay));
      if (!active || !gridRect) {
        if (edgeTimer !== null) {
          window.clearInterval(edgeTimer);
          edgeTimer = null;
          edgeDir = 0;
        }
        return;
      }
      const gutter = gutterWidth();
      const nextEdge: -1 | 0 | 1 =
        clientX > gridRect.right - 2
          ? 1
          : clientX < gridRect.left + gutter + 2
            ? -1
            : 0;
      if (nextEdge !== edgeDir) {
        if (edgeTimer !== null) {
          window.clearInterval(edgeTimer);
          edgeTimer = null;
        }
        edgeDir = nextEdge;
        if (edgeDir !== 0) {
          const stepDir = edgeDir;
          edgeTimer = window.setInterval(() => {
            setWeekNav((prev) => {
              const nextAnchor = addDaysISO(prev.anchor, stepDir * 7);
              const nextWeek = weekDays(nextAnchor);
              const edgeDay =
                stepDir > 0 ? nextWeek[0] : nextWeek[nextWeek.length - 1];
              const cur = draggingRef.current;
              if (cur) {
                if (cur.mode === "resize") {
                  const endDay = edgeDay >= cur.origDay ? edgeDay : cur.origDay;
                  const updated: EventDrag = { ...cur, curEndDay: endDay };
                  draggingRef.current = updated;
                  setDraggingEvent(updated);
                } else {
                  const span = diffDaysISO(cur.origDay, cur.origEndDay);
                  const nextDay = edgeDay;
                  const updated: EventDrag = {
                    ...cur,
                    curDay: nextDay,
                    curEndDay: addDaysISO(nextDay, span),
                  };
                  draggingRef.current = updated;
                  setDraggingEvent(updated);
                }
              }
              const cr = creatingRef.current;
              if (cr) {
                const updatedC: CreatingDrag = { ...cr, curDay: edgeDay };
                creatingRef.current = updatedC;
                setCreating(updatedC);
              }
              return { anchor: nextAnchor, dir: stepDir };
            });
          }, 600);
        }
      }
    };

    const onMove = (e: PointerEvent) => {
      pointerPosRef.current = { x: e.clientX, y: e.clientY };
      applyDragPointer(e.clientX, e.clientY);
      checkWeekEdge(e.clientX);
    };

    const finishDrag = () => {
      pointerPosRef.current = null;
      if (edgeTimer !== null) {
        window.clearInterval(edgeTimer);
        edgeTimer = null;
      }

      const c = creatingRef.current;
      if (c) {
        creatingRef.current = null;
        setCreating(null);
        if (c.kind === "allday") {
          const day = c.originDay <= c.curDay ? c.originDay : c.curDay;
          const endDay = c.originDay <= c.curDay ? c.curDay : c.originDay;
          setDraft(emptyEvent(day, "00:00", "24:00", endDay, true));
        } else {
          const box = resolveTimedCreation(c);
          setDraft(
            emptyEvent(
              box.day,
              minutesToTime(box.startMin),
              minutesToTime(box.endMin),
              box.endDay,
              false,
            ),
          );
        }
        return;
      }

      const d = draggingRef.current;
      if (!d) return;
      draggingRef.current = null;

      if (!d.moved) {
        setDraggingEvent(null);
        setDraft(d.event);
        return;
      }

      const updated: CalendarEvent = {
        ...d.event,
        day: d.curDay,
        endDay: d.curEndDay,
        startTime: d.event.allDay
          ? d.event.startTime
          : minutesToTime(d.curStartMin),
        endTime: d.event.allDay
          ? d.event.endTime
          : minutesToTime(d.curEndMin),
      };

      setPendingSaves((prev) => ({ ...prev, [updated.id]: updated }));
      setDraggingEvent(null);
      save.mutate(
        { item: writeCalendarEvent(updated) },
        {
          onSettled: () => {
            setPendingSaves((prev) => {
              if (!(updated.id in prev)) return prev;
              const next = { ...prev };
              delete next[updated.id];
              return next;
            });
          },
        },
      );
    };

    const onCancel = () => {
      pointerPosRef.current = null;
      creatingRef.current = null;
      draggingRef.current = null;
      setCreating(null);
      setDraggingEvent(null);
    };

    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", finishDrag);
    window.addEventListener("pointercancel", onCancel);
    return () => {
      window.cancelAnimationFrame(rafId);
      if (edgeTimer !== null) window.clearInterval(edgeTimer);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", finishDrag);
      window.removeEventListener("pointercancel", onCancel);
    };
  }, [applyDragPointer, gutterWidth, isDraggingAny, save]);

  function startTimedCreate(day: string, e: ReactPointerEvent<HTMLDivElement>) {
    if (e.button !== 0 || e.target !== e.currentTarget) return;
    e.preventDefault();
    pointerPosRef.current = { x: e.clientX, y: e.clientY };
    const min = minutesFromClientY(e.clientY, false);
    const next: CreatingDrag = {
      kind: "timed",
      originDay: day,
      originMin: min,
      curDay: day,
      curMin: clamp(min + 60, 15, DAY_MIN),
    };
    creatingRef.current = next;
    setCreating(next);
  }

  function startAllDayCreate(e: ReactPointerEvent<HTMLDivElement>) {
    if (e.button !== 0) return;
    if ((e.target as HTMLElement).closest("button")) return;
    e.preventDefault();
    pointerPosRef.current = { x: e.clientX, y: e.clientY };
    const colIdx = dayIdxFromClientX(e.clientX);
    const day = days[colIdx] ?? today;
    const next: CreatingDrag = {
      kind: "allday",
      originDay: day,
      curDay: day,
    };
    creatingRef.current = next;
    setCreating(next);
  }

  function startEventDrag(
    ev: CalendarEvent,
    mode: "move" | "resize",
    anchorDay: string,
    e: ReactPointerEvent<HTMLElement>,
  ) {
    if (e.button !== 0) return;
    e.stopPropagation();
    e.preventDefault();
    pointerPosRef.current = { x: e.clientX, y: e.clientY };
    const endDay = effectiveEndDay(ev);
    const startMin = timeToMinutes(ev.startTime);
    const endMin =
      endDay > ev.day
        ? timeToMinutes(ev.endTime)
        : Math.max(startMin + 15, timeToMinutes(ev.endTime));
    const next: EventDrag = {
      event: ev,
      mode,
      startClientX: e.clientX,
      startClientY: e.clientY,
      anchorDay,
      origDay: ev.day,
      origEndDay: endDay,
      origStartMin: startMin,
      origEndMin: endMin,
      curDay: ev.day,
      curEndDay: endDay,
      curStartMin: startMin,
      curEndMin: endMin,
      moved: false,
    };
    draggingRef.current = next;
    setDraggingEvent(next);
  }

  function submitDraft(e: FormEvent) {
    e.preventDefault();
    if (!draft?.title.trim()) return;
    const savedDraft: CalendarEvent = {
      ...draft,
      endDay: effectiveEndDay(draft),
    };
    if (savedDraft.id > 0) {
      setPendingSaves((prev) => ({ ...prev, [savedDraft.id]: savedDraft }));
    }
    setDraft(null);
    save.mutate(
      { item: writeCalendarEvent(savedDraft) },
      {
        onSettled: () => {
          if (savedDraft.id > 0) {
            setPendingSaves((prev) => {
              if (!(savedDraft.id in prev)) return prev;
              const next = { ...prev };
              delete next[savedDraft.id];
              return next;
            });
          }
        },
        onError: () => {
          setDraft(savedDraft);
        },
      },
    );
  }

  const timedCreationBox = useMemo(() => {
    if (!creating || creating.kind !== "timed") return null;
    return resolveTimedCreation(creating);
  }, [creating]);

  const allDayDraftSpan = useMemo(() => {
    if (!creating || creating.kind !== "allday" || !days.length) return null;
    const d1 = creating.originDay <= creating.curDay ? creating.originDay : creating.curDay;
    const d2 = creating.originDay <= creating.curDay ? creating.curDay : creating.originDay;
    const startCol = clamp(diffDaysISO(days[0], d1), 0, 6);
    const endCol = clamp(diffDaysISO(days[0], d2), 0, 6);
    return {
      startCol,
      span: endCol - startCol + 1,
      label:
        startCol === endCol
          ? new Date(d1 + "T12:00:00").toLocaleDateString("en-US", {
              month: "short",
              day: "numeric",
            })
          : `${new Date(d1 + "T12:00:00").toLocaleDateString("en-US", {
              month: "short",
              day: "numeric",
            })} – ${new Date(d2 + "T12:00:00").toLocaleDateString("en-US", {
              month: "short",
              day: "numeric",
            })}`,
    };
  }, [creating, days]);

  const weekHeading = formatWeekHeading(days);
  const draftEndDay = draft ? effectiveEndDay(draft) : today;
  const draftSameDay = !draft || draftEndDay === draft.day;
  const draftStartMin = draft ? timeToMinutes(draft.startTime) : 9 * 60;

  return (
    <main className={"hb-page " + s.page}>
      <Head>
        <title>Smart Calendar · Homebase</title>
      </Head>

      <header className={s.header}>
        <div className={s.titleGroup}>
          <h1>Smart Calendar</h1>
          <div className={s.navGroup}>
            <button
              type="button"
              className="hb-secondary"
              onClick={() => navigateWeek(today)}
            >
              Today
            </button>
            <button
              type="button"
              className={s.iconBtn}
              aria-label="Previous week"
              onClick={() => navigateWeek(addDaysISO(weekNav.anchor, -7))}
            >
              <ChevronLeft size={16} />
            </button>
            <button
              type="button"
              className={s.iconBtn}
              aria-label="Next week"
              onClick={() => navigateWeek(addDaysISO(weekNav.anchor, 7))}
            >
              <ChevronRight size={16} />
            </button>
            <motion.h2
              key={weekHeading}
              initial={
                weekNav.dir === 0
                  ? false
                  : { opacity: 0.4, y: weekNav.dir * 4 }
              }
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.2, ease: "easeOut" }}
              className={s.weekLabel}
            >
              {weekHeading}
            </motion.h2>
          </div>
        </div>
        <button
          type="button"
          className="hb-primary"
          onClick={() => setDraft(emptyEvent(today))}
        >
          <Plus size={16} />
          New event
        </button>
      </header>

      {loading || query.isPending ? (
        <Skeleton className="h-96" />
      ) : query.isLoadingError ? (
        <button className="hb-secondary" onClick={() => query.refetch()}>
          Retry loading calendar
        </button>
      ) : (
        <section className={"panel " + s.calShell} aria-label="Weekly calendar">
          <div ref={scrollRef} className={s.scrollArea}>
            <motion.div
              key={days[0]}
              initial={
                weekNav.dir === 0
                  ? false
                  : { opacity: 0.35, x: weekNav.dir * 32 }
              }
              animate={{ opacity: 1, x: 0 }}
              transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
              className={s.gridCanvas}
            >
              {/* Sticky 7-day header */}
              <div className={s.dayHeaderRow}>
                <div className={s.gutterHead} />
                {days.map((day) => {
                  const dt = new Date(day + "T12:00:00");
                  return (
                    <div
                      key={day}
                      className={s.dayHead}
                      data-today={day === today}
                    >
                      <span className={s.dayDow}>
                        {dt.toLocaleDateString("en-US", { weekday: "short" })}
                      </span>
                      <span className={s.dayNum}>{dt.getDate()}</span>
                    </div>
                  );
                })}
              </div>

              {/* Multi-day & All-day spanning row */}
              <div className={s.allDayRow}>
                <div className={s.allDayGutter}>All day</div>
                <div
                  className={s.allDayTrack}
                  style={{
                    minHeight: Math.max(
                      32,
                      (allDayLayout.laneCount + (allDayDraftSpan ? 1 : 0)) * 27 + 6,
                    ),
                  }}
                  onPointerDown={startAllDayCreate}
                >
                  {days.map((day) => (
                    <div key={day} className={s.allDayBgCell} />
                  ))}
                  <div className={s.allDaySpans}>
                    {allDayLayout.spans.map((span) => (
                      <button
                        key={span.event.id}
                        type="button"
                        className={s.allDayChip}
                        data-cont-left={span.continuesLeft}
                        data-cont-right={span.continuesRight}
                        style={{
                          gridColumn: `${span.startCol + 1} / span ${span.span}`,
                          gridRow: span.lane + 1,
                          ["--ev-color" as string]: COLOR_HEX[span.event.color],
                        }}
                        onPointerDown={(e) =>
                          startEventDrag(
                            span.event,
                            "move",
                            days[span.startCol] ?? span.event.day,
                            e,
                          )
                        }
                        onKeyDown={(e) => {
                          if (e.key === "Enter" || e.key === " ") {
                            e.preventDefault();
                            setDraft(span.event);
                          }
                        }}
                      >
                        {span.event.title}
                      </button>
                    ))}
                    {allDayDraftSpan && (
                      <div
                        className={s.allDayDraftBar}
                        style={{
                          gridColumn: `${allDayDraftSpan.startCol + 1} / span ${allDayDraftSpan.span}`,
                          gridRow: allDayLayout.laneCount + 1,
                        }}
                      >
                        {allDayDraftSpan.label}
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {/* 24-hour time grid */}
              <div ref={gridBodyRef} className={s.timeBody}>
                <div className={s.timeGutter}>
                  {HOURS.map((hour) =>
                    hour === 0 ? null : (
                      <span
                        key={hour}
                        className={s.hourLabel}
                        style={{ top: hour * HOUR_PX }}
                      >
                        {formatHourLabel(hour)}
                      </span>
                    ),
                  )}
                </div>

                {days.map((day) => {
                  const positioned = layoutDayEvents(effectiveEvents, day);

                  let draftSegment: {
                    sMin: number;
                    eMin: number;
                    showLabel: boolean;
                    labelText: string;
                  } | null = null;
                  if (
                    timedCreationBox &&
                    day >= timedCreationBox.day &&
                    day <= timedCreationBox.endDay
                  ) {
                    const isStart = day === timedCreationBox.day;
                    const isEnd = day === timedCreationBox.endDay;
                    const sMin = isStart ? timedCreationBox.startMin : 0;
                    const eMin = isEnd ? timedCreationBox.endMin : DAY_MIN;
                    if (isStart || eMin > 0) {
                      draftSegment = {
                        sMin,
                        eMin: Math.max(sMin + 15, eMin),
                        showLabel: isStart,
                        labelText:
                          timedCreationBox.day === timedCreationBox.endDay
                            ? `${formatShortTime(minutesToTime(timedCreationBox.startMin))} – ${formatShortTime(minutesToTime(timedCreationBox.endMin))}`
                            : `${formatShortTime(minutesToTime(timedCreationBox.startMin))} → ${formatShortTime(minutesToTime(timedCreationBox.endMin))}`,
                      };
                    }
                  }

                  return (
                    <div
                      key={day}
                      className={s.dayCol}
                      data-today={day === today}
                      onPointerDown={(e) => startTimedCreate(day, e)}
                    >
                      {HOURS.map((hour) => (
                        <div key={hour}>
                          <div
                            className={s.hourLine}
                            style={{ top: hour * HOUR_PX }}
                          />
                          <div
                            className={s.halfHourLine}
                            style={{ top: hour * HOUR_PX + HOUR_PX / 2 }}
                          />
                        </div>
                      ))}

                      {day === today && (
                        <div
                          className={s.nowLine}
                          style={{ top: (nowMinutes / 60) * HOUR_PX }}
                        >
                          <span className={s.nowDot} />
                        </div>
                      )}

                      {draftSegment && (
                        <div
                          className={s.draftRange}
                          style={{
                            top: (draftSegment.sMin / 60) * HOUR_PX,
                            height: Math.max(
                              18,
                              ((draftSegment.eMin - draftSegment.sMin) / 60) *
                                HOUR_PX,
                            ),
                          }}
                        >
                          {draftSegment.showLabel ? draftSegment.labelText : ""}
                        </div>
                      )}

                      {positioned.map(
                        ({
                          event: ev,
                          startMin,
                          endMin,
                          col,
                          cols,
                          segmentRole,
                        }) => {
                          const isDrag = draggingEvent?.event.id === ev.id;
                          const top = (startMin / 60) * HOUR_PX;
                          const height = Math.max(
                            18,
                            ((endMin - startMin) / 60) * HOUR_PX - 1,
                          );
                          const { leftPct, widthPct, zIndex } = eventColumnBox(
                            col,
                            cols,
                          );
                          const canResize =
                            segmentRole === "single" || segmentRole === "end";
                          const showTime =
                            height >= 36 &&
                            (segmentRole === "single" || segmentRole === "start");
                          const timeSummary =
                            segmentRole === "single"
                              ? `${formatShortTime(ev.startTime)} – ${formatShortTime(ev.endTime)}`
                              : `Starts ${formatShortTime(ev.startTime)}`;
                          return (
                            <div
                              key={`${ev.id}-${day}`}
                              role="button"
                              tabIndex={0}
                              data-dragging={isDrag}
                              data-overlap={cols > 1}
                              data-role={segmentRole}
                              className={s.eventBlock}
                              style={{
                                top,
                                height,
                                left: `calc(${leftPct}% + 2px)`,
                                width: `calc(${widthPct}% - 4px)`,
                                zIndex,
                                ["--ev-color" as string]: COLOR_HEX[ev.color],
                              }}
                              onPointerDown={(e) =>
                                startEventDrag(ev, "move", day, e)
                              }
                              onKeyDown={(e) => {
                                if (e.key === "Enter" || e.key === " ") {
                                  e.preventDefault();
                                  setDraft(ev);
                                }
                              }}
                            >
                              <span className={s.eventTitle}>
                                {segmentRole === "end" && height >= 20
                                  ? `${ev.title} (until ${formatShortTime(ev.endTime)})`
                                  : ev.title}
                              </span>
                              {showTime && (
                                <span className={s.eventTime}>
                                  {timeSummary}
                                  {ev.location ? ` · ${ev.location}` : ""}
                                </span>
                              )}
                              {canResize && (
                                <span
                                  className={s.resizeHandle}
                                  onPointerDown={(e) =>
                                    startEventDrag(ev, "resize", day, e)
                                  }
                                />
                              )}
                            </div>
                          );
                        },
                      )}
                    </div>
                  );
                })}
              </div>
            </motion.div>
          </div>
        </section>
      )}

      {draft && (
        <Modal
          title={draft.id > 0 ? "Edit event" : "New event"}
          close={() => setDraft(null)}
        >
          <form className="hb-form" onSubmit={submitDraft}>
            <label>
              Title
              <input
                data-focus
                required
                maxLength={180}
                placeholder="Add title"
                value={draft.title}
                onChange={(e) => setDraft({ ...draft, title: e.target.value })}
              />
            </label>
            <div className={s.formRow}>
              <label>
                Start date
                <input
                  required
                  type="date"
                  value={draft.day}
                  onChange={(e) => {
                    const nextDay = e.target.value;
                    const curEnd = effectiveEndDay(draft);
                    setDraft({
                      ...draft,
                      day: nextDay,
                      endDay: curEnd < nextDay ? nextDay : curEnd,
                    });
                  }}
                />
              </label>
              <label>
                End date
                <input
                  required
                  type="date"
                  min={draft.day}
                  value={draftEndDay}
                  onChange={(e) => {
                    const nextEndRaw = e.target.value;
                    const nextEnd = nextEndRaw < draft.day ? draft.day : nextEndRaw;
                    const fixedEndTime =
                      nextEnd === draft.day &&
                      timeToMinutes(draft.endTime) <= draftStartMin
                        ? addMinutesToTime(draft.startTime, 60)
                        : draft.endTime;
                    setDraft({
                      ...draft,
                      endDay: nextEnd,
                      endTime: fixedEndTime,
                    });
                  }}
                />
              </label>
            </div>
            <div>
              <div
                className={s.checkRow}
                onClick={() => setDraft({ ...draft, allDay: !draft.allDay })}
              >
                <span>All-day event</span>
                <button
                  type="button"
                  role="switch"
                  aria-checked={draft.allDay}
                  aria-label="All-day event"
                  className={s.allDaySwitch}
                  onClick={(e) => {
                    e.stopPropagation();
                    setDraft({ ...draft, allDay: !draft.allDay });
                  }}
                >
                  <motion.span
                    className={s.allDayThumb}
                    animate={{ x: draft.allDay ? 17 : 0 }}
                    transition={{ type: "spring", stiffness: 520, damping: 32 }}
                  />
                </button>
              </div>
              <AnimatePresence initial={false}>
                {!draft.allDay && (
                  <motion.div
                    key="timed-row"
                    initial={{ opacity: 0, height: 0, overflow: "hidden" }}
                    animate={{
                      opacity: 1,
                      height: "auto",
                      transitionEnd: { overflow: "visible" },
                    }}
                    exit={{ opacity: 0, height: 0, overflow: "hidden" }}
                    transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
                  >
                    <div className={s.formRow} style={{ paddingTop: 14 }}>
                      <TimeSelect
                        label="Start time"
                        value={draft.startTime}
                        maxMinutes={23 * 60 + 59}
                        onChange={(nextStart) => {
                          const nextEnd =
                            draftSameDay &&
                            timeToMinutes(draft.endTime) <=
                              timeToMinutes(nextStart)
                              ? addMinutesToTime(nextStart, 60)
                              : draft.endTime;
                          setDraft({
                            ...draft,
                            startTime: nextStart,
                            endTime: nextEnd,
                          });
                        }}
                      />
                      <TimeSelect
                        label="End time"
                        value={draft.endTime}
                        minMinutes={draftSameDay ? draftStartMin + 1 : 0}
                        maxMinutes={24 * 60}
                        allowMidnight24
                        durationFromMin={
                          draftSameDay ? draftStartMin : undefined
                        }
                        onChange={(nextEnd) =>
                          setDraft({ ...draft, endTime: nextEnd })
                        }
                      />
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
            <div className={s.colorRow} role="group" aria-label="Event color">
              {CALENDAR_COLORS.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  className={s.colorDot}
                  style={{ backgroundColor: c.hex }}
                  aria-label={c.label}
                  aria-pressed={draft.color === c.id}
                  onClick={() => setDraft({ ...draft, color: c.id })}
                />
              ))}
            </div>
            <label>
              Location
              <input
                maxLength={240}
                placeholder="Optional location or link"
                value={draft.location}
                onChange={(e) =>
                  setDraft({ ...draft, location: e.target.value })
                }
              />
            </label>
            <label>
              Notes
              <textarea
                rows={3}
                maxLength={20000}
                value={draft.notes}
                onChange={(e) => setDraft({ ...draft, notes: e.target.value })}
              />
            </label>
            <button
              className="hb-primary"
              disabled={save.isPending || !draft.title.trim()}
            >
              Save event
            </button>
            {draft.id > 0 && (
              <button
                type="button"
                className="hb-secondary"
                disabled={save.isPending}
                onClick={() => {
                  if (confirm("Delete this event?")) {
                    save.mutate(
                      { item: writeCalendarEvent(draft), remove: true },
                      { onSuccess: () => setDraft(null) },
                    );
                  }
                }}
              >
                <Trash2 size={16} />
                Delete event
              </button>
            )}
          </form>
        </Modal>
      )}
    </main>
  );
}

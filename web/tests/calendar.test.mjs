import { test } from "node:test";
import assert from "node:assert/strict";
import {
  eventColumnBox,
  expandRecurringEvents,
  formatMonthlyWeekdayLabel,
  formatRecurrenceSummary,
  formatShortTime,
  layoutAllDayWeek,
  layoutDayEvents,
  minutesToTime,
  parseFlexibleTime,
  readCalendarEvent,
  startOfWeekSunday,
  weekDays,
  writeCalendarEvent,
} from "../lib/calendar.ts";

test("weekDays builds a Sunday-to-Saturday week cleanly across month boundaries", () => {
  assert.equal(startOfWeekSunday("2026-12-31"), "2026-12-27");
  assert.deepEqual(weekDays("2026-12-31"), [
    "2026-12-27",
    "2026-12-28",
    "2026-12-29",
    "2026-12-30",
    "2026-12-31",
    "2027-01-01",
    "2027-01-02",
  ]);
});

test("calendar events round-trip structured details and remain compatible with legacy plain entries", () => {
  const legacy = readCalendarEvent({
    id: 10,
    title: "Dentist",
    details: "Bring insurance card",
    day: "2026-12-17",
    starts_at: "14:30:00",
  });
  assert.equal(legacy.startTime, "14:30");
  assert.equal(legacy.endTime, "15:30");
  assert.equal(legacy.notes, "Bring insurance card");
  assert.equal(legacy.allDay, false);

  const encoded = writeCalendarEvent({
    ...legacy,
    endTime: "16:00",
    location: "Downtown Clinic",
    color: "sage",
  });
  assert.equal(encoded.starts_at, "14:30");
  const decoded = readCalendarEvent(encoded);
  assert.equal(decoded.endTime, "16:00");
  assert.equal(decoded.location, "Downtown Clinic");
  assert.equal(decoded.color, "sage");
  assert.equal(decoded.notes, "Bring insurance card");
});

test("layoutDayEvents packs overlapping events into side-by-side columns", () => {
  const mk = (id, startTime, endTime) => ({
    id,
    title: `E${id}`,
    day: "2026-12-17",
    startTime,
    endTime,
    allDay: false,
    location: "",
    color: "indigo",
    notes: "",
  });
  const laid = layoutDayEvents([
    mk(1, "09:00", "10:30"),
    mk(2, "09:30", "11:00"),
    mk(3, "10:30", "11:30"),
    mk(4, "13:00", "14:00"),
  ]);
  const byId = new Map(laid.map((x) => [x.event.id, x]));
  assert.equal(byId.get(1).cols, 2);
  assert.equal(byId.get(2).cols, 2);
  assert.equal(byId.get(3).col, 0); // Reuses column 0 once event 1 ends at 10:30
  assert.equal(byId.get(4).cols, 1);

  const box0 = eventColumnBox(0, 2);
  const box1 = eventColumnBox(1, 2);
  assert.ok(box0.leftPct + box0.widthPct > box1.leftPct);
  assert.ok(box1.zIndex > box0.zIndex);
});

test("midnight (24:00) formats and round-trips cleanly", () => {
  assert.equal(minutesToTime(24 * 60), "24:00");
  assert.equal(formatShortTime("24:00"), "12 AM");
  const encoded = writeCalendarEvent({
    id: 42,
    title: "Late shift",
    day: "2026-12-17",
    startTime: "23:00",
    endTime: "24:00",
    allDay: false,
    location: "",
    color: "indigo",
    notes: "",
  });
  const decoded = readCalendarEvent(encoded);
  assert.equal(decoded.startTime, "23:00");
  assert.equal(decoded.endTime, "24:00");
});

test("multi-day timed and all-day events slice and span cleanly", () => {
  const trip = readCalendarEvent(
    writeCalendarEvent({
      id: 99,
      title: "Hackathon",
      day: "2026-12-16",
      endDay: "2026-12-18",
      startTime: "18:00",
      endTime: "10:00",
      allDay: false,
      location: "NYC",
      color: "sky",
      notes: "",
    }),
  );
  assert.equal(trip.day, "2026-12-16");
  assert.equal(trip.endDay, "2026-12-18");
  assert.equal(trip.endTime, "10:00");

  const startSeg = layoutDayEvents([trip], "2026-12-16")[0];
  assert.equal(startSeg.segmentRole, "start");
  assert.equal(startSeg.startMin, 18 * 60);
  assert.equal(startSeg.endMin, 24 * 60);

  const midSeg = layoutDayEvents([trip], "2026-12-17")[0];
  assert.equal(midSeg.segmentRole, "middle");
  assert.equal(midSeg.startMin, 0);
  assert.equal(midSeg.endMin, 24 * 60);

  const endSeg = layoutDayEvents([trip], "2026-12-18")[0];
  assert.equal(endSeg.segmentRole, "end");
  assert.equal(endSeg.startMin, 0);
  assert.equal(endSeg.endMin, 10 * 60);

  const week = weekDays("2026-12-17"); // 2026-12-13 .. 2026-12-19
  const allDayMulti = {
    id: 100,
    title: "Conference",
    day: "2026-12-12",
    endDay: "2026-12-15",
    startTime: "00:00",
    endTime: "24:00",
    allDay: true,
    location: "",
    color: "sage",
    notes: "",
  };
  const { spans, laneCount } = layoutAllDayWeek([allDayMulti], week);
  assert.equal(laneCount, 1);
  assert.equal(spans[0].startCol, 0);
  assert.equal(spans[0].span, 3); // Sun 13, Mon 14, Tue 15
  assert.equal(spans[0].continuesLeft, true);
  assert.equal(spans[0].continuesRight, false);
});

test("parseFlexibleTime parses exact arbitrary minutes and formats", () => {
  assert.equal(parseFlexibleTime("9:07 AM"), "09:07");
  assert.equal(parseFlexibleTime("9:07pm"), "21:07");
  assert.equal(parseFlexibleTime("21:43"), "21:43");
  assert.equal(parseFlexibleTime("907p"), "21:07");
  assert.equal(parseFlexibleTime("midnight", true), "24:00");
  assert.equal(parseFlexibleTime("12:00 am", true), "24:00");
  assert.equal(parseFlexibleTime("12:00 am", false), "00:00");
  assert.equal(parseFlexibleTime("not a time"), null);
});

test("recurring events encode, expand across weeks/months/years, and respect until and exdates", () => {
  const standup = readCalendarEvent(
    writeCalendarEvent({
      id: 77,
      title: "Standup",
      day: "2026-12-07", // Monday
      endDay: "2026-12-07",
      startTime: "09:30",
      endTime: "10:00",
      allDay: false,
      location: "Zoom",
      color: "sage",
      notes: "",
      recurrence: {
        freq: "weekly",
        interval: 1,
        weekdays: [1, 3, 5], // Mon, Wed, Fri
        until: "2026-12-23",
        exdates: ["2026-12-16"],
      },
    }),
  );
  assert.equal(standup.recurrence?.freq, "weekly");
  assert.deepEqual(standup.recurrence?.weekdays, [1, 3, 5]);
  assert.equal(formatRecurrenceSummary(standup.recurrence), "Weekly (Mon, Wed, Fri)");

  const week = weekDays("2026-12-17"); // 2026-12-13 .. 2026-12-19
  const occs = expandRecurringEvents([standup], week[0], week[6]);
  assert.deepEqual(
    occs.map((o) => o.day),
    ["2026-12-14", "2026-12-18"], // Skips 2026-12-16 via exdates
  );

  const monthEnd = {
    id: 78,
    title: "Rent",
    day: "2026-01-31",
    endDay: "2026-01-31",
    startTime: "00:00",
    endTime: "24:00",
    allDay: true,
    location: "",
    color: "amber",
    notes: "",
    recurrence: { freq: "monthly" },
  };
  const marOccs = expandRecurringEvents([monthEnd], "2026-02-01", "2026-03-31");
  assert.deepEqual(
    marOccs.map((o) => o.day),
    ["2026-02-28", "2026-03-31"],
  );

  // Ends after N occurrences & monthly on nth weekday (3rd Friday)
  assert.equal(formatMonthlyWeekdayLabel("2026-12-18"), "Monthly on the third Friday");
  const thirdFri = readCalendarEvent(
    writeCalendarEvent({
      id: 79,
      title: "Team Sync",
      day: "2026-12-18",
      startTime: "10:00",
      endTime: "11:00",
      allDay: false,
      location: "",
      color: "indigo",
      notes: "",
      recurrence: { freq: "monthly", monthBy: "weekday", count: 3 },
    }),
  );
  assert.deepEqual(
    expandRecurringEvents([thirdFri], "2026-12-01", "2027-06-30").map((o) => o.day),
    ["2026-12-18", "2027-01-15", "2027-02-19"],
  );

  const limitedWeekly = {
    ...standup,
    recurrence: { freq: "weekly", weekdays: [1, 3, 5], count: 4 },
  };
  assert.deepEqual(
    expandRecurringEvents([limitedWeekly], "2026-12-01", "2026-12-31").map((o) => o.day),
    ["2026-12-07", "2026-12-09", "2026-12-11", "2026-12-14"],
  );
});

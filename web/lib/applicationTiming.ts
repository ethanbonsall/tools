import type { CareerApplication } from "./career";

const day = 86400000;
export function expired(
  posted: string | undefined,
  now: number,
  fallback?: string,
) {
  const timestamp = Date.parse(posted || "");
  const start = Number.isFinite(timestamp)
    ? timestamp
    : Date.parse(fallback || "");
  return Number.isFinite(start) && now - start >= 3 * day;
}

export function activeApplication(app: CareerApplication, now: number) {
  if (app.applied_at || !["Saved", "Ready"].includes(app.status)) return true;
  const history = app.stage_history ?? [];
  if (history.some((e) => !["Saved", "Ready"].includes(e.stage))) return true;
  return !expired(history[0]?.postedAt, now, app.created_at || history[0]?.at);
}

export function followUpDays(
  app: Pick<
    CareerApplication,
    | "status"
    | "source"
    | "applied_at"
    | "last_activity_at"
    | "last_email_at"
    | "stage_history"
  >,
  now: number,
) {
  if (
    !["Applied", "Assessment", "Interview"].includes(app.status) ||
    app.source.trim().toLowerCase() === "return offer"
  )
    return 0;
  const last = Math.max(
    ...[app.applied_at, app.last_activity_at, app.last_email_at]
      .map((value) => Date.parse(value || ""))
      .filter(Number.isFinite),
  );
  if (
    app.stage_history?.some(
      (e) =>
        e.note === "Follow-up sent" &&
        e.stage === app.status &&
        Date.parse(e.at) >= last,
    )
  )
    return 0;
  const days = Math.floor((now - last) / day);
  return Number.isFinite(days) && days >= 7 ? days : 0;
}

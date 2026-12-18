import { ArrowUpRight } from "lucide-react";
import type { Match } from "@/lib/swelist";
import s from "@/styles/career.module.css";

export type InboxRow = {
  listing_id: string;
  received: string;
  manual_keys: string[];
  details: Match | null;
};

export function SweList({
  rows,
  blocked,
}: {
  rows: InboxRow[];
  blocked: (job: Match) => boolean;
}) {
  const visible = rows
    .flatMap((r) =>
      r.details && r.details.score >= 60 && !blocked(r.details)
        ? [{ ...r.details, id: r.listing_id, received: r.received }]
        : [],
    )
    .sort((a, b) => b.received.localeCompare(a.received) || b.score - a.score);
  return (
    <section className={s.jobGrid}>
      <div className={s.sectionTitleRow}>
        <h3>SWE List · {visible.length}</h3>
        <span className={s.pill}>Manual only</span>
      </div>
      <small className={s.note}>
        US full-time matches at 60% or higher. Fit reflects role, experience,
        skills, location and pay. Opening a listing won’t start an application.
      </small>
      {!visible.length && <p>No matching jobs in the last 45 days.</p>}
      {visible.map((j) => (
        <article key={j.id} className={"panel " + s.jobCard}>
          <div className={s.jobTop}>
            <div>
              <h4>{j.role}</h4>
              <p className={s.jobSub}>
                {j.company} · {j.location}
              </p>
            </div>
            <span
              className={s.pill}
              data-tone={j.score >= 80 ? "good" : undefined}
            >
              {j.score}% fit
            </span>
          </div>
          <div className={s.appMetaRow}>
            {j.matched.map((skill) => (
              <span key={skill} className={s.pill}>
                {skill}
              </span>
            ))}
          </div>
          <div className={s.jobActions}>
            <small className={s.note}>
              Received {j.received}
              {j.max
                ? " · " +
                  (j.min && j.min !== j.max
                    ? "$" + j.min.toLocaleString() + " – "
                    : "") +
                  "$" +
                  j.max.toLocaleString()
                : ""}
            </small>
            <a
              href={"https://simplify.jobs/p/" + j.id}
              target="_blank"
              rel="noopener noreferrer"
              className="hb-secondary"
            >
              View listing <ArrowUpRight size={15} />
            </a>
          </div>
        </article>
      ))}
    </section>
  );
}

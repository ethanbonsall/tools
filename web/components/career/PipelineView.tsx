import { useState } from "react";
import { FileCheck2, Search } from "lucide-react";
import {
  CAREER_STATUSES,
  formatSalary,
  isReturnOffer,
  type CareerApplication,
  type CareerStatus,
} from "@/lib/career";
import s from "@/styles/career.module.css";

function statusTone(status: CareerStatus): "good" | "warn" | "bad" | undefined {
  if (status === "Accepted" || status === "Offer" || status === "Ready")
    return "good";
  if (status === "Interview" || status === "Assessment") return "warn";
  if (status === "Rejected") return "bad";
  return undefined;
}

const KANBAN_GROUPS: { title: string; statuses: CareerStatus[] }[] = [
  { title: "Saved", statuses: ["Saved"] },
  { title: "Ready to Apply", statuses: ["Ready"] },
  { title: "Applied", statuses: ["Applied"] },
  { title: "Interviewing", statuses: ["Assessment", "Interview"] },
  {
    title: "Outcome",
    statuses: [
      "Offer",
      "Accepted",
      "Rejected",
      "Withdrawn",
      "Position closed",
      "No response",
    ],
  },
  { title: "Return offers", statuses: [] },
];

export function PipelineView({
  applications,
  onSelect,
}: {
  applications: CareerApplication[];
  onSelect: (app: CareerApplication) => void;
}) {
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<CareerStatus | "All">("All");
  const [view, setView] = useState<"board" | "table">("board");

  const filtered = applications.filter((app) => {
    if (statusFilter !== "All" && app.status !== statusFilter) return false;
    if (!query.trim()) return true;
    const q = query.toLowerCase();
    return (
      app.company.toLowerCase().includes(q) ||
      app.role.toLowerCase().includes(q) ||
      app.location.toLowerCase().includes(q)
    );
  });

  return (
    <>
      <div className={s.toolbar}>
        <div className={s.toolbarLeft}>
          <div className={s.searchInput}>
            <Search aria-hidden="true" />
            <input
              aria-label="Search applications"
              placeholder="Search company, role, location…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>
          <select
            className={s.select}
            aria-label="Filter by stage"
            value={statusFilter}
            onChange={(e) =>
              setStatusFilter(e.target.value as CareerStatus | "All")
            }
          >
            <option value="All">All stages</option>
            {CAREER_STATUSES.map((st) => (
              <option key={st} value={st}>
                {st}
              </option>
            ))}
          </select>
        </div>
        <div className={s.viewSwitch} role="group" aria-label="Pipeline view">
          <button
            type="button"
            aria-pressed={view === "board"}
            onClick={() => setView("board")}
          >
            Board
          </button>
          <button
            type="button"
            aria-pressed={view === "table"}
            onClick={() => setView("table")}
          >
            Table
          </button>
        </div>
      </div>

      {view === "board" ? (
        <div className={s.kanban}>
          {!filtered.length && <p>No matching applications.</p>}
          {KANBAN_GROUPS.map((group) => {
            const colApps = filtered.filter((a) =>
              isReturnOffer(a)
                ? group.title === "Return offers"
                : group.statuses.includes(a.status),
            );
            if (!colApps.length) return null;
            const wide =
              group.title === "Outcome" || group.title === "Return offers";
            return (
              <section
                key={group.title}
                className={`panel ${s.column} ${wide ? s.wideColumn : ""}`}
              >
                <header className={s.columnHead}>
                  <span>{group.title}</span>
                  <span className={s.tabCount}>{colApps.length}</span>
                </header>
                {colApps.map((app) => {
                  const salary = formatSalary(
                    app.salary_min,
                    app.salary_max,
                    app.salary_currency,
                  );
                  return (
                    <button
                      key={app.id}
                      type="button"
                      className={s.appCard}
                      onClick={() => onSelect(app)}
                    >
                      <div className={s.appCardTitle}>
                        <strong>{app.role}</strong>
                        {app.fit_score !== null && (
                          <span
                            className={s.pill}
                            data-tone={
                              app.fit_score >= 70
                                ? "good"
                                : app.fit_score >= 45
                                  ? "warn"
                                  : undefined
                            }
                          >
                            {app.fit_score}%
                          </span>
                        )}
                      </div>
                      <span className={s.appCompany}>
                        {app.company}
                        {app.location ? ` · ${app.location}` : ""}
                      </span>
                      <div className={s.appMetaRow}>
                        <span
                          className={s.pill}
                          data-tone={statusTone(app.status)}
                        >
                          {app.status}
                        </span>
                        {salary && <span className={s.pill}>{salary}</span>}
                        {app.resume_snapshot && (
                          <span className={s.pill}>
                            <FileCheck2 size={11} />v
                            {app.resume_snapshot.version}
                          </span>
                        )}
                      </div>
                    </button>
                  );
                })}
              </section>
            );
          })}
        </div>
      ) : (
        <div className={"panel " + s.tableWrap}>
          <table className={s.table}>
            <thead>
              <tr>
                <th>Role</th>
                <th>Company</th>
                <th>Stage</th>
                <th>Fit</th>
                <th>Salary</th>
                <th>Resume</th>
                <th>Updated</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((app) => (
                <tr key={app.id} onClick={() => onSelect(app)}>
                  <td>
                    <strong>{app.role}</strong>
                  </td>
                  <td>
                    {app.company}
                    {isReturnOffer(app) && " · Return offer"}
                  </td>
                  <td>
                    <span className={s.pill} data-tone={statusTone(app.status)}>
                      {app.status}
                    </span>
                  </td>
                  <td>{app.fit_score !== null ? `${app.fit_score}%` : "—"}</td>
                  <td>
                    {formatSalary(
                      app.salary_min,
                      app.salary_max,
                      app.salary_currency,
                    ) || "—"}
                  </td>
                  <td>
                    {app.resume_snapshot
                      ? `v${app.resume_snapshot.version}`
                      : "—"}
                  </td>
                  <td>{new Date(app.last_activity_at).toLocaleDateString()}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}

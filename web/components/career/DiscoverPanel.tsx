import { useState } from "react";
import { ArrowUpRight, Plus, RefreshCw, Sparkles, Trash2 } from "lucide-react";
import {
  formatSalary,
  type BoardSource,
  type CareerProfile,
  type DiscoveredJob,
} from "@/lib/career";
import s from "@/styles/career.module.css";

export function DiscoverPanel({
  profile,
  onSaveBoards,
  onDiscover,
  onQueueJob,
  existingExternalIds,
}: {
  profile: CareerProfile;
  onSaveBoards: (boards: BoardSource[]) => void;
  onDiscover: (
    boards: BoardSource[],
    profile: CareerProfile,
  ) => Promise<{ jobs: DiscoveredJob[]; errors: string[] }>;
  onQueueJob: (job: DiscoveredJob) => Promise<void>;
  existingExternalIds: Set<string>;
}) {
  const [kind, setKind] = useState<"greenhouse" | "lever">("greenhouse");
  const [slug, setSlug] = useState("");
  const [label, setLabel] = useState("");
  const [loading, setLoading] = useState(false);
  const [queuingId, setQueuingId] = useState<string | null>(null);
  const [jobs, setJobs] = useState<DiscoveredJob[]>([]);
  const [errors, setErrors] = useState<string[]>([]);
  const [searched, setSearched] = useState(false);

  const boards = profile.targeting.boards;

  function addBoard() {
    const cleanSlug = slug.trim().toLowerCase();
    if (!cleanSlug) return;
    if (boards.some((b) => b.kind === kind && b.slug === cleanSlug)) {
      setSlug("");
      return;
    }
    const next = [
      ...boards,
      { kind, slug: cleanSlug, ...(label.trim() ? { label: label.trim() } : {}) },
    ];
    onSaveBoards(next);
    setSlug("");
    setLabel("");
  }

  async function runSearch() {
    if (!boards.length) return;
    setLoading(true);
    setErrors([]);
    try {
      const res = await onDiscover(boards, profile);
      setJobs(res.jobs);
      setErrors(res.errors);
      setSearched(true);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className={s.discoverLayout}>
      <section className={"panel " + s.boardPanel}>
        <h3>Company Boards</h3>
        <p className={s.note} style={{ margin: 0 }}>
          Add public Greenhouse or Lever board slugs (e.g.{" "}
          <code>stripe</code>, <code>anthropic</code>, <code>figma</code>) to
          source and score roles against your Experience Bank.
        </p>
        <div className={s.field}>
          <label>
            ATS Provider
            <select
              value={kind}
              onChange={(e) =>
                setKind(e.target.value as "greenhouse" | "lever")
              }
            >
              <option value="greenhouse">Greenhouse</option>
              <option value="lever">Lever</option>
            </select>
          </label>
        </div>
        <div className={s.field}>
          <label>
            Board slug
            <input
              placeholder="e.g. stripe"
              value={slug}
              onChange={(e) => setSlug(e.target.value)}
            />
          </label>
        </div>
        <div className={s.field}>
          <label>
            Display name (optional)
            <input
              placeholder="e.g. Stripe"
              value={label}
              onChange={(e) => setLabel(e.target.value)}
            />
          </label>
        </div>
        <button
          type="button"
          className="hb-secondary"
          disabled={!slug.trim()}
          onClick={addBoard}
        >
          <Plus size={15} />
          Add board
        </button>

        {boards.length > 0 && (
          <div className={s.boardList}>
            {boards.map((b) => (
              <div key={`${b.kind}:${b.slug}`} className={s.boardItem}>
                <span>
                  <small>{b.kind}</small>
                  {b.label || b.slug}
                </span>
                <button
                  type="button"
                  aria-label={`Remove ${b.slug}`}
                  onClick={() =>
                    onSaveBoards(
                      boards.filter(
                        (x) => !(x.kind === b.kind && x.slug === b.slug),
                      ),
                    )
                  }
                >
                  <Trash2 size={14} />
                </button>
              </div>
            ))}
          </div>
        )}

        <button
          type="button"
          className="hb-primary"
          disabled={!boards.length || loading}
          onClick={runSearch}
        >
          <RefreshCw size={15} />
          {loading ? "Scanning boards…" : "Fetch & Score Jobs"}
        </button>
      </section>

      <div>
        {errors.length > 0 && (
          <div className={"panel " + s.banner}>
            <p>Couldn’t load: {errors.join(", ")}</p>
          </div>
        )}
        {!searched ? (
          <div className="panel hb-empty">
            <Sparkles />
            <h2>Discover matching roles</h2>
            <p>
              Add company boards on the left and click Fetch & Score Jobs to
              rank openings by fit.
            </p>
          </div>
        ) : !jobs.length ? (
          <div className="panel hb-empty">
            <h2>No matching openings found</h2>
            <p>
              Check your board slugs or relax excluded keywords in the
              Experience Bank.
            </p>
          </div>
        ) : (
          <div className={s.jobGrid}>
            {jobs.map((job) => {
              const saved = existingExternalIds.has(job.externalId);
              const salary = formatSalary(
                job.salaryMin,
                job.salaryMax,
                job.salaryCurrency,
              );
              return (
                <article key={job.externalId} className={"panel " + s.jobCard}>
                  <div className={s.jobTop}>
                    <div>
                      <h4>{job.role}</h4>
                      <p className={s.jobSub}>
                        {job.company}
                        {job.location ? ` · ${job.location}` : ""}
                        {salary ? ` · ${salary}` : ""}
                      </p>
                    </div>
                    <span
                      className={s.pill}
                      data-tone={
                        job.fitScore >= 70
                          ? "good"
                          : job.fitScore >= 45
                            ? "warn"
                            : undefined
                      }
                    >
                      {job.fitScore}% fit
                    </span>
                  </div>
                  {job.fitReasons.length > 0 && (
                    <div className={s.appMetaRow}>
                      {job.fitReasons.map((r) => (
                        <span key={r} className={s.pill}>
                          {r}
                        </span>
                      ))}
                    </div>
                  )}
                  {job.description && (
                    <p className={s.jobSnippet}>{job.description}</p>
                  )}
                  <div className={s.jobActions}>
                    {job.url ? (
                      <a
                        href={job.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="hb-secondary"
                      >
                        View posting
                        <ArrowUpRight size={15} />
                      </a>
                    ) : (
                      <span />
                    )}
                    <button
                      type="button"
                      className="hb-primary"
                      disabled={saved || queuingId === job.externalId}
                      onClick={async () => {
                        setQueuingId(job.externalId);
                        try {
                          await onQueueJob(job);
                        } finally {
                          setQueuingId(null);
                        }
                      }}
                    >
                      {saved
                        ? "In pipeline"
                        : queuingId === job.externalId
                          ? "Tailoring…"
                          : "Tailor & Queue"}
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

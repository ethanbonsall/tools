import { careerRequest } from "@/lib/useCareer";
import {supportedReasons} from "@/lib/jobEvidence";
import { queueExpiry, mergeOpenings } from "@/lib/dailyDiscovery";
import {
  effectiveMinSalary,
  jobColFactor,
} from "@/lib/colSalary.mjs";
import type { CareerApplication } from "@/lib/career";
import { target } from "@/extension/review.mjs";
import { Autofill, type BatchFill } from "./Autofill";
import { useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/lib/supabaseClient";
import { Skeleton } from "@/components/tools/Skeleton";
import {
  ArrowUpRight,
  Plus,
  RefreshCw,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import {
  refreshResume,
  formatSalary,
  jobDismissKey,
  type BoardSource,
  type CareerProfile,
  type DiscoveredJob,
  type ResumeSnapshot,
  type QaItem,
} from "@/lib/career";
import s from "@/styles/career.module.css";

export function DiscoverPanel({
  now,
  existing,
  profile,
  onSaveBoards,
  onDismissJob,
  onRestoreJobs,
  onDiscover,
  onQueueJob,
  onApplied,
  blocked,
  blocks,
  existingExternalIds,
}: {
  now: number;
  existing: CareerApplication[];
  profile: CareerProfile;
  onSaveBoards: (boards: BoardSource[]) => void;
  onDismissJob?: (key: string) => void;
  onRestoreJobs?: () => void;
  onDiscover: (
    boards: BoardSource[],
    profile: CareerProfile,
    region?: string,
    focus?: string,
  ) => Promise<{
    jobs: DiscoveredJob[];
    stats: import("@/lib/dailyDiscovery").ScanStats;
    errors: string[];
  }>;
  blocked: (job: DiscoveredJob) => boolean;
  blocks: string[];
  onApplied: (job: DiscoveredJob, snapshot?: ResumeSnapshot) => Promise<void>;
  onQueueJob: (
    job: DiscoveredJob,
    prepared?: ResumeSnapshot,
    cached?: QaItem[],
  ) => Promise<void>;
  existingExternalIds: Set<string>;
}) {
  const [selectedUrls, setSelectedUrls] = useState<string[]>([]);
  const [showDismissed, setShowDismissed] = useState(false);
  const handles = useRef(new Map<string, BatchFill>());
  const [kind, setKind] = useState<BoardSource["kind"]>("greenhouse");
  const [slug, setSlug] = useState("");
  const [label, setLabel] = useState("");

  const owner = profile.user_id;
  const client = useQueryClient();
  const boards = profile.targeting.boards;
  const key = ["career", owner, "daily"];
  const config = useQuery({
    queryKey: key,
    enabled: !!owner,
    refetchInterval: 60000,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("career_discovery")
        .select(
          "enabled,daily_resumes,last_run,last_scan,last_errors,region,focus",
        )
        .eq("user_id", owner)
        .maybeSingle();
      if (error) throw error;
      return data as {
        enabled: boolean;
        daily_resumes: boolean;
        last_run: string | null;
        last_scan: import("@/lib/dailyDiscovery").ScanStats | null;
        last_errors: string[];
        region: string;
        focus: string;
      } | null;
    },
  });
  const dates = useQuery({
    queryKey: [...key, "dates", config.data?.last_run],
    enabled: !!config.data,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("career_shortlists")
        .select("run_day")
        .eq("user_id", owner)
        .order("run_day", { ascending: false })
        // 72 hours may cross four Eastern dates, or five across spring DST.
        .limit(5);
      if (error) throw error;
      return data.map((row) => String(row.run_day));
    },
  });
  const selected = dates.data?.[0];
  const daily = useQuery({
    queryKey: [...key, "jobs", selected, config.data?.last_run],
    enabled: !!selected,
    refetchInterval: 60000,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("career_shortlists")
        .select("created_at,sources,jobs,review_forms")
        .eq("user_id", owner)
        .in("run_day", dates.data ?? [])
        .order("run_day", { ascending: false });
      if (error) throw error;
      const batches = data as {
        created_at: string;
        sources: number;
        review_forms: Record<string, QaItem[]>;
        jobs: DiscoveredJob[];
      }[];
      return {
        ...batches[0],
        jobs: batches.flatMap((b) => b.jobs),
        review_forms: Object.assign(
          {},
          ...batches.map((b) => b.review_forms).reverse(),
        ) as Record<string, QaItem[]>,
      };
    },
  });
  const settings = useMutation({
    mutationFn: async (
      patch: Partial<{
        region: string;
        enabled: boolean;
        daily_resumes: boolean;
        focus: string;
      }>,
    ) => {
      const { error } = await supabase
        .from("career_discovery")
        .update(patch)
        .eq("user_id", owner);
      if (error) throw error;
    },
    onMutate: async (patch) => {
      await client.cancelQueries({ queryKey: key, exact: true });
      const old = config.data;
      if (old) client.setQueryData(key, { ...old, ...patch });
      return { old };
    },
    onError: (_, __, ctx) => {
      if (ctx?.old) client.setQueryData(key, ctx.old);
      toast.error("Couldn’t save discovery settings.");
    },
    onSettled: () => client.invalidateQueries({ queryKey: key, exact: true }),
  });
  const manual = useMutation({
    mutationFn: async () => {
      // Accounts without scheduled discovery can still preview boards.
      if (!config.data?.enabled)
        return onDiscover(
          boards,
          profile,
          config.data?.region,
          config.data?.focus,
        );
      const before = config.data.last_run;
      const { data, error } = await supabase.rpc("refresh_career_queue", {});
      if (error) throw error;
      if (!data)
        throw new Error(
          "A scan or résumé batch is already running. Try again shortly.",
        );
      for (let i = 0; i < 21; i++) {
        await new Promise((resolve) => setTimeout(resolve, 3000));
        const updated = await config.refetch();
        if (updated.data?.last_run && updated.data.last_run !== before) {
          await client.invalidateQueries({ queryKey: [...key, "jobs"] });
          return null;
        }
      }
      throw new Error(
        "Scan hasn’t finished. The queue will refresh automatically.",
      );
    },
    onError: (e) =>
      toast.error(e instanceof Error ? e.message : "Couldn’t load boards."),
  });
  const drafts = useQuery({
    queryKey: [...key, "drafts", selected],
    enabled: !!selected,
    refetchInterval:
      config.data?.daily_resumes && selected === dates.data?.[0]
        ? 60000
        : false,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("career_daily_resumes")
        .select("external_id,snapshot,description,run_day")
        .eq("user_id", owner)
        .in("run_day", dates.data ?? [])
        .order("run_day", { ascending: false });
      if (error) throw error;
      return data as {
        run_day: string;
        external_id: string;
        snapshot: ResumeSnapshot;
        description: string;
      }[];
    },
  });
  const prepared = (job: DiscoveredJob) => {
    const saved = drafts.data?.find((d) => d.external_id === job.externalId);
    if (!saved) return;
    const snapshot = refreshResume(saved.snapshot, profile);
    return { ...saved, snapshot, rerender: snapshot !== saved.snapshot };
  };
  const recording = useRef(new Set<string>());
  const [pendingIds, setPendingIds] = useState<string[]>([]);
  async function recordApplied(job: DiscoveredJob) {
    if (recording.current.has(job.externalId)) return;
    recording.current.add(job.externalId);
    setPendingIds(ids => [...ids, job.externalId]);
    try {
      const draft = prepared(job);
      await onApplied(
        draft?.description ? { ...job, description: draft.description } : job,
        draft?.snapshot,
      );
      const url = target(job.url);
      if (url) setSelectedUrls(urls => urls.filter(item => item !== url));
    } catch {
      // saveApp displays the error and removing the pending ID restores the card.
    } finally {
      recording.current.delete(job.externalId);
      setPendingIds(ids => ids.filter(id => id !== job.externalId));
    }
  }
  const queue = useMutation({
    mutationFn: (job: DiscoveredJob) => {
      const draft = prepared(job);
      const form = daily.data?.review_forms[job.url];
      return onQueueJob(
        draft?.description ? { ...job, description: draft.description } : job,
        draft?.snapshot,
        form,
      );
    },
    onError: () => toast.error("Couldn’t prepare the application draft."),
  });
  async function loadPdf(job: DiscoveredJob): Promise<string> {
    const draft = prepared(job);
    if (!draft) throw Error("Missing draft");
    if (draft.rerender) {
      const response = await careerRequest("pdf", { profile, snapshot: draft.snapshot });
      if (!response.ok) throw Error("Could not refresh resume");
      let binary = "";
      for (const b of new Uint8Array(await response.arrayBuffer())) binary += String.fromCharCode(b);
      return btoa(binary);
    }
    const { data, error } = await supabase
      .from("career_daily_resumes")
      .select("pdf")
      .eq("user_id", owner)
      .eq("run_day", draft.run_day)
      .eq("external_id", job.externalId)
      .single();
    if (error) throw error;
    return data.pdf;
  }
  const download = useMutation({
    gcTime: 0,
    mutationFn: async (job: DiscoveredJob) => {
      const bytes = Uint8Array.from(atob(await loadPdf(job)), (v) =>
        v.charCodeAt(0),
      );
      const url = URL.createObjectURL(
        new Blob([bytes], { type: "application/pdf" }),
      );
      const a = document.createElement("a");
      a.href = url;
      a.download =
        [profile.full_name, job.company, job.role, "Resume"]
          .join("-")
          .replace(/[^a-zA-Z0-9-]+/g, "_") + ".pdf";
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 30000);
    },
    onError: () =>
      toast.error("Couldn’t download this résumé. Please try again."),
  });
  const dismissedSet = new Set(profile.targeting.dismissedJobs ?? []);
  const allJobs = mergeOpenings(
    [...(manual.data?.jobs ?? []), ...(daily.data?.jobs ?? [])].filter(
      (job) => {
        const form = daily.data?.review_forms[job.url];
        return (
          job.fitMethod === "gemini" &&
          !blocked({
            ...job,
            description: [
              job.description,
              prepared(job)?.description,
              form ? form.map((q) => q.question).join(" ") : "",
            ].join(" "),
          })
        );
      },
    ),
    existing.map((a) => ({
      company: a.company,
      role: a.role,
      externalId: a.external_job_id,
      url: a.job_url,
    })),
    now,
    profile.targeting.salaryMin,
    profile,
  );
  const dismissedCount = allJobs.filter((j) =>
    dismissedSet.has(jobDismissKey(j)),
  ).length;
  const jobs = allJobs.filter(j =>
    !pendingIds.includes(j.externalId) && (showDismissed || !dismissedSet.has(jobDismissKey(j)))
  );
  const batch = jobs.flatMap((job) => {
    const url = target(job.url);
    return url && prepared(job) && selectedUrls.includes(url) ? [url] : [];
  });
  const stats = manual.data?.stats ?? config.data?.last_scan;
  const errors = manual.data?.errors ?? config.data?.last_errors ?? [];
  const loading = manual.isPending;
  const searched = jobs.length > 0 || !!manual.data || !!daily.data;
  const queuingId = queue.isPending ? queue.variables.externalId : null;

  function addBoard() {
    const cleanSlug = slug.trim();
    if (!cleanSlug) return;
    if (boards.some((b) => b.kind === kind && b.slug === cleanSlug)) {
      setSlug("");
      return;
    }
    const next = [
      ...boards,
      {
        kind,
        slug: cleanSlug,
        ...(label.trim() ? { label: label.trim() } : {}),
      },
    ];
    onSaveBoards(next);
    setSlug("");
    setLabel("");
  }

  return (
    <div className={s.discoverLayout}>
      <div className={s.jobGrid}>
        {drafts.isError && <p role="alert">Couldn’t load daily résumés.</p>}
        {config.data && (
          <section className={"panel " + s.boardPanel}>
            <div className={s.sectionTitleRow}>
              <h3>Daily discovery</h3>
              <button
                className="hb-secondary"
                disabled={settings.isPending}
                onClick={() =>
                  settings.mutate({ enabled: !config.data?.enabled })
                }
              >
                {config.data.enabled ? "Pause" : "Resume"}
              </button>
            </div>
            <small className={s.note}>
              {config.data.enabled ? "Daily at 5 PM Eastern" : "Paused"} · Last
              72 hours
            </small>
            <div className={s.checkboxBlock}>
              <label className={s.checkboxRow}>
                <input
                  type="checkbox"
                  checked={config.data.daily_resumes}
                  disabled={settings.isPending}
                  onChange={(e) =>
                    settings.mutate({ daily_resumes: e.target.checked })
                  }
                />
                <span>Prepare one-page résumés</span>
              </label>
            </div>
            <label className={s.field}>
              Search area
              <select
                value={config.data.region}
                disabled={settings.isPending}
                onChange={(e) => settings.mutate({ region: e.target.value })}
              >
                <option value="us">United States</option>
                <option value="local_remote">
                  Preferred cities + US remote
                </option>
                <option value="local">Preferred cities only</option>
              </select>
            </label>
            <label className={s.field}>
              Focus
              <select
                value={config.data.focus}
                disabled={settings.isPending}
                onChange={(e) => settings.mutate({ focus: e.target.value })}
              >
                <option value="both">Software, data, ML & analytics</option>
                <option value="software">Software engineering</option>
                <option value="data">Data, ML & analytics</option>
              </select>
            </label>
            <small className={s.note}>
              No defense contractors. Edit preferences in Experience Bank.
            </small>
            <details className={s.note}>
              <summary>How matches are picked</summary>
              Gemini compares job descriptions with your work, leadership,
              projects, education, skills and certifications. Only verified
              entry-level matches at 70% or higher appear here. You review and
              submit each application.
            </details>
          </section>
        )}
        <section className={"panel " + s.boardPanel}>
          <h3>Company Boards</h3>
          <p className={s.note} style={{ margin: 0 }}>
            Add public Greenhouse, Lever or Ashby board slugs (e.g.{" "}
            <code>stripe</code>, <code>anthropic</code>, <code>figma</code>) to
            source and score roles against your Experience Bank.
          </p>
          <div className={s.field}>
            <label>
              ATS Provider
              <select
                value={kind}
                onChange={(e) => setKind(e.target.value as BoardSource["kind"])}
              >
                <option value="greenhouse">Greenhouse</option>
                <option value="lever">Lever</option>
                <option value="ashby">Ashby</option>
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
            disabled={loading || config.isPending || config.isError}
            onClick={() => manual.mutate()}
          >
            <RefreshCw size={15} />
            {loading ? "Scanning boards…" : "Fetch & Score Jobs"}
          </button>
        </section>
      </div>
      <div style={{ minWidth: 0 }}>
        {drafts.isError && <p role="alert">Couldn’t load daily résumés.</p>}
        {config.data && (
          <div className={s.toolbar}>
            <div>
              <h2 style={{ fontSize: 18, fontWeight: 600 }}>
                Application queue
                {searched ? " · " + jobs.length : ""}
              </h2>
              {daily.data && (
                <small className={s.note}>
                  {new Date(
                    config.data.last_run ?? daily.data.created_at,
                  ).toLocaleString()}
                </small>
              )}
            </div>
            <small className={s.note}>
              All sources · 70%+ fit · Posted within 72 hours
            </small>
          </div>
        )}
        {stats && (
          <details className={s.scan}>
            <summary>
              {manual.data ? "Manual scan" : "Latest scan"} · {stats.discovered}{" "}
              listings · {stats.evaluated} evaluated · {stats.matched} matched
            </summary>
            <dl>
              {[
                ["Listings from the last 72 hours", stats.discovered],
                [
                  "Filtered out or already seen",
                  stats.discovered - stats.candidates,
                ],
                ["Candidates", stats.candidates],
                ["Descriptions read", stats.read],
                ["Recovered via Simplify", stats.recovered],
                [
                  "Unavailable descriptions",
                  stats.candidates - stats.read - stats.unattempted,
                ],
                ["Not reached in time", stats.unattempted],
                ["Excluded after reading", stats.read - stats.eligible],
                ["Comparison incomplete", stats.eligible - stats.evaluated],
                ["Evaluated by Gemini", stats.evaluated],
                [
                  "Below threshold or ineligible",
                  stats.evaluated - stats.matched,
                ],
                ["Qualified matches", stats.matched],
              ].map(([label, count]) => (
                <div key={label}>
                  <dt>{label}</dt>
                  <dd>{count}</dd>
                </div>
              ))}
            </dl>
            <small>
              Counts cover this scan only. The queue combines recent scans and
              hides tracked or dismissed jobs.
            </small>
          </details>
        )}
        {batch.length > 0 && (
          <div className={"panel " + s.banner}>
            <span>
              Selected employers may save your answers and files immediately.
              Review any Gemini drafts here first.
            </span>
            <button
              type="button"
              className="hb-primary"
              data-homebase-batch={JSON.stringify(batch)}
              onClick={() => {
                for (const url of batch) handles.current.get(url)?.start();
                setSelectedUrls([]);
              }}
            >
              Autofill selected ({batch.length})
            </button>
          </div>
        )}
        {errors.length > 0 && (
          <div className={"panel " + s.banner}>
            <p>Couldn’t load: {errors.join(", ")}</p>
          </div>
        )}
        {!manual.data && (config.isError || dates.isError || daily.isError) ? (
          <button
            className="hb-secondary"
            onClick={() => void client.invalidateQueries({ queryKey: key })}
          >
            Retry daily discovery
          </button>
        ) : (loading && !jobs.length) ||
          (!manual.data &&
            (config.isPending ||
              (config.data && dates.isPending) ||
              (selected && daily.isPending))) ? (
          <Skeleton className="h-64" />
        ) : !searched && config.data ? (
          <div className="panel hb-empty">
            <h2>
              {config.data.enabled
                ? "Waiting for the first scan"
                : "Daily discovery is paused"}
            </h2>
          </div>
        ) : !searched ? (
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
              {dismissedCount > 0
                ? `You hid ${dismissedCount} job${dismissedCount === 1 ? "" : "s"}. Show or restore them to view again.`
                : "Check your board slugs or relax excluded keywords in the Experience Bank."}
            </p>
            {dismissedCount > 0 && (
              <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
                <button
                  type="button"
                  className="hb-secondary"
                  onClick={() => setShowDismissed(true)}
                >
                  Show dismissed
                </button>
                {onRestoreJobs && (
                  <button
                    type="button"
                    className="hb-secondary"
                    onClick={() => {
                      setShowDismissed(false);
                      onRestoreJobs();
                    }}
                  >
                    Restore hidden jobs
                  </button>
                )}
              </div>
            )}
          </div>
        ) : (
          <div>
            {dismissedCount > 0 && (
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-xs text-muted">
                <span>
                  {dismissedCount} hidden job{dismissedCount === 1 ? "" : "s"}
                </span>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    className="underline hover:text-ink"
                    onClick={() => setShowDismissed((v) => !v)}
                  >
                    {showDismissed ? "Hide dismissed" : "Show dismissed"}
                  </button>
                  {onRestoreJobs && (
                    <button
                      type="button"
                      className="underline hover:text-ink"
                      onClick={() => {
                        setShowDismissed(false);
                        onRestoreJobs();
                      }}
                    >
                      Restore all
                    </button>
                  )}
                </div>
              </div>
            )}
            <div className={s.jobGrid}>
            {jobs.map((job) => {
              const reasons=supportedReasons(job,profile);
              const dismissKey = jobDismissKey(job);
              const isDismissed = dismissedSet.has(dismissKey);
              const destination = target(job.url);
              const draft = prepared(job);
              const saved = existingExternalIds.has(job.externalId);
              const salary = formatSalary(
                job.salaryMin,
                job.salaryMax,
                job.salaryCurrency,
              );
              const colFactor = jobColFactor(job.remoteType === "Remote" ? "Remote" : job.location);
              const colFloor =
                profile.targeting.salaryMin && colFactor > 1
                  ? formatSalary(
                      effectiveMinSalary(
                        job.location,
                        profile.targeting.salaryMin,
                      ),
                      null,
                    )
                  : "";
              return (
                <article key={job.externalId} className={"panel " + s.jobCard}>
                  <div className={s.jobTop}>
                    <div>
                      <h4>{job.role}</h4>
                      <p className={s.jobSub}>
                        {job.company} · {job.source}
                        <time
                          dateTime={job.postedAt}
                          title={
                            "Posted " + new Date(job.postedAt).toLocaleString()
                          }
                        >
                          {" · " +
                            Math.ceil(
                              (queueExpiry(job, now) - now) /
                                3600000,
                            ) +
                            (job.requestedAt ? "h left in requested review" : "h left in queue")}
                        </time>
                        {job.location ? ` · ${job.location}` : ""}
                        {salary ? ` · ${salary}` : ""}
                        {colFloor ? ` · Min ${colFloor} COL` : ""}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5">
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
                      {onDismissJob && !saved && !isDismissed && (
                        <button
                          type="button"
                          aria-label={`Hide ${job.role} at ${job.company}`}
                          title="Hide this job"
                          className="hb-icon"
                          onClick={() => {
                            if (destination) {
                              setSelectedUrls((prev) =>
                                prev.filter((u) => u !== destination),
                              );
                            }
                            onDismissJob(dismissKey);
                          }}
                        >
                          <X size={15} />
                        </button>
                      )}
                    </div>
                  </div>
                  {reasons.length > 0 && (
                    <ul className={s.fitReasons}>
                      {reasons.map((r) => (
                        <li key={r}>{r}</li>
                      ))}
                    </ul>
                  )}
                  {job.description && (
                    <p className={s.jobSnippet}>{job.description}</p>
                  )}
                  {daily.data?.review_forms[job.url] && (
                    <small className={s.note}>
                      Form ready for review ·{" "}
                      {daily.data.review_forms[job.url].length} questions
                    </small>
                  )}
                  {draft && (
                    <div className={s.jobActions}>
                      <small className={s.note}>
                        {draft.snapshot.mode === "posting"
                          ? "Gemini job analysis"
                          : "Local matching"}{" "}
                        · 1 page
                        {!!draft.snapshot.screeningDrafts?.length && (
                          <>
                            {" "}
                            · {draft.snapshot.screeningDrafts.length} drafted
                            answers
                          </>
                        )}
                      </small>
                      <button
                        className="hb-secondary"
                        disabled={download.isPending}
                        onClick={() => download.mutate(job)}
                      >
                        Download résumé
                      </button>
                      {!saved && destination && (
                        <label className="flex items-center gap-2 text-sm">
                          <input
                            type="checkbox"
                            checked={selectedUrls.includes(destination)}
                            disabled={
                              selectedUrls.length >= 10 &&
                              !selectedUrls.includes(destination)
                            }
                            onChange={(e) =>
                              setSelectedUrls(
                                e.target.checked
                                  ? [...selectedUrls, destination]
                                  : selectedUrls.filter(
                                      (u) => u !== destination,
                                    ),
                              )
                            }
                          />
                          Include in batch
                        </label>
                      )}
                      {!saved && destination && (
                        <Autofill
                          batchRef={(handle) => {
                            if (handle)
                              handles.current.set(destination, handle);
                            else handles.current.delete(destination);
                          }}
                          profile={profile}
                          url={job.url}
                          company={job.company}
                          role={job.role}
                          blocks={blocks}
                          description={draft.description || job.description}
                          snapshot={draft.snapshot}
                          questions={daily.data?.review_forms[job.url]}
                          loadPdf={() => loadPdf(job)}
                        />
                      )}
                    </div>
                  )}
                  <div className={s.jobActions}>
                    {job.url ? (
                      <a
                        href={job.url}
                        data-homebase-listing={JSON.stringify({
                          owner,
                          company: job.company,
                          role: job.role,
                          description: draft?.description || job.description,
                        })}
                        onClick={() => {
                          if (!saved) void recordApplied(job);
                        }}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="hb-primary"
                        title="Open the posting and mark Applied in Homebase. Submit on the employer’s site."
                      >
                        Apply
                        <ArrowUpRight size={15} />
                      </a>
                    ) : (
                      <button
                        type="button"
                        className="hb-secondary"
                        disabled={saved || queuingId === job.externalId}
                        onClick={() => void recordApplied(job)}
                      >
                        Mark applied
                      </button>
                    )}
                    <button
                      type="button"
                      className="hb-secondary"
                      disabled={saved || queue.isPending}
                      onClick={() => queue.mutate(job)}
                    >
                      {saved
                        ? "In pipeline"
                        : queuingId === job.externalId
                          ? "Preparing…"
                          : draft
                            ? "Review draft"
                            : "Tailor & review"}
                    </button>
                  </div>
                </article>
              );
            })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

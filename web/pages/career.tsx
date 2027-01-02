import { fillAnswers, contactDraft } from "@/lib/screening";
import Head from "next/head";
import Link from "next/link";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { activeApplication } from "@/lib/applicationTiming";
import { useEffect, useState } from "react";
import {
  BarChart3,
  BriefcaseBusiness,
  Compass,
  FileUp,
  FileUser,
  Mail,
} from "lucide-react";
import { GmailPanel } from "@/components/career/GmailPanel";
import { AnalyticsPanel } from "@/components/career/AnalyticsPanel";
import { ApplicationDrawer } from "@/components/career/ApplicationDrawer";
import { DiscoverPanel } from "@/components/career/DiscoverPanel";
import {
  ExperienceBankPanel,
  type BankSectionId,
} from "@/components/career/ExperienceBankPanel";
import { PipelineView } from "@/components/career/PipelineView";
import { GuideButton, PageGuide } from "@/components/homebase/PageGuide";
import { ResumeImportModal } from "@/components/career/ResumeImportModal";
import { Skeleton } from "@/components/tools/Skeleton";
import type {
  CareerApplication,
  CareerStatus,
  DiscoveredJob,
  ResumeSnapshot,
} from "@/lib/career";

import { useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/lib/supabaseClient";
import { notifySync } from "@/lib/sync";
import {supportedReasons} from "@/lib/jobEvidence";
import { employerGuard } from "@/lib/dailyDiscovery";
import type { QaItem } from "@/lib/career";
import { boardEndpoint, mergeQuestions } from "@/lib/employerQuestions";
import { toast } from "sonner";
import { careerRequest, useCareer } from "@/lib/useCareer";
import s from "@/styles/career.module.css";

type CareerTab = "gmail" | "pipeline" | "discover" | "analytics" | "bank";

const TABS: { id: CareerTab; label: string; icon: typeof BriefcaseBusiness }[] =
  [
    { id: "pipeline", label: "Pipeline", icon: BriefcaseBusiness },
    { id: "discover", label: "Jobs", icon: Compass },

    { id: "analytics", label: "Analytics", icon: BarChart3 },
    { id: "gmail", label: "Gmail", icon: Mail },
    { id: "bank", label: "Experience Bank", icon: FileUser },
  ];

function emptyDraft(userId: string): CareerApplication {
  const now = new Date().toISOString();
  return {
    id: 0,
    user_id: userId,
    company: "",
    role: "",
    status: "Saved",
    source: "Manual",
    job_url: "",
    location: "",
    remote_type: "",
    salary_min: null,
    salary_max: null,
    salary_currency: "USD",
    job_description: "",
    fit_score: null,
    fit_reasons: [],
    last_activity_at: now,
    stage_history: [{ stage: "Saved", at: now }],
    resume_snapshot: null,
    cover_letter: "",
    qa_answers: [],
    notes: "",
  };
}

function mapLegacyStage(stage?: string | null): CareerStatus {
  if (stage === "Applied" || stage === "Interview" || stage === "Offer") {
    return stage;
  }
  if (stage === "Closed") return "Withdrawn";
  return "Saved";
}

export default function CareerPage() {
  const reduced = useReducedMotion();
  const {
    userId,
    employerBlocks,
    loading,
    isError,
    refetch,
    profile,
    applications: records,
    legacyItems,
    saveProfile,
    saveApp,
    deleteApp,
    discoverJobs,
    tailorResume,
    parseResume,
    aiMode,
  } = useCareer();

  const queryClient = useQueryClient();
  const [tab, setTab] = useState<CareerTab>("pipeline");
  const [bankSection, setBankSection] = useState<BankSectionId>("profile");
  const [scanNonce, setScanNonce] = useState(0);
  const [selected, setSelected] = useState<CareerApplication | null>(null);
  const [importingResume, setImportingResume] = useState(false);
  const [importing, setImporting] = useState(false);

  const [nowMs, setNowMs] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNowMs(Date.now()), 30000);
    return () => clearInterval(timer);
  }, []);
  const applications = records.filter((app) => activeApplication(app, nowMs));
  const existingExternalIds = new Set(
    applications
      .map((a) => a.external_job_id)
      .filter((id): id is string => Boolean(id)),
  );

  const blocked = employerGuard([
    ...employerBlocks,
    ...profile.targeting.excludedCompanies,
  ]);
  async function queueDiscoveredJob(
    job: DiscoveredJob,
    prepared?: ResumeSnapshot,
    cached?: QaItem[],
  ) {
    if (blocked(job)) {
      toast.error(
        "Your employer blocklist prevents preparing this application.",
      );
      return;
    }
    const { snapshot } = prepared
      ? { snapshot: prepared }
      : await tailorResume(
          {
            company: job.company,
            role: job.role,
            description: job.description,
          },
          profile,
          1,
        );
    let answers = fillAnswers([], profile.qa_defaults);
    if (boardEndpoint(job.url)) {
      try {
        let fields = cached;
        if (!fields) {
          const form = await careerRequest("questions", { url: job.url });
          if (!form.ok) throw Error();
          fields = (await form.json()) as QaItem[];
        }
        if (
          blocked({
            ...job,
            description: fields.map((f) => f.question).join(" "),
          })
        ) {
          toast.error("This form mentions an excluded employer.");
          return;
        }
        answers = [
          ...contactDraft(profile, job.url),
          ...mergeQuestions(answers, fields, profile.links, [
            ...profile.skills.flatMap((g) => g.items),
            ...profile.experiences.flatMap((e) => e.tools),
            ...profile.projects.flatMap((e) => e.tools),
          ]),
        ];
      } catch {
        toast.error(
          "Couldn’t load employer questions. Check the original posting.",
        );
      }
    }
    setSelected({ ...jobRecord(job, "Saved", snapshot), qa_answers: answers });
  }

  function jobRecord(
    job: DiscoveredJob,
    status: "Applied" | "Saved",
    snapshot: ResumeSnapshot | null,
  ): CareerApplication {
    const now = new Date().toISOString();
    return {
      ...emptyDraft(profile.user_id),
      company: job.company,
      role: job.role,
      status,
      applied_at: status === "Applied" ? now : null,
      source: job.source,
      external_job_id: job.externalId,
      job_url: job.url,
      location: job.location,
      remote_type: job.remoteType,
      salary_min: job.salaryMin,
      salary_max: job.salaryMax,
      salary_currency: job.salaryCurrency,
      job_description: job.description,
      fit_score: job.fitScore,
      fit_reasons: supportedReasons(job,profile),
      last_activity_at: now,
      stage_history: [{ stage: status, at: now, postedAt: job.postedAt }],
      resume_snapshot: snapshot,
      cover_letter: "",
      qa_answers: [],
      notes: "",
    };
  }

  async function markApplied(job: DiscoveredJob, snapshot?: ResumeSnapshot) {
    if (blocked(job)) {
      toast.error("Your employer blocklist prevents recording this listing.");
      return;
    }
    await saveApp.mutateAsync(jobRecord(job, "Applied", snapshot ?? null));
  }

  async function importLegacy() {
    setImporting(true);
    try {
      for (const item of legacyItems) {
        const status = mapLegacyStage(item.stage);
        const now = item.created_at || new Date().toISOString();
        const parts = item.title.split(" - ");
        const company = parts.length > 1 ? parts[0].trim() : item.title;
        const role =
          parts.length > 1 ? parts.slice(1).join(" - ").trim() : item.title;
        await saveApp.mutateAsync({
          legacy_entry_id: item.id,
          company,
          role,
          status,
          source: "Manual",
          job_url: "",
          location: "",
          remote_type: "",
          salary_min: null,
          salary_max: null,
          salary_currency: "USD",
          job_description: "",
          fit_score: null,
          fit_reasons: [],
          applied_at: status === "Saved" ? null : now,
          last_activity_at: now,
          stage_history: [{ stage: status, at: now }],
          resume_snapshot: null,
          cover_letter: "",
          qa_answers: [],
          notes: item.details,
        });
      }
    } finally {
      setImporting(false);
    }
  }

  return (
    <main className={"hb-page " + s.page}>
      <Head>
        <title>Career · Homebase</title>
      </Head>
      <header className="hb-title">
        <h1>Career</h1>
        <div className={s.headerActions}>
          <button
            className="hb-secondary"
            disabled={loading || isError}
            onClick={() => setImportingResume(true)}
          >
            <FileUp size={16} />
            Import resume
          </button>
          <button
            className="hb-primary"
            disabled={loading || isError}
            onClick={() => setSelected(emptyDraft(userId ?? ""))}
          >
            <span aria-hidden="true" className={s.addSymbol}>
              +
            </span>
            Add application
          </button>
        </div>
      </header>
      <PageGuide
        userId={userId}
        pageId="career"
        hideTrigger
        title="Career hub"
        summary="Track applications, manage your reusable Experience Bank, discover open roles, and tailor résumés and cover letters in one workflow."
        steps={[
          "Start in Experience Bank to add your work history, projects, skills, and optional salary/location preferences.",
          "Use Pipeline to track stages from Saved to Offer, and Analytics to monitor response rates.",
          "Open Jobs to scan Greenhouse, Lever, and Ashby boards you add (plus optional daily queue).",
          "Use Gmail sync (optional) to track email updates and draft recruiter follow-ups.",
        ]}
        links={[
          { label: "Calendar", href: "/calendar", note: "plan interviews on your schedule" },
          { label: "Settings", href: "/profile", note: "add your Gemini API key" },
          { label: "Home", href: "/app", note: "displays active stage counts" },
        ]}
        setupNote={
          <>
            <strong>Optional setup for full AI &amp; autofill:</strong> Add a{" "}
            <a
              href="https://aistudio.google.com/apikey"
              target="_blank"
              rel="noopener noreferrer"
              className="text-mint underline-offset-2 hover:underline"
            >
              Gemini API key
            </a>{" "}
            in{" "}
            <Link
              href="/profile"
              className="text-mint underline-offset-2 hover:underline"
            >
              Settings
            </Link>{" "}
            for AI tailoring, cover letters, screening drafts, and résumé PDF
            import. For one-click application autofill,{" "}
            <a
              download
              href="/jobs/homebase-review.zip"
              className="text-mint underline-offset-2 hover:underline"
            >
              download the Chrome extension (v1.10.6)
            </a>
            , unzip it, open <code className="text-ink/85">chrome://extensions</code>
            , enable Developer mode, and load unpacked.
          </>
        }
      />

      <nav className={s.tabs} aria-label="Career sections">
        {TABS.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            aria-pressed={tab === id}
            onClick={() => setTab(id)}
          >
            <Icon size={15} aria-hidden="true" />
            {label}
            {id === "pipeline" && applications.length > 0 && (
              <span className={s.tabCount}>{applications.length}</span>
            )}
            {tab === id && (
              <motion.span
                aria-hidden="true"
                className={s.underline}
                layoutId={reduced ? undefined : "career-tab-underline"}
                transition={{ type: "spring", stiffness: 520, damping: 38 }}
              />
            )}
          </button>
        ))}
      </nav>

      {legacyItems.length > 0 && (
        <div className={"panel " + s.banner}>
          <p>
            Found {legacyItems.length} existing career{" "}
            {legacyItems.length === 1 ? "entry" : "entries"} from your previous
            tracker.
          </p>
          <button
            type="button"
            className="hb-secondary"
            disabled={importing}
            onClick={importLegacy}
          >
            {importing ? "Importing…" : "Import to pipeline"}
          </button>
        </div>
      )}

      {loading ? (
        <Skeleton className="h-64" />
      ) : isError ? (
        <button className="hb-secondary" onClick={refetch}>
          Retry loading career
        </button>
      ) : tab === "pipeline" ? (
        applications.length ? (
          <PipelineView applications={applications} onSelect={setSelected} />
        ) : (
          <div className="panel hb-empty">
            <BriefcaseBusiness />
            <h2>No applications yet</h2>
            <p>
              Build your Experience Bank, discover matching openings, or add an
              application manually.
            </p>
            <button
              className="hb-primary"
              onClick={() => setSelected(emptyDraft(userId ?? ""))}
            >
              <span aria-hidden="true" className={s.addSymbol}>
                +
              </span>
              Add application
            </button>
          </div>
        )
      ) : tab === "discover" ? (
        <DiscoverPanel
          now={nowMs}
          blocked={blocked}
          existing={records}
          blocks={employerBlocks}
          profile={profile}
          scanNonce={scanNonce}
          onManageBoards={() => {
            setBankSection("targeting");
            setTab("bank");
          }}
          onDismissJob={(key) => {
            if (!userId) return;
            const prev = profile.targeting.dismissedJobs ?? [];
            if (prev.includes(key)) return;
            const nextList = [...prev, key].slice(-500);
            const updateDismissed = async (list: string[]) => {
              const nextProfile = {
                ...profile,
                targeting: { ...profile.targeting, dismissedJobs: list },
                updated_at: new Date().toISOString(),
              };
              queryClient.setQueryData(
                ["career", userId, "profile"],
                nextProfile,
              );
              const { error } = await supabase
                .from("career_profiles")
                .update({
                  targeting: nextProfile.targeting,
                  updated_at: nextProfile.updated_at,
                })
                .eq("user_id", userId);
              if (error) {
                queryClient.setQueryData(
                  ["career", userId, "profile"],
                  profile,
                );
                toast.error("Couldn’t hide this job. Please try again.");
                return false;
              }
              notifySync(userId, "career");
              return true;
            };
            void updateDismissed(nextList).then((ok) => {
              if (!ok) return;
              toast.success("Job hidden", {
                duration: 4000,
                action: {
                  label: "Undo",
                  onClick: () => void updateDismissed(prev),
                },
              });
            });
          }}
          onRestoreJobs={() => {
            if (!userId) return;
            const prev = profile;
            const nextProfile = {
              ...profile,
              targeting: { ...profile.targeting, dismissedJobs: [] },
              updated_at: new Date().toISOString(),
            };
            queryClient.setQueryData(["career", userId, "profile"], nextProfile);
            void supabase
              .from("career_profiles")
              .update({
                targeting: nextProfile.targeting,
                updated_at: nextProfile.updated_at,
              })
              .eq("user_id", userId)
              .then(({ error }) => {
                if (error) {
                  queryClient.setQueryData(["career", userId, "profile"], prev);
                  toast.error("Couldn’t restore hidden jobs.");
                  return;
                }
                notifySync(userId, "career");
                toast.success("Restored hidden jobs");
              });
          }}
          onDiscover={discoverJobs}
          onQueueJob={queueDiscoveredJob}
          onApplied={markApplied}
          existingExternalIds={existingExternalIds}
        />
      ) : tab === "gmail" && userId ? (
        <GmailPanel owner={userId} applications={applications} />
      ) : tab === "analytics" ? (
        <AnalyticsPanel applications={applications} />
      ) : (
        <ExperienceBankPanel
          key={profile.updated_at ?? "new"}
          initial={profile}
          saving={saveProfile.isPending}
          activeSection={bankSection}
          onSectionChange={setBankSection}
          onSaveBoards={(boards) =>
            saveProfile.mutate({
              ...profile,
              targeting: { ...profile.targeting, boards },
            })
          }
          onFetchJobs={() => {
            setScanNonce((n) => n + 1);
            setTab("discover");
          }}
          onSave={(next) => saveProfile.mutate(next)}
          onOpenImport={() => setImportingResume(true)}
        />
      )}

      {importingResume && (
        <ResumeImportModal
          aiEnabled={aiMode === "profile"}
          profile={profile}
          saving={saveProfile.isPending}
          onClose={() => setImportingResume(false)}
          onParse={parseResume}
          onApply={async (next) => {
            await saveProfile.mutateAsync(next);
            setTab("bank");
          }}
        />
      )}

      <AnimatePresence>
        {selected && (
          <ApplicationDrawer
            blocked={blocked}
            blocks={employerBlocks}
            allowFill={activeApplication(selected, nowMs)}
            aiMode={aiMode}
            key={selected.id}
            app={selected}
            profile={profile}
            saving={saveApp.isPending || deleteApp.isPending}
            onClose={() => setSelected(null)}
            onSave={async (next) => {
              await saveApp.mutateAsync(next);
            }}
            onDelete={async (id) => {
              await deleteApp.mutateAsync(id);
            }}
            onTailor={tailorResume}
          />
        )}
      </AnimatePresence>
      <div className="mt-auto flex justify-end pt-4">
        <GuideButton userId={userId} pageId="career" label="Guide" />
      </div>
    </main>
  );
}

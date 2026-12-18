import { fillAnswers, contactDraft } from "@/lib/screening";
import Head from "next/head";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { useState } from "react";
import {
  BarChart3,
  BriefcaseBusiness,
  Compass,
  FileUp,
  FileUser,
  Mail,
  Newspaper,
} from "lucide-react";
import { GmailPanel } from "@/components/career/GmailPanel";
import { AnalyticsPanel } from "@/components/career/AnalyticsPanel";
import { ApplicationDrawer } from "@/components/career/ApplicationDrawer";
import { DiscoverPanel } from "@/components/career/DiscoverPanel";
import { ExperienceBankPanel } from "@/components/career/ExperienceBankPanel";
import { PipelineView } from "@/components/career/PipelineView";
import { ResumeImportModal } from "@/components/career/ResumeImportModal";
import { Skeleton } from "@/components/tools/Skeleton";
import type {
  CareerApplication,
  CareerStatus,
  DiscoveredJob,
  ResumeSnapshot,
} from "@/lib/career";
import { SweList, type InboxRow } from "@/components/career/SweList";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/lib/supabaseClient";
import { employerGuard, manualGuard } from "@/lib/dailyDiscovery";
import type { QaItem } from "@/lib/career";
import { boardEndpoint, mergeQuestions } from "@/lib/employerQuestions";
import { toast } from "sonner";
import { careerRequest, useCareer } from "@/lib/useCareer";
import s from "@/styles/career.module.css";

type CareerTab = "swelist" | "gmail" | "pipeline" | "discover" | "analytics" | "bank";

const TABS: { id: CareerTab; label: string; icon: typeof BriefcaseBusiness }[] =
  [
    { id: "pipeline", label: "Pipeline", icon: BriefcaseBusiness },
    { id: "discover", label: "Discover", icon: Compass },
    { id: "swelist", label: "SWE List", icon: Newspaper },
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
    applications,
    legacyItems,
    saveProfile,
    saveApp,
    deleteApp,
    discoverJobs,
    tailorResume,
    parseResume,
    aiMode,
  } = useCareer();

  const [tab, setTab] = useState<CareerTab>("pipeline");
  const [selected, setSelected] = useState<CareerApplication | null>(null);
  const [importingResume, setImportingResume] = useState(false);
  const [importing, setImporting] = useState(false);

  const existingExternalIds = new Set(
    applications
      .map((a) => a.external_job_id)
      .filter((id): id is string => Boolean(id)),
  );

  const inbox = useQuery({
    queryKey:["career",userId,"swelist"],
    enabled:!!userId,
    refetchInterval:60000,
    queryFn:async()=>{
      const since=new Date(Date.now()-45*86400000).toISOString().slice(0,10);
      const result: InboxRow[]=[];
      for(let start=0;;start+=500){
        const {data,error}=await supabase.from("career_swelist")
          .select("listing_id,received,manual_keys,details").eq("user_id",userId!)
          .gte("received",since).order("received",{ascending:false}).order("listing_id").range(start,start+499);
        if(error)throw error;
        result.push(...data as InboxRow[]);
        if(data.length<500)return result;
      }
    }
  });
  const blocked = employerGuard(employerBlocks);
  const manual=manualGuard((inbox.data??[]).flatMap(r=>[...r.manual_keys,r.listing_id]));
  async function queueDiscoveredJob(
    job: DiscoveredJob,
    prepared?: ResumeSnapshot,
    cached?: QaItem[],
  ) {
    if (!inbox.data || inbox.isError || manual(job)) {
      toast.error("Check SWE List before preparing this job.");
      return;
    }
    if (blocked(job)) {
      toast.error("Your employer blocklist prevents preparing this application.");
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
          fields = await form.json() as QaItem[];
        }
        if (blocked({...job, description: fields.map(f=>f.question).join(" ")})) {
          toast.error("This form mentions an excluded employer.");
          return;
        }
        answers = [...contactDraft(profile,job.url), ...mergeQuestions(answers, fields, profile.links, [
          ...profile.skills.flatMap(g => g.items),
          ...profile.experiences.flatMap(e => e.tools),
          ...profile.projects.flatMap(e => e.tools),
        ])];
      } catch {
        toast.error("Couldn’t load employer questions. Check the original posting.");
      }
    }
    const now = new Date().toISOString();
    setSelected({
      ...emptyDraft(profile.user_id),
      company: job.company,
      role: job.role,
      status: "Saved",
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
      fit_reasons: job.fitReasons,
      last_activity_at: now,
      stage_history: [
        { stage: "Saved", at: now },
      ],
      resume_snapshot: snapshot,
      cover_letter: "",
      qa_answers: answers,
      notes: "",
    });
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
          <PipelineView
            applications={applications}
            onSelect={(app) => setSelected(app)}
          />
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
      ) : (tab==="discover" || tab==="swelist") && inbox.isError ? (
        <button className="hb-secondary" onClick={()=>inbox.refetch()}>Retry loading SWE List</button>
      ) : (tab==="discover" || tab==="swelist") && !inbox.data ? (
        <Skeleton className="h-64" />
      ) : tab==="swelist" ? (
        <SweList rows={inbox.data??[]} blocked={blocked}/>
      ) : tab === "discover" ? (
        <DiscoverPanel
          blocked={job=>blocked(job)||manual(job)}
          protectedCount={employerBlocks.length}
          blocks={employerBlocks}
          profile={profile}
          onSaveBoards={(boards) =>
            saveProfile.mutate({
              ...profile,
              targeting: { ...profile.targeting, boards },
            })
          }
          onDiscover={discoverJobs}
          onQueueJob={queueDiscoveredJob}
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
            allowFill={!!inbox.data && !inbox.isError && !manual({company:selected.company,role:selected.role,externalId:selected.external_job_id})}
            aiMode={aiMode}
            key={selected.id}
            app={selected}
            profile={profile}
            saving={saveApp.isPending}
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
    </main>
  );
}

import type { HTMLAttributes, ReactNode } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { games } from "@/lib/games";
import calStyles from "@/styles/calendar.module.css";
import finStyles from "@/styles/finances.module.css";
import budgetStyles from "@/styles/budget.module.css";
import careerStyles from "@/styles/career.module.css";
import goalsStyles from "@/styles/goals.module.css";
import ideasStyles from "@/styles/ideas.module.css";
import healthStyles from "@/styles/health.module.css";
import { cn } from "@/lib/utils";

export function SkeletonCrossfade({
  loading,
  skeleton,
  children,
}: {
  loading: boolean;
  skeleton: ReactNode;
  children: ReactNode;
}) {
  const reduced = useReducedMotion();
  return (
    <div className="relative">
      {!loading && (
        <motion.div
          key="content"
          initial={reduced ? false : { opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: reduced ? 0 : 0.18, ease: "easeOut" }}
        >
          {children}
        </motion.div>
      )}
      <AnimatePresence initial={false}>
        {loading && (
          <motion.div
            key="skeleton"
            initial={false}
            exit={
              reduced
                ? undefined
                : {
                    opacity: 0,
                    position: "absolute",
                    top: 0,
                    left: 0,
                    right: 0,
                    zIndex: 5,
                    pointerEvents: "none",
                    transition: { duration: 0.18, ease: "easeOut" },
                  }
            }
          >
            {skeleton}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

export function Skeleton({
  className,
  ...props
}: HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn("animate-pulse rounded-[var(--radius-control)] bg-line/60", className)}
      aria-hidden
      {...props}
    />
  );
}

function PageShell({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn("dashboard-shell pb-24 md:pb-10", className)}
      aria-busy="true"
      aria-label="Loading"
    >
      {children}
    </div>
  );
}

export function DashboardSkeleton() {
  return (
    <main className="hb-page" aria-busy="true" aria-label="Loading Home">
      <header className="hb-title">
        <div className="space-y-2">
          <Skeleton className="h-9 w-64 max-w-full" />
          <Skeleton className="h-4 w-48" />
        </div>
        <div className="hb-actions">
          <Skeleton className="h-9 w-9" />
          <Skeleton className="h-9 w-28" />
          <Skeleton className="h-9 w-28" />
        </div>
      </header>
      <div className="hb-brief flex min-h-[146px] flex-col justify-between">
        <Skeleton className="h-4 w-28" />
        <Skeleton className="h-6 w-3/4 max-w-lg" />
        <Skeleton className="h-4 w-32" />
      </div>
      <div className="hb-grid">
        <div className="hb-widget hb-todo flex min-h-[208px] flex-col gap-3">
          <Skeleton className="h-5 w-36" />
          <Skeleton className="h-2 w-full" />
          <Skeleton className="h-7 w-full" />
          <Skeleton className="h-7 w-[88%]" />
          <Skeleton className="h-7 w-[76%]" />
        </div>
        <div className="hb-widget hb-calendar flex min-h-[208px] flex-col gap-3">
          <Skeleton className="h-5 w-28" />
          <Skeleton className="h-9 w-full" />
          <Skeleton className="h-9 w-full" />
          <Skeleton className="h-9 w-[85%]" />
        </div>
        {[0, 1, 2].map((i) => (
          <div key={i} className="hb-widget flex min-h-[156px] flex-col gap-3">
            <Skeleton className="h-5 w-24" />
            <Skeleton className="h-8 w-20" />
            <Skeleton className="mt-auto h-10 w-full" />
          </div>
        ))}
      </div>
    </main>
  );
}

export function TodoSkeleton() {
  return <main className="task-layout" aria-label="Loading weekly tasks" aria-busy>
    <header className="task-toolbar"><Skeleton className="h-8 w-48"/></header>
    <div className="task-board">
      <div className="task-week" data-stack="true" data-fit="true">
        {Array.from({length:7},(_,i)=><div className="task-day" key={i}>
          <Skeleton className="m-3 h-6"/>
        </div>)}
      </div>
      <div className="task-backlog"><Skeleton className="m-4 h-5 w-32"/></div>
    </div>
  </main>;
}

export function FinancesSkeleton() {
  return (
    <main
      className={"hb-page " + finStyles.page}
      aria-busy="true"
      aria-label="Loading Finances"
    >
      <header className={finStyles.header}>
        <h1>Finances</h1>
        <div className={finStyles.tabBar} aria-hidden="true">
          {[88, 72, 76, 86].map((w, i) => (
            <div key={i} className={finStyles.tabBtn}>
              <Skeleton className="h-4 rounded-[var(--radius-sm)]" style={{ width: w }} />
            </div>
          ))}
        </div>
      </header>

      <section className={budgetStyles.summary}>
        <div className={budgetStyles.primary}>
          <div className={budgetStyles.line}>
            <Skeleton className="h-[22px] w-48" />
            <Skeleton className="h-4 w-16" />
          </div>
          <Skeleton className="h-[clamp(30px,3.2vw,48px)] w-44" />
          <Skeleton className="h-[19px] w-56 max-w-full" />
          <Skeleton className="mt-2 h-[19px] w-28" />
        </div>
        <div className={budgetStyles.month}>
          <div className={budgetStyles.line}>
            <Skeleton className="h-[22px] w-36" />
            <Skeleton className="h-[19px] w-20" />
          </div>
          <Skeleton className="h-[clamp(22px,2.3vw,34px)] w-32" />
          <Skeleton className="h-[7px] w-full rounded-[var(--radius-xs)]" />
          <Skeleton className="h-[19px] w-44" />
          <div className={budgetStyles.stats}>
            {[0, 1, 2].map((i) => (
              <div key={i}>
                <Skeleton className="h-[16px] w-16" />
                <Skeleton className="mt-[3px] h-[20px] w-20" />
              </div>
            ))}
          </div>
        </div>
      </section>

      <div className="space-y-6">
        <section className={finStyles.kpiGrid}>
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className={`panel ${finStyles.kpiCard}`}>
              <Skeleton className="h-[17px] w-24" />
              <Skeleton className="h-[clamp(26px,2.4vw,33px)] w-32" />
              <Skeleton className="h-[16px] w-36 max-w-full" />
            </div>
          ))}
        </section>

        <section className={finStyles.chartsGrid}>
          <div className={`panel ${finStyles.panelCard}`}>
            <div className={finStyles.panelHead}>
              <div className="space-y-1.5">
                <Skeleton className="h-[22px] w-40" />
                <Skeleton className="h-4 w-56 max-w-full" />
              </div>
              <div className={finStyles.rangeGroup}>
                <Skeleton className="h-6 w-28" />
              </div>
            </div>
            <Skeleton className="h-52 w-full" />
          </div>

          <div className={`panel ${finStyles.panelCard}`}>
            <div className={finStyles.panelHead}>
              <Skeleton className="h-[22px] w-40" />
              <Skeleton className="h-4 w-16" />
            </div>
            <div className={finStyles.donutWrap}>
              <Skeleton className="h-[132px] w-[132px] rounded-full" />
              <div className={finStyles.legendList}>
                {[0, 1, 2, 3].map((i) => (
                  <div key={i} className={finStyles.legendRow}>
                    <Skeleton className="h-4 w-28" />
                    <Skeleton className="h-4 w-14" />
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>

        <section className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Skeleton className="h-[22px] w-36" />
            <div className="flex gap-2">
              <Skeleton className="h-9 w-36" />
              <Skeleton className="h-9 w-40" />
            </div>
          </div>
          <div className={finStyles.accountsGrid}>
            {[0, 1, 2].map((i) => (
              <div key={i} className={`panel ${finStyles.accCard}`}>
                <Skeleton className="h-5 w-16" />
                <Skeleton className="h-[20px] w-32" />
                <Skeleton className="mt-auto h-[28px] w-28" />
              </div>
            ))}
          </div>
        </section>
      </div>
    </main>
  );
}

export function SectionSkeleton({ label }: { label: string }) {
  return (
    <main className="hb-page" aria-busy="true" aria-label={`Loading ${label}`}>
      <header className="hb-title">
        <h1>{label}</h1>
      </header>
      <Skeleton className="mb-6 h-9 w-56 max-w-full" />
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-3">
        {[0, 1, 2, 3, 4, 5].map((i) => (
          <Skeleton key={i} className="h-32" />
        ))}
      </div>
    </main>
  );
}

export function CalendarSkeleton() {
  return (
    <main
      className={"hb-page " + calStyles.page}
      aria-busy="true"
      aria-label="Loading Smart Calendar"
    >
      <header className={calStyles.header}>
        <div className={calStyles.titleGroup}>
          <h1>Smart Calendar</h1>
          <div className={calStyles.navGroup}>
            <Skeleton className="h-9 w-16" />
            <Skeleton className="h-8 w-8" />
            <Skeleton className="h-8 w-8" />
            <Skeleton className="h-6 w-40" />
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Skeleton className="h-9 w-28" />
        </div>
      </header>
      <div className={"panel " + calStyles.calShell}>
        <div className="grid grid-cols-7 gap-px border-b border-line p-3 pl-[58px]">
          {Array.from({ length: 7 }, (_, i) => (
            <Skeleton key={i} className="mx-auto h-5 w-12" />
          ))}
        </div>
        <div className="grid flex-1 grid-cols-7 gap-3 p-4 pl-[70px]">
          {Array.from({ length: 7 }, (_, i) => (
            <div key={i} className="space-y-3">
              <Skeleton className="h-16 w-full" />
              {i % 2 === 0 && <Skeleton className="h-24 w-full" />}
            </div>
          ))}
        </div>
      </div>
    </main>
  );
}

export function HealthSkeleton() {
  return (
    <main
      className={"hb-page hb-health " + healthStyles.page}
      aria-busy="true"
      aria-label="Loading Health"
    >
      <header className="hb-title">
        <h1>Health</h1>
        <Skeleton className="h-9 w-24" />
      </header>
      <div className={ideasStyles.filters}>
        <Skeleton className="h-5 w-10" />
        <Skeleton className="h-5 w-20" />
        <Skeleton className="h-5 w-16" />
      </div>
      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="panel space-y-2 p-4">
            <Skeleton className="h-4 w-16" />
            <Skeleton className="h-7 w-20" />
          </div>
        ))}
      </div>
      <div className="panel space-y-3 p-5">
        <Skeleton className="h-5 w-28" />
        <Skeleton className="h-12 w-full" />
        <Skeleton className="h-12 w-full" />
        <Skeleton className="h-12 w-full" />
      </div>
    </main>
  );
}

export function CareerSkeleton() {
  return (
    <main
      className={"hb-page " + careerStyles.page}
      aria-busy="true"
      aria-label="Loading Career"
    >
      <header className="hb-title">
        <div className="space-y-1">
          <h1>Career</h1>
          <Skeleton className="h-4 w-28" />
        </div>
        <div className={careerStyles.headerActions}>
          <Skeleton className="h-9 w-32" />
          <Skeleton className="h-9 w-36" />
        </div>
      </header>
      <div className={careerStyles.tabs}>
        <Skeleton className="h-5 w-20" />
        <Skeleton className="h-5 w-14" />
        <Skeleton className="h-5 w-20" />
        <Skeleton className="h-5 w-16" />
        <Skeleton className="h-5 w-32" />
      </div>
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className={"panel " + careerStyles.column}>
            <div className={careerStyles.columnHead}>
              <Skeleton className="h-4 w-20" />
              <Skeleton className="h-5 w-6" />
            </div>
            <div className="space-y-2.5 p-3">
              <Skeleton className="h-20 w-full" />
              <Skeleton className="h-20 w-full" />
            </div>
          </div>
        ))}
      </div>
    </main>
  );
}

export function IdeasSkeleton() {
  return (
    <main
      className={"hb-page hb-ideas " + ideasStyles.page}
      aria-busy="true"
      aria-label="Loading Ideas"
    >
      <header className="hb-title">
        <h1>Ideas</h1>
        <Skeleton className="h-9 w-28" />
      </header>
      <div className={ideasStyles.filters}>
        <Skeleton className="h-5 w-10" />
        <Skeleton className="h-5 w-14" />
        <Skeleton className="h-5 w-20" />
        <Skeleton className="h-5 w-14" />
      </div>
      <div className={ideasStyles.grid}>
        {[0, 1, 2].map((i) => (
          <div key={i} className={"panel " + ideasStyles.card}>
            <Skeleton className="h-5 w-3/4" />
            <Skeleton className="mt-3 h-4 w-full" />
            <Skeleton className="mt-2 h-4 w-2/3" />
            <Skeleton className="mt-auto h-4 w-20" />
          </div>
        ))}
      </div>
    </main>
  );
}

export function GoalsSkeleton() {
  return (
    <main
      className={"hb-page hb-goals " + goalsStyles.page}
      aria-busy="true"
      aria-label="Loading Goals"
    >
      <header className="hb-title">
        <h1>Goals</h1>
        <Skeleton className="h-9 w-28" />
      </header>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div className={ideasStyles.filters} style={{ marginBottom: 0 }}>
          <Skeleton className="h-5 w-10" />
          <Skeleton className="h-5 w-14" />
          <Skeleton className="h-5 w-16" />
        </div>
        <Skeleton className="h-9 w-36" />
      </div>
      <div className={ideasStyles.grid}>
        {[0, 1, 2].map((i) => (
          <div key={i} className={"panel " + goalsStyles.card}>
            <Skeleton className="h-5 w-2/3" />
            <Skeleton className="mt-2 h-4 w-1/2" />
            <Skeleton className="mt-auto h-2 w-full" />
            <Skeleton className="mt-3 h-8 w-full" />
          </div>
        ))}
      </div>
    </main>
  );
}

export function GamesSkeleton() {
  return (
    <main className="hb-page game-room" aria-busy="true" aria-label="Loading Daily Games">
      <header className="hb-title">
        <div className="space-y-2">
          <h1>Daily Games</h1>
          <Skeleton className="h-4 w-40" />
        </div>
        <div className="game-score">
          <Skeleton className="h-4 w-24" />
          <Skeleton className="h-1.5 w-full" />
        </div>
      </header>
      <div className="game-grid">
        {games.map(({ title }) => (
          <div
            key={title}
            className="game-tile panel flex min-h-[clamp(130px,14cqw,165px)] flex-col justify-between p-[20px_18px_16px]"
          >
            <Skeleton className="h-7 w-7" />
            <Skeleton className="h-5 w-3/4" />
          </div>
        ))}
      </div>
    </main>
  );
}

export function CalibrateSkeleton() {
  return (
    <main className="hb-page" aria-busy="true" aria-label="Loading Calibrate">
      <header className="hb-title">
        <div className="space-y-2">
          <h1>Calibrate</h1>
          <Skeleton className="h-4 w-48" />
        </div>
        <div className="hb-actions">
          <Skeleton className="h-9 w-20" />
          <Skeleton className="h-9 w-20" />
        </div>
      </header>
      <div className="panel flex h-[380px] flex-col items-center justify-center gap-4 p-6">
        <Skeleton className="h-6 w-48" />
        <Skeleton className="h-4 w-72 max-w-full" />
        <Skeleton className="h-9 w-36" />
      </div>
    </main>
  );
}

export function ProfileSkeleton() {
  return (
    <PageShell>
      <main className="mx-auto flex min-h-svh max-w-2xl flex-col px-4 py-6 sm:px-6">
        <div className="mb-6 flex items-center gap-3">
          <Skeleton className="h-9 w-9 rounded-[var(--radius-control)]" />
          <Skeleton className="h-7 w-28" />
          <Skeleton className="ml-auto h-9 w-32" />
        </div>

        <div className="panel space-y-4 p-5">
          <Skeleton className="h-5 w-28" />
          <div className="grid grid-cols-3 gap-2">
            <Skeleton className="h-9" />
            <Skeleton className="h-9" />
            <Skeleton className="h-9" />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <Skeleton className="h-9" />
            <Skeleton className="h-9" />
          </div>
        </div>

        <div className="panel mt-5 space-y-3 p-5">
          <Skeleton className="h-5 w-36" />
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-10 w-full" />
          ))}
        </div>

        <div className="panel mt-5 space-y-3 p-5">
          <Skeleton className="h-5 w-28" />
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-12 w-full" />
          ))}
        </div>
      </main>
    </PageShell>
  );
}

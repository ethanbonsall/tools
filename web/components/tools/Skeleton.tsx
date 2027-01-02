import type { HTMLAttributes, ReactNode } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import {
  Apple,
  ArrowRight,
  ArrowUpRight,
  BarChart3,
  BriefcaseBusiness,
  CalendarDays,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Coffee,
  Compass,
  Dumbbell,
  Eye,
  FileText,
  FileUser,
  Gamepad2,
  HeartPulse,
  Lightbulb,
  Link2,
  Mail,
  Moon,
  Plus,
  Scale,
  Search,
  SlidersHorizontal,
  Smile,
  Sparkles,
  SquareCheckBig,
  Sun,
  Sunset,
  Target,
  Wallet,
  Zap,
} from "lucide-react";
import { games } from "@/lib/games";
import { frequencies } from "@/lib/goals";
import { statuses } from "@/lib/ideas";
import calStyles from "@/styles/calendar.module.css";
import finStyles from "@/styles/finances.module.css";
import budgetStyles from "@/styles/budget.module.css";
import careerStyles from "@/styles/career.module.css";
import goalsStyles from "@/styles/goals.module.css";
import ideasStyles from "@/styles/ideas.module.css";
import healthStyles from "@/styles/health.module.css";
import { cn } from "@/lib/utils";

export function Skeleton({
  className,
  ...props
}: HTMLAttributes<HTMLSpanElement>) {
  return (
    <span
      className={cn(
        "block animate-pulse rounded-[var(--radius-control)] bg-line/60",
        className,
      )}
      aria-hidden
      {...props}
    />
  );
}

export function SkeletonCrossfade({
  loading,
  skeleton,
  children,
  animateExit = true,
}: {
  loading: boolean;
  skeleton: ReactNode;
  children: ReactNode;
  animateExit?: boolean;
}) {
  const reduced = useReducedMotion();
  return (
    <div className="relative">
      {!loading && (
        <motion.div
          key="content"
          style={{ transform: "translateZ(0)", willChange: "opacity" }}
          initial={reduced || !animateExit ? false : { opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: reduced || !animateExit ? 0 : 0.16, ease: "easeOut" }}
        >
          {children}
        </motion.div>
      )}
      <AnimatePresence initial={false}>
        {loading && (
          <motion.div
            key="skeleton"
            style={{ transform: "translateZ(0)", willChange: "opacity" }}
            initial={false}
            exit={
              reduced || !animateExit
                ? undefined
                : {
                    opacity: 0,
                    position: "absolute",
                    top: 0,
                    left: 0,
                    right: 0,
                    zIndex: 5,
                    pointerEvents: "none",
                    transition: { duration: 0.16, ease: "easeOut" },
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

const homeWidgets = [
  { id: "todo", label: "Today’s to-dos", icon: SquareCheckBig, rows: 3 },
  { id: "calendar", label: "Up next", icon: CalendarDays, rows: 3 },
  { id: "finances", label: "Finances", icon: Wallet, chart: true },
  { id: "health", label: "Health", icon: HeartPulse, metric: true },
  { id: "career", label: "Career", icon: BriefcaseBusiness, metric: true },
  { id: "ideas", label: "Ideas", icon: Lightbulb, rows: 2 },
  { id: "goals", label: "Future Goals", icon: Target, rows: 2 },
  { id: "games", label: "Daily Games", icon: Gamepad2, games: true },
] as const;

export function DashboardSkeleton() {
  return (
    <main className="hb-page" aria-busy="true" aria-label="Loading Home">
      <header className="hb-title">
        <div>
          <h1 className="relative">
            <span className="invisible">Good morning, Ethan</span>
            <Skeleton className="absolute inset-y-[3px] left-0 w-64 max-w-full" />
          </h1>
          <p className="relative">
            <span className="invisible">Saturday, January 2, 2027</span>
            <Skeleton className="absolute inset-y-[2px] left-0 w-52 max-w-full" />
          </p>
        </div>
        <div className="hb-actions" aria-hidden="true">
          <div className="hb-secondary hb-header-search">
            <Search />
          </div>
          <div className="hb-secondary">
            <SlidersHorizontal />
            <span>Customize</span>
          </div>
          <div className="hb-primary">
            <Plus />
            <span>Quick add</span>
          </div>
        </div>
      </header>
      <section className="hb-brief" aria-hidden="true">
        <h2>
          <Sparkles />
          Daily briefing
        </h2>
        <p>Gathering your updates…</p>
        <span className="relative inline-flex items-center gap-[var(--space-2)] text-[13px] font-[560] opacity-50">
          <span className="invisible">Open Finances</span>
          <Skeleton className="absolute inset-y-[2px] left-0 w-24" />
          <ArrowRight size={16} />
        </span>
      </section>
      <div className="hb-grid" aria-hidden="true">
        {homeWidgets.map(({ id, label, icon: Icon, ...rest }) => (
          <article key={id} className={"hb-widget hb-" + id}>
            <h2>
              <Icon />
              {label}
              <span className="ml-auto text-muted">
                <ArrowUpRight />
              </span>
            </h2>
            {"rows" in rest && (
              <div className="space-y-2">
                {Array.from({ length: rest.rows }, (_, i) => (
                  <Skeleton key={i} className="h-[26px] w-full" />
                ))}
              </div>
            )}
            {"chart" in rest && (
              <>
                <strong className="relative block">
                  <span className="invisible">$0,000.00</span>
                  <Skeleton className="absolute inset-y-[4px] left-0 w-28" />
                </strong>
                <p className="relative">
                  <span className="invisible">Spent this month</span>
                  <Skeleton className="absolute inset-y-[3px] left-0 w-24" />
                </p>
                <Skeleton className="mt-[14px] h-[46px] w-full" />
              </>
            )}
            {"metric" in rest && (
              <>
                <strong className="relative block">
                  <span className="invisible">0 / 7</span>
                  <Skeleton className="absolute inset-y-[4px] left-0 w-16" />
                </strong>
                <p className="relative">
                  <span className="invisible">Active opportunities</span>
                  <Skeleton className="absolute inset-y-[3px] left-0 w-32" />
                </p>
                <Skeleton className="mt-4 h-[28px] w-full" />
              </>
            )}
            {"games" in rest && (
              <>
                <div className="hb-puzzles">
                  {games.slice(0, 10).map(({ title }) => (
                    <Skeleton key={title} className="h-[28px] w-full rounded-[7px]" />
                  ))}
                </div>
                <Skeleton className="mt-2 h-[17px] w-24" />
              </>
            )}
          </article>
        ))}
      </div>
    </main>
  );
}

export function TodoSkeleton() {
  return (
    <main className="task-layout" aria-label="Loading weekly tasks" aria-busy="true">
      <header className="task-toolbar">
        <Skeleton className="h-7 w-48" />
      </header>
      <div className="task-board">
        <div className="task-week" data-stack="true" data-fit="true">
          {Array.from({ length: 7 }, (_, i) => (
            <div className="task-day" key={i}>
              <Skeleton className="m-3 h-6" />
            </div>
          ))}
        </div>
        <div className="task-backlog">
          <Skeleton className="m-4 h-5 w-32" />
        </div>
      </div>
    </main>
  );
}

export function FinancesSkeleton() {
  const tabs = [
    { label: "Overview", icon: BarChart3 },
    { label: "Budget", icon: Wallet },
    { label: "Activity", icon: FileText },
    { label: "Accounts", icon: Link2 },
  ];
  return (
    <main
      className={"hb-page " + finStyles.page}
      aria-busy="true"
      aria-label="Loading Finances"
    >
      <header className={finStyles.header}>
        <h1>Finances</h1>
        <nav className={finStyles.tabBar} aria-hidden="true">
          {tabs.map(({ label, icon: Icon }) => (
            <div key={label} className={finStyles.tabBtn}>
              <Icon size={14} />
              <span>{label}</span>
            </div>
          ))}
        </nav>
      </header>

      <section className={budgetStyles.summary} aria-hidden="true">
        <div className={budgetStyles.primary}>
          <div className={budgetStyles.line}>
            <h2>
              <Wallet size={17} />
              Flexible spending
            </h2>
            <span className="relative inline-flex items-center gap-2 text-[13px] font-[550]">
              <span className="invisible">Budget</span>
              <ArrowRight size={15} className="invisible" />
              <Skeleton className="absolute inset-x-0 inset-y-[2px]" />
            </span>
          </div>
          <strong className="relative block">
            <span className="invisible">$0,000.00</span>
            <Skeleton className="absolute inset-y-[6px] left-0 w-48 max-w-full" />
          </strong>
          <p className="relative">
            <span className="invisible">Available through Jan 31, 2027</span>
            <Skeleton className="absolute inset-y-[2px] left-0 w-56 max-w-full" />
          </p>
          <details>
            <summary className="relative list-none">
              <span className="invisible">How this works</span>
              <Skeleton className="absolute inset-y-[2px] left-0 w-28" />
            </summary>
          </details>
        </div>
        <div className={budgetStyles.month}>
          <div className={budgetStyles.line}>
            <h2>Monthly spending</h2>
            <span className="relative">
              <span className="invisible">No limit</span>
              <Skeleton className="absolute inset-y-[2px] right-0 w-16" />
            </span>
          </div>
          <strong className="relative block">
            <span className="invisible">$0,000.00</span>
            <Skeleton className="absolute inset-y-[5px] left-0 w-36 max-w-full" />
          </strong>
          <p className="relative">
            <span className="invisible">$0.00 scheduled</span>
            <Skeleton className="absolute inset-y-[2px] left-0 w-44 max-w-full" />
          </p>
          <div className={budgetStyles.stats}>
            {["Income", "Pay remaining", "Savings rate"].map((label) => (
              <div key={label}>
                <span>{label}</span>
                <b className="relative">
                  <span className="invisible">$0,000.00</span>
                  <Skeleton className="absolute inset-y-[2px] left-0 w-20 max-w-full" />
                </b>
              </div>
            ))}
          </div>
        </div>
      </section>

      <div className="space-y-6" aria-hidden="true">
        <section className={finStyles.kpiGrid}>
          {[
            { label: "Net worth", sub: "Tracked assets less debt" },
            { label: "Cash & banking", sub: "Tracked cash accounts" },
            { label: "Cards & debt", sub: "Credit & loans" },
            { label: "Investments", sub: "Linked and manually tracked" },
          ].map(({ label, sub }) => (
            <div key={label} className={`panel ${finStyles.kpiCard}`}>
              <span className={finStyles.kpiLabel}>{label}</span>
              <span className={`${finStyles.kpiValue} relative`}>
                <span className="invisible">$00,000.00</span>
                <Skeleton className="absolute inset-y-[4px] left-0 w-32 max-w-full" />
              </span>
              <span className={finStyles.kpiSub}>{sub}</span>
            </div>
          ))}
        </section>

        <section className={finStyles.chartsGrid}>
          <div className={`panel ${finStyles.panelCard}`}>
            <div className={finStyles.panelHead}>
              <div>
                <h2 className={finStyles.panelTitle}>Income vs. spending</h2>
                <div className="mt-1 flex items-center gap-4 text-xs text-muted">
                  <Skeleton className="h-[16px] w-28" />
                  <Skeleton className="h-[16px] w-28" />
                </div>
              </div>
              <div className={finStyles.rangeGroup}>
                {["14D", "30D", "90D"].map((d) => (
                  <span key={d} className={finStyles.rangeBtn}>
                    {d}
                  </span>
                ))}
              </div>
            </div>
            <Skeleton className="h-52 w-full" />
          </div>

          <div className={`panel ${finStyles.panelCard}`}>
            <div className={finStyles.panelHead}>
              <h2 className={finStyles.panelTitle}>Spending breakdown</h2>
              <span className="text-xs text-muted">Last 30d</span>
            </div>
            <div className={finStyles.donutWrap}>
              <Skeleton className="h-[124px] w-[124px] rounded-full" />
              <div className={finStyles.legendList}>
                {[0, 1, 2, 3].map((i) => (
                  <div key={i} className={finStyles.legendRow}>
                    <Skeleton className="h-[16px] w-28" />
                    <Skeleton className="h-[16px] w-14" />
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>

        <section className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className={finStyles.panelTitle}>Account balances</h2>
            <div className="flex gap-2">
              <div className="hb-secondary">
                <Plus size={15} /> Manual account
              </div>
              <div className="hb-secondary">Manage connections</div>
            </div>
          </div>
          <div className={finStyles.accountsGrid}>
            {[0, 1, 2].map((i) => (
              <div key={i} className={`panel ${finStyles.accCard}`}>
                <div className={finStyles.accTop}>
                  <span className={`${finStyles.accBadge} relative`}>
                    <span className="invisible">Cash</span>
                    <Skeleton className="absolute inset-0 rounded-[var(--radius-sm)]" />
                  </span>
                </div>
                <div>
                  <div className={`${finStyles.accName} relative`}>
                    <span className="invisible">Checking account</span>
                    <Skeleton className="absolute inset-y-[2px] left-0 w-32 max-w-full" />
                  </div>
                  <div className={`${finStyles.accInst} relative`}>
                    <span className="invisible">Institution</span>
                    <Skeleton className="absolute inset-y-[2px] left-0 w-24 max-w-full" />
                  </div>
                </div>
                <div className={`${finStyles.accBal} relative`}>
                  <span className="invisible">$0,000.00</span>
                  <Skeleton className="absolute inset-y-[3px] left-0 w-28 max-w-full" />
                </div>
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
          <div className={calStyles.navGroup} aria-hidden="true">
            <div className="hb-secondary">Today</div>
            <div className={calStyles.iconBtn}>
              <ChevronLeft size={16} />
            </div>
            <div className={calStyles.iconBtn}>
              <ChevronRight size={16} />
            </div>
            <Skeleton className="ml-[6px] h-[24px] w-40" />
          </div>
        </div>
        <div className="flex items-center gap-2" aria-hidden="true">
          <div className="hb-primary">
            <Plus size={16} />
            New event
          </div>
        </div>
      </header>
      <div className={"panel " + calStyles.calShell} aria-hidden="true">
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
  const metricDefs = [
    { kind: "Mood", icon: Smile },
    { kind: "Energy", icon: Zap },
    { kind: "Sleep", icon: Moon },
    { kind: "Weight", icon: Scale },
  ];
  const mealDefs = [
    { label: "Breakfast", icon: Coffee },
    { label: "Lunch", icon: Sun },
    { label: "Dinner", icon: Sunset },
    { label: "Snack", icon: Apple },
  ];
  return (
    <main
      className={"hb-page hb-health " + healthStyles.page}
      aria-busy="true"
      aria-label="Loading Health"
    >
      <header className="hb-title">
        <h1>Health</h1>
        <div className="hb-secondary" aria-hidden="true">
          <SlidersHorizontal />
          Targets
        </div>
      </header>
      <div className={ideasStyles.filters} aria-hidden="true">
        {(["Log", "Trends", "Calendar"] as const).map((t) => (
          <button key={t} type="button" disabled aria-pressed={t === "Log"}>
            {t}
          </button>
        ))}
      </div>
      <div className={healthStyles.dateBar} aria-hidden="true">
        <div className="hb-icon">
          <ChevronLeft />
        </div>
        <span className="relative px-1">
          <span className="invisible">Today · Thu, Jan 2</span>
          <Skeleton className="absolute inset-x-1 inset-y-[2px]" />
        </span>
        <div className="hb-icon">
          <ChevronRight />
        </div>
      </div>
      <section className={healthStyles.metrics} aria-hidden="true">
        {metricDefs.map(({ kind, icon: Icon }) => (
          <div key={kind} className={"panel " + healthStyles.metric}>
            <span>
              <Icon />
              {kind}
              <Plus />
            </span>
            <strong className="relative">
              <span className="invisible">Good</span>
              <Skeleton className="absolute inset-y-[3px] left-0 w-24 max-w-full" />
            </strong>
          </div>
        ))}
      </section>
      <div className={healthStyles.columns} aria-hidden="true">
        <section className={"panel " + healthStyles.section}>
          <div className={healthStyles.row}>
            <h2>Meals</h2>
            <span className="relative">
              <span className="invisible">0,000 kcal</span>
              <Skeleton className="absolute inset-y-[1px] right-0 w-20" />
            </span>
          </div>
          {mealDefs.map(({ label, icon: Icon }) => (
            <div key={label} className={healthStyles.row}>
              <Icon />
              <span>{label}</span>
              <Plus />
            </div>
          ))}
        </section>
        <div className={healthStyles.rightStack}>
          <section className={"panel " + healthStyles.section}>
            <div className={healthStyles.row}>
              <h2>Exercise</h2>
            </div>
            <div className={healthStyles.row}>
              <Dumbbell />
              <span>Add exercise</span>
              <Plus />
            </div>
          </section>
          <section
            className={
              "panel " + healthStyles.section + " " + healthStyles.notesSection
            }
          >
            <div className={healthStyles.row}>
              <h2>Notes</h2>
              <div className={healthStyles.eyeBtn}>
                <Eye size={16} />
              </div>
            </div>
            <div className={healthStyles.notesInput}>
              <Skeleton className="h-full min-h-[76px] w-full" />
            </div>
          </section>
        </div>
      </div>
    </main>
  );
}

export function CareerSkeleton() {
  const tabs = [
    { label: "Pipeline", icon: BriefcaseBusiness },
    { label: "Jobs", icon: Compass },
    { label: "Analytics", icon: BarChart3 },
    { label: "Gmail", icon: Mail },
    { label: "Experience Bank", icon: FileUser },
  ];
  const columns = [
    "Saved",
    "Ready to Apply",
    "Applied",
    "Interviewing",
    "Outcome",
  ];
  return (
    <main
      className={"hb-page " + careerStyles.page}
      aria-busy="true"
      aria-label="Loading Career"
    >
      <header className="hb-title">
        <div>
          <h1>Career</h1>
          <span className="text-sm text-mint">Install extension</span>
        </div>
        <div className={careerStyles.headerActions} aria-hidden="true">
          <div className="hb-secondary">Import resume</div>
          <div className="hb-primary">
            <span>+</span>
            Add application
          </div>
        </div>
      </header>
      <nav className={careerStyles.tabs} aria-hidden="true">
        {tabs.map(({ label, icon: Icon }, i) => (
          <button key={label} type="button" disabled aria-pressed={i === 0}>
            <Icon size={15} aria-hidden="true" />
            {label}
          </button>
        ))}
      </nav>
      <div className={careerStyles.toolbar} aria-hidden="true">
        <div className={careerStyles.toolbarLeft}>
          <div className={careerStyles.searchInput}>
            <Search aria-hidden="true" />
            <span className="text-[13px] text-muted">
              Search company, role, location…
            </span>
          </div>
          <div className={careerStyles.select + " flex items-center"}>
            All stages
          </div>
        </div>
        <div className={careerStyles.viewSwitch}>
          <button type="button" disabled aria-pressed="true">
            Board
          </button>
          <button type="button" disabled aria-pressed="false">
            Table
          </button>
        </div>
      </div>
      <div className={careerStyles.kanban} aria-hidden="true">
        {columns.map((title) => (
          <div key={title} className={"panel " + careerStyles.column}>
            <div className={careerStyles.columnHead}>
              <span>{title}</span>
              <Skeleton className="h-[18px] w-6" />
            </div>
            <Skeleton className="h-[88px] w-full" />
            <Skeleton className="h-[88px] w-full" />
          </div>
        ))}
      </div>
    </main>
  );
}

export function IdeasCardSkeletons() {
  return (
    <div className={ideasStyles.grid} aria-busy="true" aria-label="Loading ideas">
      {[0, 1, 2].map((i) => (
        <div key={i} className={"panel " + ideasStyles.card} aria-hidden="true">
          <span className={ideasStyles.cardTitle}>
            <span className={ideasStyles.ideaName + " flex-1"}>
              <span className={ideasStyles.grip} />
              <strong className="relative flex-1">
                <span className="invisible">Idea title</span>
                <Skeleton className="absolute inset-y-[2px] left-0 w-3/4" />
              </strong>
            </span>
            <ChevronRight aria-hidden="true" />
          </span>
          <span className={ideasStyles.preview + " relative"}>
            <span className="invisible">
              {"Short description line one\nShort description line two"}
            </span>
            <Skeleton className="absolute left-0 top-[3px] h-[14px] w-full" />
            <Skeleton className="absolute left-0 top-[24px] h-[14px] w-2/3" />
          </span>
          <span className={ideasStyles.meta}>
            <span className={ideasStyles.badge + " relative"}>
              <span className="invisible">In progress</span>
              <Skeleton className="absolute inset-0 rounded-[var(--pill)]" />
            </span>
            <span className="relative">
              <span className="invisible">2 of 4 steps</span>
              <Skeleton className="absolute inset-y-[1px] left-0 w-16" />
            </span>
          </span>
          <span className={ideasStyles.meter}>
            <Skeleton className="h-full w-1/2 rounded-[5px]" />
          </span>
          <span className={ideasStyles.next + " relative"}>
            <span className="invisible">
              <b>Next:</b> Next step
            </span>
            <Skeleton className="absolute inset-y-[2px] left-0 w-1/2" />
          </span>
        </div>
      ))}
    </div>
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
        <div className="hb-primary" aria-hidden="true">
          <Plus />
          New idea
        </div>
      </header>
      <div className={ideasStyles.filters} aria-hidden="true">
        {(["All", ...statuses] as const).map((label) => (
          <button key={label} type="button" disabled aria-pressed={label === "All"}>
            {label}
          </button>
        ))}
      </div>
      <IdeasCardSkeletons />
    </main>
  );
}

export function GoalsSkeleton() {
  return (
    <main
      className={"hb-page hb-goals " + ideasStyles.page}
      aria-busy="true"
      aria-label="Loading Goals"
    >
      <header className="hb-title">
        <h1>Goals</h1>
        <div className="hb-primary" aria-hidden="true">
          <Plus />
          New goal
        </div>
      </header>
      <div
        className={ideasStyles.filters + " " + goalsStyles.filters}
        aria-hidden="true"
      >
        {(["All", ...frequencies] as const).map((label) => (
          <button key={label} type="button" disabled aria-pressed={label === "All"}>
            {label}
          </button>
        ))}
        <label className={goalsStyles.category}>
          <select disabled defaultValue="All" aria-label="Filter by category">
            <option value="All">All categories</option>
          </select>
          <ChevronDown />
        </label>
      </div>
      <div className={ideasStyles.grid} aria-hidden="true">
        {[0, 1, 2].map((i) => (
          <div key={i} className={"panel " + goalsStyles.card}>
            <Skeleton className="h-[22px] w-2/3" />
            <Skeleton className="mt-2 h-[18px] w-1/2" />
            <Skeleton className="mt-auto h-2 w-full" />
            <Skeleton className="mt-3 h-[34px] w-full" />
          </div>
        ))}
      </div>
    </main>
  );
}

export function GamesSkeleton() {
  return (
    <main
      className="hb-page game-room"
      aria-busy="true"
      aria-label="Loading Daily Games"
    >
      <header className="hb-title">
        <div>
          <h1>Daily Games</h1>
          <p className="invisible" aria-hidden="true">
            Wednesday, January 1
          </p>
        </div>
        <div className="game-score" aria-hidden="true">
          <span className="invisible">0 / {games.length} played</span>
          <Skeleton className="h-[5px] w-full rounded-[9px]" />
        </div>
      </header>
      <div className="game-grid" aria-hidden="true">
        {games.map(({ title, icon: Icon }) => (
          <div key={title} className="game-tile panel">
            <div className="flex min-h-[clamp(130px,14cqw,165px)] flex-1 flex-col items-start justify-between gap-[32px] p-[20px_18px_16px]">
              <span className="game-symbol opacity-40">
                <Icon />
              </span>
              <h2>{title}</h2>
            </div>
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
        <div>
          <h1>Calibrate</h1>
          <Skeleton className="mt-[6px] h-[21px] w-48" />
        </div>
        <div className="hb-actions" aria-hidden="true">
          <div className="hb-secondary">Rules</div>
          <div className="hb-secondary">History</div>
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
          <h1 className="font-display text-2xl font-semibold tracking-tight">
            Settings
          </h1>
          <Skeleton className="ml-auto h-[34px] w-[124px]" />
        </div>

        <div className="panel space-y-4 p-5">
          <h2 className="font-semibold">Appearance</h2>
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
          <h2 className="font-semibold">Sections and dock</h2>
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-[51px] w-full" />
          ))}
        </div>

        <div className="panel mt-5 space-y-3 p-5">
          <h2 className="font-semibold">Integrations</h2>
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-[56px] w-full" />
          ))}
        </div>
      </main>
    </PageShell>
  );
}

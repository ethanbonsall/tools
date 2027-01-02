import { usePlaidSnapshot } from "@/lib/useBanks";
import { fetchFinanceSnapshot } from "@/lib/financeCache";
import {
  buildUnifiedLedger,
  buildDailyCashflow,
  findAppleAccount,
} from "@/lib/financeView";
import { beforeEvent } from "@/lib/briefing";
import Head from "next/head";
import { allocate } from "@/lib/budget";
import { useBudget } from "@/lib/useBudget";
import {
  InterviewPlan,
  ProgressMatches,
} from "@/components/homebase/Connections";
import { activitySignals } from "@/lib/progressMatches";
import type { Exercise } from "@/lib/health";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import {
  ArrowUpRight,
  Check,
  Plus,
  SlidersHorizontal,
  FileText,
  Search,
} from "lucide-react";
import { useRequireAuth } from "@/lib/auth";
import { useProfile } from "@/lib/userCache";
import { FocusPlan, usePlanningSources } from "@/components/homebase/FocusPlan";
import {
  addDaysISO,
  expandRecurringEvents,
  formatShortTime,
  readCalendarEvent,
  writeCalendarEvent,
} from "@/lib/calendar";
import { readIdea } from "@/lib/ideas";
import { burstConfetti } from "@/lib/confetti";
import { supabase } from "@/lib/supabaseClient";
import { dateKey, section, useWorkspace, type Section } from "@/lib/workspace";
import { games, playedGames } from "@/lib/games";

import { progress as goalProgress } from "@/lib/goals";
import { useEntries } from "@/lib/entries";
import { useControls } from "@/components/tools/AppNav";
import { Briefing, type Highlight } from "@/components/homebase/Briefing";
import {
  GuideButton,
  PageGuide,
  SetupBanner,
} from "@/components/homebase/PageGuide";
import { Skeleton } from "@/components/tools/Skeleton";

function Widget({
  id,
  title,
  children,
  query,
}: {
  id: Section;
  title?: string;
  children: ReactNode;
  query: { isPending: boolean; isLoadingError: boolean };
}) {
  const { label, icon: Icon } = section(id);
  return (
    <article className={"hb-widget hb-" + id}>
      <h2>
        <Icon />
        {title || label}
        <Link prefetch={false} href={"/" + id} aria-label={"Open " + label}>
          <ArrowUpRight />
        </Link>
      </h2>
      {query.isPending ? (
        <Skeleton className="h-16" />
      ) : query.isLoadingError ? (
        <p>Unable to load {label}.</p>
      ) : (
        children
      )}
    </article>
  );
}

function Spending({ amounts }: { amounts: number[] }) {
  const total = amounts.reduce((a, b) => a + b, 0);
  const high = Math.max(...amounts, 1);
  const points = amounts
    .map(
      (v, i) =>
        (i * 300) / Math.max(1, amounts.length - 1) +
        "," +
        (46 - (42 * Math.max(0, v)) / high),
    )
    .join(" ");
  return (
    <>
      <strong>
        {total.toLocaleString("en-US", { style: "currency", currency: "USD" })}
      </strong>
      <p>Spent this month</p>
      <svg
        className="hb-chart"
        viewBox="0 0 300 50"
        preserveAspectRatio="none"
        aria-label="Daily spending this month"
        role="img"
      >
        <defs>
          <linearGradient id="spend" x2="0" y2="1">
            <stop stopColor="currentColor" stopOpacity=".3" />
            <stop offset="1" stopColor="currentColor" stopOpacity="0" />
          </linearGradient>
        </defs>
        <polygon fill="url(#spend)" points={"0,50 " + points + " 300,50"} />
        <polyline
          points={points}
          fill="none"
          stroke="currentColor"
          strokeLinejoin="round"
          strokeWidth="2"
          vectorEffect="non-scaling-stroke"
        />
      </svg>
    </>
  );
}

export default function Dashboard() {
  const { user, userId } = useRequireAuth();
  const { data: profile } = useProfile(user);
  const { hidden, enabled } = useWorkspace();
  const open = useControls();
  const on = (id: Section) => !!userId && !hidden.includes(id);
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 30000);
    return () => clearInterval(timer);
  }, []);
  const today = dateKey(now);
  const week = Array.from(
    { length: 7 },
    (_, i) =>
      new Date(now.getFullYear(), now.getMonth(), now.getDate() - 6 + i),
  );
  const sources = usePlanningSources();
  const { tasks, ideas, goals } = sources;
  const calendar = useEntries("calendar", on("calendar"));
  const events = useMemo(
    () =>
      expandRecurringEvents(
        calendar.items.map(readCalendarEvent),
        today,
        addDaysISO(today, 90),
      ),
    [calendar.items, today],
  );
  const career = useQuery({
    queryKey: ["career", userId, "applications", "home"],
    enabled: on("career"),
    refetchInterval: 60000,
    refetchOnMount: "always",
    queryFn: async () => {
      const { data, error } = await supabase
        .from("career_applications")
        .select(
          "id,company,role,status,applied_at,last_activity_at,last_email_at,source",
        )
        .eq("user_id", userId)
        .in("status", ["Applied", "Assessment", "Interview", "Offer"]);
      if (error) throw error;
      return data;
    },
  });
  const played = useEntries("games", on("games"));
  const checked = playedGames(played.items);
  const plaid = usePlaidSnapshot(on("finances") ? userId : null);
  const finance = useQuery({
    queryKey: ["finance", userId],
    enabled: on("finances"),
    queryFn: () => fetchFinanceSnapshot(userId!),
  });
  const budget = useBudget(on("finances") ? userId : null);
  const ledger = useMemo(() => {
    if (
      !budget.query.isSuccess ||
      !finance.data ||
      !plaid.data ||
      plaid.data.banks.some((b) => b.status !== "ok")
    )
      return null;
    const apple = findAppleAccount(finance.data.accounts);
    return allocate(
      buildUnifiedLedger(
        plaid.data.banks,
        apple ? finance.data.txs.filter((t) => t.account_id === apple.id) : [],
      ),
      budget.plan,
    );
  }, [finance.data, plaid.data, budget.plan, budget.query.isSuccess]);
  const spending = useMemo(() => {
    if (!ledger) return null;
    return buildDailyCashflow(
      ledger,
      Math.max(15, Number(today.slice(8))),
      today,
    ).series.map((d) => d.spending);
  }, [ledger, today]);
  const health = useQuery({
    queryKey: ["health", userId, "home", today],
    enabled: on("health"),
    queryFn: async () => {
      const { data, error } = await supabase
        .from("health_daily_logs")
        .select("id,log_date")
        .eq("user_id", userId)
        .gte("log_date", dateKey(week[0]))
        .lte("log_date", today);
      if (error) throw error;
      return data;
    },
  });
  const logId = health.data?.find((log) => log.log_date === today)?.id;
  const exercise = useQuery({
    queryKey: ["health", userId, "home-exercise", logId],
    enabled: on("health") && on("goals") && !!logId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("health_exercises")
        .select("id,daily_log_id,activity_type,duration_minutes,sort_order")
        .eq("daily_log_id", logId);
      if (error) throw error;
      return data as Exercise[];
    },
  });
  if (!user) return null;
  const name = (profile?.username || user.username || "").split(/[ ._-]+/)[0];
  const hour = now.getHours();
  const todos = (tasks.query.data?.todos ?? []).filter(
    (t) => t.task_date === today,
  );
  const done = todos.filter((t) => t.completed).length;
  const left = todos.length - done;
  const clock = now.toTimeString().slice(0, 5);
  const upcoming = events
    .filter(
      (e) =>
        e.day > today ||
        (e.day === today && (e.allDay || e.startTime >= clock)),
    )
    .sort(
      (a, b) =>
        a.day.localeCompare(b.day) || a.startTime.localeCompare(b.startTime),
    );
  const next = upcoming.find((e) => !e.allDay && e.day === today);
  const jobs = career.data ?? [];
  const interviews = jobs.filter((j) => j.status === "Interview").length;
  const openIdeas = ideas.items
    .map(readIdea)
    .filter((i) => i.status !== "Done");
  const due = on("todo")
    ? (tasks.query.data?.todos ?? []).filter(
        (t) => !t.completed && t.due_date && t.due_date <= today,
      ).length
    : 0;
  const goal =
    goals.items.find((g) => !goalProgress(g, today).done) ?? goals.items[0];
  const progress = goal ? goalProgress(goal, today).percent : 0;
  const logs = new Set(health.data?.map((row) => row.log_date));
  const highlights: Highlight[] = [];
  if (due)
    highlights.push({
      id: "todo",
      text:
        due +
        (due === 1 ? " task is" : " tasks are") +
        " due today or overdue.",
    });
  if (on("calendar") && next) {
    const suggestion =
      on("todo") && !due
        ? beforeEvent(left, now, new Date(today + "T" + next.startTime))
        : null;
    highlights.push({
      id: suggestion ? "todo" : "calendar",
      text:
        suggestion ||
        "Your next event starts at " + formatShortTime(next.startTime) + ".",
    });
  }
  if (
    !due &&
    on("todo") &&
    todos.length &&
    !highlights.some((h) => h.id === "todo")
  )
    highlights.push({
      id: "todo",
      text: left
        ? left +
          (left === 1 ? " task remains" : " tasks remain") +
          " on today’s list."
        : "Today’s to-dos are complete.",
    });
  if (on("finances") && spending && spending.length >= 15) {
    const previous = spending.slice(-15, -8).reduce((a, b) => a + b, 0);
    const recent = spending.slice(-8, -1).reduce((a, b) => a + b, 0);
    if (
      previous > 0 &&
      Math.abs(recent - previous) >= 25 &&
      Math.abs(recent / previous - 1) >= 0.15
    )
      highlights.push({
        id: "finances",
        text:
          "Spending over the last seven full days was " +
          Math.round(Math.abs(recent / previous - 1) * 100) +
          "% " +
          (recent > previous ? "higher" : "lower") +
          " than the week before.",
      });
  }
  if (on("career") && interviews)
    highlights.push({
      id: "career",
      text:
        interviews +
        (interviews === 1 ? " application is" : " applications are") +
        " at the interview stage.",
    });
  if (on("health") && logs.size)
    highlights.push({
      id: "health",
      text: "You logged health data on " + logs.size + " of the last 7 days.",
    });
  if (on("goals") && goal && progress)
    highlights.push({
      id: "goals",
      text:
        progress === 100
          ? "You’ve reached a goal."
          : "You’re " + progress + "% of the way to an active goal.",
    });
  const pending = [
    tasks.query,
    calendar.query,
    career,
    health,
    goals.query,
  ].some((q) => q.isLoading);
  const quick = on("todo") ? "task" : on("ideas") ? "idea" : null;
  return (
    <main className="hb-page">
      <Head>
        <title>Home · Homebase</title>
      </Head>
      <header className="hb-title">
        <div>
          <h1>
            Good {hour < 12 ? "morning" : hour < 18 ? "afternoon" : "evening"}
            {name ? ", " + name : ""}
          </h1>
          <p>
            {now.toLocaleDateString("en-US", {
              weekday: "long",
              month: "long",
              day: "numeric",
              year: "numeric",
            })}
          </p>
        </div>
        <div className="hb-actions">
          <button
            aria-label="Search sections and actions"
            className="hb-secondary hb-header-search"
            onClick={() => open("search")}
          >
            <Search />
          </button>
          <button
            aria-label="Customize sections"
            className="hb-secondary"
            onClick={() => open("customize")}
          >
            <SlidersHorizontal />
            <span>Customize</span>
          </button>
          {quick && (
            <button
              aria-label="Quick add"
              className="hb-primary"
              onClick={() => open(quick)}
            >
              <Plus />
              <span>Quick add</span>
            </button>
          )}
        </div>
      </header>
      <SetupBanner userId={userId} hideTrigger />
      <PageGuide
        userId={userId}
        pageId="home"
        hideTrigger
        title="Home dashboard"
        summary="Your daily overview pulls live signals from every section you enable. Dismiss anything you don’t need—none of these widgets change your saved data."
        steps={[
          "Check the daily briefing and focus suggestions for what needs attention today.",
          "Click Customize to show, hide, or reorder sections in your workspace.",
          "Use Quick add (or Search) to jump anywhere or capture a task or idea fast.",
        ]}
        links={[
          { label: "ToDo", href: "/todo", note: "powers today’s tasks" },
          { label: "Calendar", href: "/calendar", note: "powers Up next & focus blocks" },
          { label: "Goals", href: "/goals", note: "matches progress automatically" },
          { label: "Settings", href: "/profile", note: "API keys & sections" },
        ]}
      />
      <Briefing highlights={highlights} pending={pending} />
      {on("calendar") &&
        calendar.query.isSuccess &&
        !calendar.query.isError && (
          <FocusPlan
            sources={sources}
            now={now}
            events={events}
            saving={calendar.save.isPending}
            onAdd={(event) =>
              calendar.save.mutate({ item: writeCalendarEvent(event) })
            }
          />
        )}
      <div className="hb-connections">
        {on("goals") && (
          <ProgressMatches
            key={user.id}
            today={today}
            owner={user.id}
            goals={goals}
            signals={activitySignals(
              today,
              on("todo") ? todos : [],
              on("health") ? (exercise.data ?? []) : [],
              on("finances") ? (ledger ?? []) : [],
            )}
          />
        )}
        {on("career") && on("calendar") && (
          <InterviewPlan
            today={today}
            calendar={calendar}
            jobs={jobs.filter((j) => j.status === "Interview")}
          />
        )}
      </div>
      <div className="hb-grid">
        {on("todo") && (
          <Widget id="todo" title="Today’s to-dos" query={tasks.query}>
            <div className="hb-meter">
              <progress value={done} max={todos.length || 1} />
              {done} of {todos.length}
            </div>
            {!todos.length && <p>No to-dos scheduled for today.</p>}
            {[...todos]
              .sort((a, b) => Number(a.completed) - Number(b.completed))
              .slice(0, 3)
              .map((t) => (
                <div className="hb-task" key={t.id}>
                  <button
                    aria-pressed={t.completed}
                    disabled={t.id < 0}
                    aria-label={"Complete " + t.title}
                    className="hb-box"
                    onClick={(event) => {
                      if (!t.completed) burstConfetti(event.currentTarget);
                      tasks.toggle(t);
                    }}
                  >
                    {t.completed && <Check />}
                  </button>
                  <span>{t.title}</span>
                </div>
              ))}
          </Widget>
        )}
        {on("calendar") && (
          <Widget id="calendar" title="Up next" query={calendar.query}>
            {!upcoming.length && (
              <p>No upcoming events. Add one to your calendar.</p>
            )}
            {upcoming.slice(0, 3).map((e) => (
              <div className="hb-event" key={e.id + "-" + e.day}>
                <time>
                  {e.allDay ? "All day" : formatShortTime(e.startTime)}
                </time>
                <span>{e.title}</span>
                <small>
                  {e.day === today
                    ? "Today"
                    : new Date(e.day + "T12:00").toLocaleDateString("en-US", {
                        month: "short",
                        day: "numeric",
                      })}
                </small>
              </div>
            ))}
          </Widget>
        )}
        {on("finances") && (
          <Widget
            id="finances"
            query={{
              isPending: finance.isPending || plaid.isPending,
              isLoadingError: finance.isLoadingError || plaid.isError,
            }}
          >
            {spending ? (
              <Spending amounts={spending.slice(-Number(today.slice(8)))} />
            ) : (
              <p>Check bank status in Finances.</p>
            )}
          </Widget>
        )}
        {on("health") && (
          <Widget id="health" query={health}>
            <strong>{logs.size} / 7</strong>
            <p>Days logged in the last week</p>
            <div className="hb-week">
              {week.map((d) => (
                <span key={dateKey(d)}>
                  <i data-logged={logs.has(dateKey(d))}>
                    {logs.has(dateKey(d)) && <Check />}
                  </i>
                  {d.toLocaleDateString("en-US", { weekday: "narrow" })}
                </span>
              ))}
            </div>
          </Widget>
        )}
        {on("career") && (
          <Widget id="career" query={career}>
            <strong>{jobs.length}</strong>
            <p>Active opportunities</p>
            <div className="hb-stages">
              {["Applied", "Assessment", "Interview", "Offer"].map((stage) => (
                <span key={stage}>
                  <b>{jobs.filter((j) => j.status === stage).length}</b>
                  {stage}
                </span>
              ))}
            </div>
          </Widget>
        )}
        {on("ideas") && (
          <Widget id="ideas" query={ideas.query}>
            {openIdeas.length ? (
              openIdeas.slice(0, 2).map((i) => (
                <div className="hb-note" key={i.id}>
                  <FileText />
                  <span>{i.title}</span>
                </div>
              ))
            ) : (
              <p>
                {ideas.items.length
                  ? "All ideas completed."
                  : "Capture your first idea."}
              </p>
            )}
          </Widget>
        )}
        {on("goals") && (
          <Widget id="goals" query={goals.query}>
            {goal ? (
              <>
                <div className="hb-note">
                  <span>{goal.goal_title}</span>
                </div>
                <div className="hb-meter">
                  <progress value={progress} max={100} />
                  {progress}%
                </div>
              </>
            ) : (
              <p>Set a goal to track your progress.</p>
            )}
          </Widget>
        )}
        {on("games") && (
          <Widget id="games" query={played.query}>
            <div className="hb-puzzles">
              {games.map(({ title, icon: Icon }) => (
                <span
                  key={title}
                  title={title}
                  data-played={checked.has(title)}
                >
                  {checked.has(title) ? <Check /> : <Icon />}
                </span>
              ))}
            </div>
            <small>
              {checked.size} of {games.length} played
            </small>
          </Widget>
        )}
      </div>
      {enabled.length === 1 && (
        <button className="hb-primary mt-5 self-start" onClick={() => open("customize")}>
          Choose sections
        </button>
      )}
      <div className="mt-auto flex items-center justify-end gap-2 pt-4">
        <GuideButton
          userId={userId}
          pageId="setup-overview"
          label="Setup info"
          icon="info"
        />
        <GuideButton userId={userId} pageId="home" label="Guide" />
      </div>
    </main>
  );
}

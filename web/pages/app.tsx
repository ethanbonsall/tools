import { beforeEvent } from "@/lib/briefing";
import Head from "next/head";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useState, type ReactNode } from "react";
import {
  ArrowUpRight,
  Check,
  Plus,
  SlidersHorizontal,
  FileText,
  Grid2X2,
  Blocks,
  WholeWord,
  Hash,
  History,
  Eye,
  Ruler,
  Fish,
  KeyRound,
  Search,
} from "lucide-react";
import { useRequireAuth } from "@/lib/auth";
import { useProfile } from "@/lib/userCache";
import { useTasks } from "@/lib/todoCache";
import { supabase } from "@/lib/supabaseClient";
import { dateKey, section, useWorkspace, type Section } from "@/lib/workspace";
import { games, useEntries } from "@/lib/entries";
import { useControls } from "@/components/tools/AppNav";
import { Briefing, type Highlight } from "@/components/homebase/Briefing";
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
        (46 - (42 * v) / high),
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
  const tasks = useTasks(on("todo") ? userId : null);
  const calendar = useEntries("calendar", on("calendar"), true);
  const career = useEntries("career", on("career"), true);
  const ideas = useEntries("ideas", on("ideas"), true);
  const goals = useEntries("goals", on("goals"));
  const played = useEntries("games", on("games"));
  const finance = useQuery({
    queryKey: ["home", userId, "finance", today],
    enabled: on("finances"),
    queryFn: async () => {
      const { data, error } = await supabase
        .from("transactions")
        .select("amount,date")
        .eq("user_id", userId)
        .eq("is_income", false)
        .gte("date", today.slice(0, 8) + "01")
        .lte("date", today)
        .order("date");
      if (error) throw error;
      if (data.length >= 1000) return null;
      const amounts = Array<number>(now.getDate()).fill(0);
      for (const row of data)
        amounts[Number(row.date.slice(8, 10)) - 1] += Number(row.amount);
      return amounts;
    },
  });
  const health = useQuery({
    queryKey: ["home", userId, "health", today],
    enabled: on("health"),
    queryFn: async () => {
      const { data, error } = await supabase
        .from("health_daily_logs")
        .select("log_date")
        .eq("user_id", userId)
        .gte("log_date", dateKey(week[0]))
        .lte("log_date", today);
      if (error) throw error;
      return data.map((r) => r.log_date);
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
  const upcoming = calendar.items.filter(
    (e) =>
      e.day! > today ||
      (e.day === today && e.starts_at! >= now.toTimeString().slice(0, 5)),
  );
  const jobs = career.items.filter((e) => e.stage !== "Closed");
  const interviews = jobs.filter((j) => j.stage === "Interview").length;
  const goal =
    goals.items.find((g) => g.current! < g.target!) ?? goals.items[0];
  const progress = goal
    ? Math.min(100, Math.round((goal.current! * 100) / goal.target!))
    : 0;
  const logs = new Set(health.data);
  const highlights: Highlight[] = [];
  const suggestion =
    on("todo") && on("calendar") && upcoming[0]?.day === today
      ? beforeEvent(left, now, new Date(today + "T" + upcoming[0].starts_at))
      : null;
  if (suggestion) highlights.push({ id: "todo", text: suggestion });
  else {
    if (on("todo") && todos.length)
      highlights.push({
        id: "todo",
        text: left
          ? "You have " +
            left +
            " to-do" +
            (left === 1 ? "" : "s") +
            " left today."
          : "Today’s to-dos are complete.",
      });
    if (on("calendar") && upcoming.length)
      highlights.push({
        id: "calendar",
        text:
          upcoming[0].day === today
            ? "Your next event starts at " +
              upcoming[0].starts_at?.slice(0, 5) +
              "."
            : "Your next event is on " +
              new Date(upcoming[0].day + "T12:00").toLocaleDateString("en-US", {
                month: "long",
                day: "numeric",
              }) +
              ".",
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
    career.query,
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
      <Briefing highlights={highlights} pending={pending} />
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
                    onClick={() => tasks.toggle(t)}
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
              <div className="hb-event" key={e.id}>
                <time>
                  {new Date(e.day + "T" + e.starts_at).toLocaleTimeString(
                    "en-US",
                    { hour: "numeric", minute: "2-digit" },
                  )}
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
          <Widget id="finances" query={finance}>
            {finance.data ? (
              <Spending amounts={finance.data} />
            ) : (
              <p>Open Finances for your full history.</p>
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
          <Widget id="career" query={career.query}>
            <strong>{jobs.length}</strong>
            <p>Active opportunities</p>
            <div className="hb-stages">
              {["Applied", "Interview", "Offer"].map((stage) => (
                <span key={stage}>
                  <b>{jobs.filter((j) => j.stage === stage).length}</b>
                  {stage}
                </span>
              ))}
            </div>
          </Widget>
        )}
        {on("ideas") && (
          <Widget id="ideas" query={ideas.query}>
            {ideas.items.length ? (
              ideas.items.slice(0, 2).map((i) => (
                <div className="hb-note" key={i.id}>
                  <FileText />
                  <span>{i.title}</span>
                </div>
              ))
            ) : (
              <p>Capture your first idea.</p>
            )}
          </Widget>
        )}
        {on("goals") && (
          <Widget id="goals" query={goals.query}>
            {goal ? (
              <>
                <div className="hb-note">
                  <span>{goal.title}</span>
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
              {[
                WholeWord,
                Blocks,
                Grid2X2,
                Hash,
                History,
                Eye,
                Ruler,
                Fish,
                KeyRound,
              ].map((Icon, i) => (
                <span key={i} title={games[i][0]}>
                  {played.items.some((e) => e.title === games[i][0]) ? (
                    <Check />
                  ) : (
                    <Icon />
                  )}
                </span>
              ))}
              <small>
                {played.items.length} / {games.length}
              </small>
            </div>
          </Widget>
        )}
      </div>
      {enabled.length === 1 && (
        <button className="hb-primary mt-5" onClick={() => open("customize")}>
          Choose sections
        </button>
      )}
    </main>
  );
}

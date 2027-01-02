import { TodoMark } from "@/components/homebase/TodoMark";
import {
  SkeletonCrossfade,
  SectionSkeleton,
  TodoSkeleton,
  FinancesSkeleton,
  ProfileSkeleton,
  DashboardSkeleton,
  CalendarSkeleton,
  HealthSkeleton,
  CareerSkeleton,
  IdeasSkeleton,
  GoalsSkeleton,
  GamesSkeleton,
  CalibrateSkeleton,
} from "./Skeleton";
import Link from "next/link";
import { useRouter } from "next/router";
import {
  createContext,
  useContext,
  useEffect,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { AnimatePresence, LayoutGroup, MotionConfig, motion } from "framer-motion";
import {
  ArrowUpRight,
  ChevronRight,
  LayoutGrid,
  PanelLeftClose,
  PanelLeftOpen,
  Pin,
  Plus,
  Search,
  Settings,
  SlidersHorizontal,
  SquarePen,
} from "lucide-react";
import {
  groups,
  readRailCookie,
  section,
  sections,
  useWorkspace,
  writeRailCookie,
  type Section,
} from "@/lib/workspace";
import { useOptionalAuth } from "@/lib/auth";
import { useProfile } from "@/lib/userCache";
import { useAppearance, readStyleCookie } from "@/context/themecontext";
import { Modal } from "@/components/homebase/Modal";
import { Brand } from "@/components/homebase/Brand";
import { SectionControls } from "@/components/homebase/Preferences";
import { QuickAdd } from "@/components/homebase/QuickAdd";

type Overlay = "search" | "hub" | "customize" | "task" | "idea" | null;
const Controls = createContext<(panel: Overlay) => void>(() => {});
export const useControls = () => useContext(Controls);
const spring = {
  type: "spring" as const,
  stiffness: 480,
  damping: 38,
  mass: 0.85,
};

function Indicator({ axis, animate }: { axis: "sidebar" | "dock"; animate: boolean }) {
  if (!animate) return <span className="hb-active" aria-hidden="true" />;
  return (
    <motion.span
      layoutId={axis}
      transition={spring}
      className="hb-active"
      aria-hidden="true"
    />
  );
}

function Palette({ open }: { open: (panel: Overlay) => void }) {
  const { enabled, hidden } = useWorkspace();
  const router = useRouter();
  const [text, setText] = useState("");
  const [cursor, setCursor] = useState(0);
  const go = (path: string) => {
    open(null);
    void router.push(path);
  };
  const actions = [
    ...enabled.map((s) => ({
      name: s.label,
      icon: s.icon,
      run: () => go("/" + s.id),
    })),
    { name: "Settings", icon: Settings, run: () => go("/profile") },
    ...(!hidden.includes("todo")
      ? [{ name: "Add a to-do", icon: Plus, run: () => open("task") }]
      : []),
    ...(!hidden.includes("ideas")
      ? [{ name: "Capture an idea", icon: SquarePen, run: () => open("idea") }]
      : []),
    {
      name: "Customize sections",
      icon: SlidersHorizontal,
      run: () => open("customize"),
    },
  ].filter((a) =>
    a.name
      .toLowerCase()
      .replace(/-/g, "")
      .includes(text.toLowerCase().trim().replace(/-/g, "")),
  );
  useEffect(() => {
    document
      .getElementById("command-" + cursor)
      ?.scrollIntoView({ block: "nearest" });
  }, [cursor, text]);
  return (
    <Modal title="Quick search" close={() => open(null)}>
      <div className="hb-find">
        <Search />
        <input
          data-focus
          value={text}
          placeholder="Search sections and actions…"
          aria-label="Search sections and actions"
          role="combobox"
          aria-expanded
          aria-controls="commands"
          aria-activedescendant={
            actions.length ? "command-" + cursor : undefined
          }
          onChange={(e) => {
            setCursor(0);
            setText(e.target.value);
          }}
          onKeyDown={(e) => {
            if (!actions.length) return;
            if (e.key === "Enter") {
              e.preventDefault();
              actions[cursor]?.run();
            }
            if (["ArrowDown", "ArrowUp"].includes(e.key)) {
              e.preventDefault();
              setCursor(
                (cursor + (e.key === "ArrowDown" ? 1 : -1) + actions.length) %
                  actions.length,
              );
            }
          }}
        />
      </div>
      <div className="hb-options" id="commands" role="listbox">
        {actions.map(({ name, icon: Icon, run }, i) => (
          <button
            key={name}
            id={"command-" + i}
            role="option"
            aria-selected={i === cursor}
            onClick={run}
          >
            <Icon />
            {name === "ToDo" ? <TodoMark /> : name}
            <ChevronRight />
          </button>
        ))}
        {!actions.length && (
          <p className="hb-hint">No matching sections or actions.</p>
        )}
      </div>
    </Modal>
  );
}

function Hub({ open }: { open: (panel: Overlay) => void }) {
  const { enabled, pins, pin } = useWorkspace();
  return (
    <Modal title="All sections" sheet close={() => open(null)}>
      <p className="hb-hint">
        Home is fixed.{" "}
        {pins.length === 3
          ? "Another pin replaces the last one."
          : "Pin up to three more sections."}
      </p>
      <div className="hb-tiles">
        {enabled.map(({ id, icon: Icon, label }) => (
          <div key={id}>
            <Link prefetch={false} href={"/" + id} onClick={() => open(null)}>
              <Icon />
              {id === "todo" ? <TodoMark /> : label}
            </Link>
            {id !== "app" && (
              <button
                aria-label={(pins.includes(id) ? "Unpin " : "Pin ") + label}
                aria-pressed={pins.includes(id)}
                onClick={() => pin(id)}
              >
                <Pin />
              </button>
            )}
          </div>
        ))}
      </div>
      <div className="hb-choice">
        <button onClick={() => open("customize")}>
          <SlidersHorizontal />
          Sections
        </button>
        <Link href="/profile" onClick={() => open(null)}>
          <Settings />
          Settings
        </Link>
      </div>
    </Modal>
  );
}

const subscribeNoop = () => () => {};

export default function AppNav({ children }: { children: ReactNode }) {
  const router = useRouter();
  const { user, loading: authLoading } = useOptionalAuth();
  const { data: profile } = useProfile(user);
  const { appearance, loaded: appearanceLoaded } = useAppearance();
  const {
    collapsed,
    loaded: workspaceLoaded,
    enabled,
    hidden,
    pins,
    update,
    toggle,
  } = useWorkspace();
  const [panel, open] = useState<Overlay>(null);
  const [pending, setPending] = useState<string | null>(null);
  const [navReady, setNavReady] = useState(false);
  const cookieRail = useSyncExternalStore(
    subscribeNoop,
    readRailCookie,
    () => null,
  );
  const cookieStyle = useSyncExternalStore(
    subscribeNoop,
    readStyleCookie,
    () => null,
  );
  const current = router.pathname.slice(1);
  const target = pending && pending !== current ? pending : null;
  const route = target ?? current;
  const active = route as Section;
  const privatePage =
    sections.some((s) => s.id === current) || router.pathname === "/profile";
  const showShell = privatePage && (!!user || authLoading);
  const signedIn = privatePage && !!user;
  const effectiveCollapsed = workspaceLoaded
    ? collapsed
    : (cookieRail ?? collapsed);
  const effectiveStyle = appearanceLoaded
    ? appearance.style
    : (cookieStyle ?? appearance.style);
  useEffect(() => {
    if (workspaceLoaded) writeRailCookie(collapsed);
  }, [workspaceLoaded, collapsed]);
  useEffect(() => {
    if (!showShell) return;
    document.documentElement.dataset.rail = effectiveCollapsed
      ? "true"
      : "false";
    if (appearanceLoaded || cookieStyle !== null) {
      document.documentElement.dataset.style = effectiveStyle;
    }
  }, [showShell, effectiveCollapsed, appearanceLoaded, cookieStyle, effectiveStyle]);
  useEffect(() => {
    if (!showShell || (!workspaceLoaded && authLoading)) return;
    const frame = requestAnimationFrame(() => setNavReady(true));
    return () => cancelAnimationFrame(frame);
  }, [showShell, workspaceLoaded, authLoading]);
  useEffect(() => {
    if (!signedIn) return;
    function onKey(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        open((p) => (p === "search" ? null : "search"));
      }
    }
    const destination = (url: string) => url.split(/[?#]/)[0].slice(1);
    const start = (url: string) => {
      open(null);
      const id = destination(url);
      setPending(
        sections.some((s) => s.id === id) || id === "profile" ? id : null,
      );
    };
    const finish = (url: string) =>
      setPending((prev) => (prev === destination(url) ? null : prev));
    const cancel = (_: unknown, url: string) => finish(url);
    window.addEventListener("keydown", onKey);
    router.events.on("routeChangeStart", start);
    router.events.on("routeChangeComplete", finish);
    router.events.on("routeChangeError", cancel);
    return () => {
      window.removeEventListener("keydown", onKey);
      router.events.off("routeChangeStart", start);
      router.events.off("routeChangeComplete", finish);
      router.events.off("routeChangeError", cancel);
    };
  }, [signedIn, router.events]);
  if (!showShell) return children;
  const name =
    profile?.username ||
    user?.username ||
    user?.email?.split("@")[0] ||
    (authLoading ? "Loading…" : "My account");
  const initials = authLoading
    ? "…"
    : name
        .split(/[ ._-]+/)
        .slice(0, 2)
        .map((n: string) => n[0])
        .join("")
        .toUpperCase();
  const dock = ["app" as const, ...pins];
  const Collapse = effectiveCollapsed ? PanelLeftOpen : PanelLeftClose;
  const isHidden = !authLoading && hidden.includes(active);
  return (
    <MotionConfig reducedMotion="user">
      <Controls.Provider value={open}>
        <div
          className="hb-shell"
          data-nav-ready={navReady || undefined}
        >
          <a
            href="#main-content"
            className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-[999] focus:rounded-lg focus:bg-mint focus:px-4 focus:py-2 focus:text-xs focus:font-semibold focus:text-[var(--accent-fg)] focus:outline-none"
          >
            Skip to main content
          </a>
          <LayoutGroup id="homebase-nav">
            <aside className="hb-side">
              <div className="hb-brand-row">
                <Link
                  href="/app"
                  onNavigate={() => setPending("app")}
                  aria-label="Homebase home"
                >
                  <Brand />
                </Link>
                <button
                  className="hb-icon"
                  aria-expanded={!effectiveCollapsed}
                  aria-label={effectiveCollapsed ? "Expand sidebar" : "Collapse sidebar"}
                  title={effectiveCollapsed ? "Expand sidebar" : "Collapse sidebar"}
                  onClick={() => update({ collapsed: !effectiveCollapsed })}
                >
                  <AnimatePresence mode="wait" initial={false}>
                    <motion.span
                      key={effectiveCollapsed ? "open" : "close"}
                      initial={{ opacity: 0, filter: "blur(3px)", scale: 0.9 }}
                      animate={{ opacity: 1, filter: "blur(0px)", scale: 1 }}
                      exit={{ opacity: 0, filter: "blur(3px)", scale: 0.9 }}
                      transition={{ duration: 0.16, ease: "easeOut" }}
                      className="grid place-items-center"
                    >
                      <Collapse />
                    </motion.span>
                  </AnimatePresence>
                </button>
              </div>
              <button
                className="hb-search"
                aria-label="Quick search"
                onClick={() => open("search")}
              >
                <Search />
                <span>Quick search</span>
                <kbd>⌘ K</kbd>
                {effectiveCollapsed && <em>Quick search</em>}
              </button>
              <nav aria-label="Sections">
                {groups.map((title, i) => {
                  const items = enabled.filter((s) => s.group === i);
                  return items.length ? (
                    <div className="hb-group" key={title}>
                      <h2>{title}</h2>
                      {items.map(({ id, icon: Icon, label }) => (
                        <Link
                          key={id}
                          prefetch={false}
                          className="hb-navlink"
                          aria-label={label}
                          href={"/" + id}
                          onNavigate={() => setPending(id)}
                          onFocus={() => void router.prefetch("/" + id)}
                          aria-current={active === id ? "page" : undefined}
                        >
                          {active === id && <Indicator axis="sidebar" animate={navReady} />}
                          <Icon />
                          <span>{id === "todo" ? <TodoMark /> : label}</span>
                          {effectiveCollapsed && <em>{label}</em>}
                        </Link>
                      ))}
                    </div>
                  ) : null;
                })}
              </nav>
              <div className="hb-foot">
                <Link
                  prefetch={false}
                  href="/profile"
                  onNavigate={() => setPending("profile")}
                  className="hb-navlink"
                  aria-label="Settings"
                  aria-current={route === "profile" ? "page" : undefined}
                >
                  {route === "profile" && <Indicator axis="sidebar" animate={navReady} />}
                  <Settings />
                  <span>Settings</span>
                  {effectiveCollapsed && <em>Settings</em>}
                </Link>
                <Link
                  href="/profile"
                  onNavigate={() => setPending("profile")}
                  aria-label="Profile"
                  className="hb-account"
                >
                  <b>{initials}</b>
                  {effectiveCollapsed && <em>Profile</em>}
                  <span>
                    {name}
                    <small>{user?.email ?? ""}</small>
                  </span>
                  <ChevronRight />
                </Link>
              </div>
            </aside>
            <header className="hb-mobile-head">
              <Link href="/app" onNavigate={() => setPending("app")}>
                <Brand />
              </Link>
              <button
                aria-label="Quick search"
                className="hb-icon"
                onClick={() => open("search")}
              >
                <Search />
              </button>
              <Link
                href="/profile"
                onNavigate={() => setPending("profile")}
                className="hb-avatar"
                aria-label="Open settings"
              >
                {initials}
              </Link>
            </header>
            <nav className="hb-dock" aria-label="Pinned sections">
              {dock.map((id) => {
                const { icon: Icon, label } = section(id);
                return (
                  <Link
                    key={id}
                    prefetch={false}
                    href={"/" + id}
                    onNavigate={() => setPending(id)}
                    onFocus={() => void router.prefetch("/" + id)}
                    aria-label={label}
                    aria-current={active === id ? "page" : undefined}
                  >
                    {active === id && panel !== "hub" && (
                      <Indicator axis="dock" animate={navReady} />
                    )}
                    <Icon />
                    <span>
                      {id === "calendar" ? (
                        "Calendar"
                      ) : id === "todo" ? (
                        <TodoMark />
                      ) : (
                        label
                      )}
                    </span>
                  </Link>
                );
              })}
              <button aria-label="All sections" onClick={() => open("hub")}>
                {(!dock.includes(active) || panel === "hub") && (
                  <Indicator axis="dock" animate={navReady} />
                )}
                <LayoutGrid />
                <span>All</span>
              </button>
            </nav>
          </LayoutGroup>
          <div id="main-content" tabIndex={-1} className="hb-content outline-none">
            <SkeletonCrossfade
              loading={Boolean(target || authLoading)}
              animateExit={Boolean(target)}
              skeleton={
                route === "todo" ? (
                  <TodoSkeleton />
                ) : route === "finances" ? (
                  <FinancesSkeleton />
                ) : route === "profile" ? (
                  <ProfileSkeleton />
                ) : route === "app" ? (
                  <DashboardSkeleton />
                ) : route === "calendar" ? (
                  <CalendarSkeleton />
                ) : route === "health" ? (
                  <HealthSkeleton />
                ) : route === "career" ? (
                  <CareerSkeleton />
                ) : route === "ideas" ? (
                  <IdeasSkeleton />
                ) : route === "goals" ? (
                  <GoalsSkeleton />
                ) : route === "games" ? (
                  <GamesSkeleton />
                ) : route === "calibrate" ? (
                  <CalibrateSkeleton />
                ) : (
                  <SectionSkeleton label={section(active).label} />
                )
              }
            >
              {isHidden ? (
                <main className="hb-page">
                  <h1>{section(active).label} is hidden</h1>
                  <button
                    className="hb-primary mt-5"
                    onClick={() => toggle(active)}
                  >
                    Enable section <ArrowUpRight />
                  </button>
                </main>
              ) : (
                children
              )}
            </SkeletonCrossfade>
          </div>
          {panel === "search" && <Palette open={open} />}
          {panel === "hub" && <Hub open={open} />}
          {panel === "customize" && (
            <Modal title="Customize sections" close={() => open(null)}>
              <SectionControls />
            </Modal>
          )}
          {(panel === "task" || panel === "idea") && (
            <QuickAdd initial={panel} close={() => open(null)} />
          )}
        </div>
      </Controls.Provider>
    </MotionConfig>
  );
}

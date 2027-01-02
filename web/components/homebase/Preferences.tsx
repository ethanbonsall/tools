import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { TodoMark } from "@/components/homebase/TodoMark";
import { Monitor, Moon, Sun, PanelsTopLeft, Layers, Pin, PinOff } from "lucide-react";
import { useWorkspace, sections } from "@/lib/workspace";
import { useAppearance } from "@/context/themecontext";
import { APPEARANCE_PRESETS, type ThemeMode } from "@/lib/appearance";

export function StyleControls() {
  const { update, ai } = useWorkspace();
  const { appearance, setAppearance } = useAppearance();
  const modeOptions: { id: ThemeMode; label: string; icon: typeof Monitor }[] = [
    { id: "system", label: "System", icon: Monitor },
    { id: "dark", label: "Dark", icon: Moon },
    { id: "light", label: "Light", icon: Sun },
  ];
  return (
    <div className="hb-preferences">
      <h3>Color mode</h3>
      <div className="hb-choice">
        {modeOptions.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            aria-pressed={appearance.mode === id}
            onClick={() => {
              if (id === "system") {
                setAppearance({ mode: "system" });
              } else {
                const preset = APPEARANCE_PRESETS.find((p) => p.id === id)!;
                setAppearance({ ...preset.colors, mode: id });
              }
            }}
          >
            <Icon />
            {label}
          </button>
        ))}
      </div>
      <h3>Surface style</h3>
      <div className="hb-choice">
        {(["glass", "minimal"] as const).map((s) => {
          const Icon = s === "minimal" ? PanelsTopLeft : Layers;
          return (
            <button
              key={s}
              aria-pressed={appearance.style === s}
              onClick={() => setAppearance({ style: s })}
            >
              <Icon />
              {s === "minimal" ? "Minimalist" : "Soft glass"}
            </button>
          );
        })}
      </div>
      <button
        className="hb-setting"
        role="switch"
        aria-checked={ai}
        onClick={() => update({ ai: !ai })}
      >
        <span>On-device AI briefing</span>
        <span className="hb-switch" />
      </button>
      <p className="hb-hint">
        When a local language model is available, prioritize your daily
        highlights on this device. Otherwise show the verified highlights.
      </p>
    </div>
  );
}

export function SectionControls() {
  const { hidden, toggle, pins, pin } = useWorkspace();
  const reduced = useReducedMotion();
  return (
    <div className="hb-sections">
      <p className="hb-hint">
        Choose what appears in navigation and on Home. Pin up to three sections
        beside Home on your phone.
      </p>
      {sections.slice(1).map(({ id, label, icon: Icon }) => {
        const enabled = !hidden.includes(id);
        const pinned = pins.includes(id);
        return (
          <div className="hb-setting" key={id}>
            <Icon />
            <span>{id === "todo" ? <TodoMark /> : label}</span>
            <button
              className="hb-icon"
              disabled={!enabled}
              aria-pressed={pinned}
              title={
                pinned
                  ? "Unpin"
                  : pins.length === 3
                    ? "Replace the last pin"
                    : "Pin to dock"
              }
              aria-label={(pinned ? "Unpin " : "Pin ") + label}
              onClick={() => pin(id)}
            >
              <AnimatePresence mode="wait" initial={false}>
                <motion.span
                  key={pinned ? "pinned" : "unpinned"}
                  initial={reduced ? false : { opacity: 0, filter: "blur(3px)", scale: 0.88 }}
                  animate={{ opacity: 1, filter: "blur(0px)", scale: 1 }}
                  exit={reduced ? undefined : { opacity: 0, filter: "blur(3px)", scale: 0.88 }}
                  transition={{ duration: reduced ? 0 : 0.16, ease: "easeOut" }}
                  className="grid place-items-center"
                >
                  {pinned ? <Pin fill="currentColor" /> : <PinOff />}
                </motion.span>
              </AnimatePresence>
            </button>
            <button
              role="switch"
              aria-label={label}
              aria-checked={enabled}
              onClick={() => toggle(id)}
              className="hb-switch"
            />
          </div>
        );
      })}
      {pins.length === 3 && (
        <p className="hb-hint">
          Pinning another section replaces the last pin.
        </p>
      )}
    </div>
  );
}

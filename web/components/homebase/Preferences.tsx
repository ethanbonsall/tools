import { TodoMark } from "@/components/homebase/TodoMark";
import { Moon, Sun, PanelsTopLeft, Layers, Pin, PinOff } from "lucide-react";
import { useWorkspace, sections } from "@/lib/workspace";
import { useAppearance } from "@/context/themecontext";
import { APPEARANCE_PRESETS, isLightAppearance } from "@/lib/appearance";

export function StyleControls() {
  const { style, update, ai } = useWorkspace();
  const { appearance, setAppearance } = useAppearance();
  const light = isLightAppearance(appearance);
  return (
    <div className="hb-preferences">
      <h3>Color mode</h3>
      <div className="hb-choice">
        {APPEARANCE_PRESETS.map((p) => {
          const Icon = p.id === "dark" ? Moon : Sun;
          return (
            <button
              key={p.id}
              aria-pressed={light === (p.id === "light")}
              onClick={() => setAppearance(p.colors)}
            >
              <Icon />
              {p.label}
            </button>
          );
        })}
      </div>
      <h3>Surface style</h3>
      <div className="hb-choice">
        {(["minimal", "glass"] as const).map((s) => {
          const Icon = s === "minimal" ? PanelsTopLeft : Layers;
          return (
            <button
              key={s}
              aria-pressed={style === s}
              onClick={() => update({ style: s })}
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
              {pinned ? <Pin fill="currentColor" /> : <PinOff />}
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

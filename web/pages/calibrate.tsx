import { ConfirmModal } from "@/components/homebase/ConfirmModal";
import Head from "next/head";
import {
  useEffect,
  useEffectEvent,
  useSyncExternalStore,
  useMemo,
  useRef,
  useState,
  type PointerEvent,
  type SVGProps,
} from "react";
import {
  Check,
  ChevronDown,
  Circle,
  Clock,
  Copy,
  Crosshair,
  Eye,
  Flag,
  HelpCircle,
  History,
} from "lucide-react";
import { Modal } from "@/components/homebase/Modal";
import { Skeleton } from "@/components/tools/Skeleton";
import s from "@/styles/calibrate.module.css";

const KEY = "homebase.calibrate.v7";
const TRACK_LEN = 480;
const FINISH = 440;
const WALL = 190;
const BALL_R = 12;

const rounds = [
  {
    id: "clock",
    title: "Blind Clock",
    short: "Clock",
    icon: Clock,
    desc: "Press and hold the button until the set time passes and let go to lock in your time.",
  },
  {
    id: "color",
    title: "Hex Memory",
    short: "Color",
    icon: Eye,
    desc: "A color will flash full-screen for 2 seconds, then a gradient appears. Hold and drag through the colors to match it, and as soon as you let go that color is selected.",
  },
  {
    id: "area",
    title: "Area Match",
    short: "Area",
    icon: Circle,
    desc: "Resize the shape on the right so its area matches the circle on the left. Drag outward or inward, and as soon as you let go your guess is submitted.",
  },
  {
    id: "balance",
    title: "Center of Mass",
    short: "Balance",
    icon: Crosshair,
    desc: "Find where the shape would balance flat. Tap or drag to place your dot, and as soon as you let go your guess is submitted.",
  },
  {
    id: "speed",
    title: "Blind Speed",
    short: "Speed",
    icon: Flag,
    desc: "Press Start ball to roll the ball down the slope behind a cover toward the flag. Press Stop, or tap anywhere, as soon as the hidden ball reaches the flag.",
  },
] as const;

type RoundId = (typeof rounds)[number]["id"];
type Point = { x: number; y: number };
type Color = { x: number; y: number };
type Result = { id: RoundId; score: number; detail: string };
type Feedback = Result & {
  colors?: [string, string];
  point?: Point;
  size?: number;
  elapsed?: number;
  targetMs?: number;
};
type Run = {
  date: string;
  seed: string;
  colorSeen: boolean;
  results: Result[];
};
type Runs = Record<string, Run>;

type TrajectoryFrame = {
  t: number;
  x: number;
  y: number;
  theta: number;
};

type SlopeChallenge = {
  path: string;
  flatY: number;
  frames: TrajectoryFrame[];
  targetMs: number;
};

type Challenge = {
  clockTarget: number;
  color: Color;
  areaShape: Point[];
  radius: number;
  initialSize: number;
  points: Point[];
  center: Point;
  width: number;
  slope: SlopeChallenge;
};

type TrialProps = { submit: (result: Feedback) => void; paused: boolean };

const clamp = (value: number, min: number, max: number) =>
  Math.max(min, Math.min(max, value));
const score = (error: number, tolerance: number) =>
  Math.round(100 * Math.exp(-0.5 * (error / tolerance) ** 2));
const total = (run: Run) =>
  run.results.reduce((sum, result) => sum + result.score, 0);
const average = (run: Run) => Math.round(total(run) / 5);
const newRun = (date: string, seed = date): Run => ({
  date,
  seed,
  colorSeen: false,
  results: [],
});

function localDate() {
  const date = new Date();
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function dateLabel(date: string) {
  return new Date(date + "T12:00:00").toLocaleDateString(undefined, {
    month: "long",
    day: "numeric",
    year: "numeric",
  });
}

function random(seed: string) {
  let state = 2166136261;
  for (const character of "calibrate-v7:" + seed)
    state = Math.imul(state ^ character.charCodeAt(0), 16777619);
  return () => {
    let value = (state += 0x6d2b79f5);
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

function centroid(points: Point[]): Point {
  let area = 0,
    x = 0,
    y = 0;
  points.forEach((point, index) => {
    const next = points[(index + 1) % points.length];
    const cross = point.x * next.y - next.x * point.y;
    area += cross;
    x += (point.x + next.x) * cross;
    y += (point.y + next.y) * cross;
  });
  return { x: x / (3 * area), y: y / (3 * area) };
}

function polygonArea(points: Point[]) {
  let area = 0;
  for (let i = 0; i < points.length; i++) {
    const a = points[i];
    const b = points[(i + 1) % points.length];
    area += a.x * b.y - b.x * a.y;
  }
  return Math.abs(area) / 2;
}

function makeAreaShape(next: () => number): Point[] {
  for (let attempt = 0; attempt < 8; attempt++) {
    const count = 3 + Math.floor(next() * 8);
    const offset = next() * Math.PI * 2;
    const starMode = count >= 6 && next() < 0.35;
    const stretchX = 0.65 + next() * 0.7;
    const stretchY = 0.65 + next() * 0.7;
    const raw = Array.from({ length: count }, (_, index) => {
      const jitter = (next() - 0.5) * (0.45 / count) * Math.PI * 2;
      const angle = offset + (index / count) * Math.PI * 2 + jitter;
      const r = starMode
        ? index % 2 === 0
          ? 0.72 + next() * 0.35
          : 0.25 + next() * 0.22
        : 0.3 + next() * 0.75;
      return {
        x: Math.cos(angle) * r * stretchX,
        y: Math.sin(angle) * r * stretchY,
      };
    });
    const c = centroid(raw);
    const centered = raw.map((pt) => ({ x: pt.x - c.x, y: pt.y - c.y }));
    const unitScale = Math.sqrt(polygonArea(centered));
    const normalized = centered.map((pt) => ({
      x: pt.x / unitScale,
      y: pt.y / unitScale,
    }));
    const maxExtent = Math.max(
      ...normalized.map((pt) => Math.max(Math.abs(pt.x), Math.abs(pt.y))),
    );
    if (maxExtent <= 1.05 || attempt === 7) return normalized;
  }
  return [];
}

function makeSlope(next: () => number): SlopeChallenge {
  const drop = 85 + next() * 115;
  const p1 = 0.5 + next() * 1.9;
  const evalCurveY = (x: number) => {
    if (x >= WALL) return drop;
    const u = x / WALL;
    const h = (p1 - 2) * u ** 3 + (3 - 2 * p1) * u ** 2 + p1 * u;
    return drop * h;
  };

  const rampCount = 160;
  const flatCount = 100;
  const curve: { x: number; y: number; s: number; theta: number }[] = [];
  let sTotal = 0;

  for (let i = 0; i <= rampCount + flatCount; i++) {
    const x =
      i <= rampCount
        ? (WALL * i) / rampCount
        : WALL + ((TRACK_LEN - WALL) * (i - rampCount)) / flatCount;
    const y = evalCurveY(x);
    if (i > 0) {
      const prev = curve[i - 1];
      sTotal += Math.hypot(x - prev.x, y - prev.y);
    }
    curve.push({ x, y, s: sTotal, theta: 0 });
  }
  for (let i = 0; i < curve.length; i++) {
    if (curve[i].x >= WALL) {
      curve[i].theta = 0;
    } else {
      const a = curve[Math.max(0, i - 1)];
      const b = curve[Math.min(curve.length - 1, i + 1)];
      curve[i].theta = Math.atan2(b.y - a.y, b.x - a.x);
    }
  }

  const rampPoints = curve
    .slice(0, rampCount + 1)
    .filter((_, idx) => idx % 4 === 0 || idx === rampCount)
    .map(
      (pt, idx) =>
        `${idx === 0 ? "M" : "L"}${pt.x.toFixed(1)},${pt.y.toFixed(1)}`,
    )
    .join(" ");
  const path = `${rampPoints} L${TRACK_LEN},${drop.toFixed(1)}`;

  const sampleCurve = (sQuery: number) => {
    if (sQuery <= 0) return curve[0];
    if (sQuery >= sTotal) return curve[curve.length - 1];
    let lo = 0;
    let hi = curve.length - 1;
    while (lo + 1 < hi) {
      const mid = (lo + hi) >> 1;
      if (curve[mid].s <= sQuery) lo = mid;
      else hi = mid;
    }
    const a = curve[lo];
    const b = curve[hi];
    const span = b.s - a.s || 1;
    const ratio = (sQuery - a.s) / span;
    return {
      x: a.x + (b.x - a.x) * ratio,
      y: a.y + (b.y - a.y) * ratio,
      s: sQuery,
      theta: a.theta + (b.theta - a.theta) * ratio,
    };
  };

  const gravity = 240;
  const dt = 0.002;
  let t = 0;
  let sPos = 0;
  let v = 14;
  let nextRecord = 0;
  let targetMs = 0;
  const frames: TrajectoryFrame[] = [];

  while (sPos < sTotal && t < 12) {
    const pt = sampleCurve(sPos);
    if (t >= nextRecord) {
      frames.push({
        t: t * 1000,
        x: pt.x,
        y: pt.y,
        theta: pt.theta,
      });
      nextRecord += 0.015;
    }
    if (targetMs === 0 && pt.x >= FINISH) targetMs = t * 1000;
    v += gravity * Math.sin(pt.theta) * dt;
    sPos += v * dt;
    t += dt;
  }

  const endPt = curve[curve.length - 1];
  frames.push({
    t: t * 1000,
    x: endPt.x,
    y: endPt.y,
    theta: endPt.theta,
  });

  if (targetMs === 0) targetMs = t * 1000;
  return {
    path,
    flatY: drop,
    frames,
    targetMs,
  };
}

function ballAt(slope: SlopeChallenge, elapsedMs: number): TrajectoryFrame {
  const { frames } = slope;
  if (elapsedMs <= 0) return frames[0];
  const last = frames[frames.length - 1];
  if (elapsedMs >= last.t) return last;
  let lo = 0;
  let hi = frames.length - 1;
  while (lo + 1 < hi) {
    const mid = (lo + hi) >> 1;
    if (frames[mid].t <= elapsedMs) lo = mid;
    else hi = mid;
  }
  const a = frames[lo];
  const b = frames[hi];
  const span = b.t - a.t || 1;
  const ratio = (elapsedMs - a.t) / span;
  return {
    t: elapsedMs,
    x: a.x + (b.x - a.x) * ratio,
    y: a.y + (b.y - a.y) * ratio,
    theta: a.theta + (b.theta - a.theta) * ratio,
  };
}

function makeBalancePoints(next: () => number): Point[] {
  const count = 14 + Math.floor(next() * 9);
  const offset = next() * Math.PI * 2;
  const biasAngle = next() * Math.PI * 2;
  const biasAngle2 = biasAngle + Math.PI * (0.45 + next() * 0.45);
  const stretchX = 0.85 + next() * 0.3;
  const stretchY = 0.85 + next() * 0.3;
  const raw = Array.from({ length: count }, (_, index) => {
    const sectorJitter = (next() - 0.5) * 0.65;
    const angle = offset + ((index + sectorJitter) / count) * Math.PI * 2;
    const isSpike = index % 2 === 0 ? next() < 0.78 : next() < 0.28;
    const lobe =
      0.78 +
      0.34 * Math.max(0, Math.cos(angle - biasAngle)) +
      0.22 * Math.max(0, Math.cos(angle - biasAngle2));
    const radial = isSpike
      ? (0.62 + next() * 0.44) * lobe
      : 0.14 + next() * 0.24;
    return {
      x: Math.cos(angle) * 175 * stretchX * radial,
      y: Math.sin(angle) * 128 * stretchY * radial,
    };
  });
  const xs = raw.map((pt) => pt.x);
  const ys = raw.map((pt) => pt.y);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);
  const scale = Math.min(440 / (maxX - minX), 296 / (maxY - minY), 1.15);
  const cx = (minX + maxX) / 2;
  const cy = (minY + maxY) / 2;
  const ox = 260 + (next() - 0.5) * Math.max(0, 460 - (maxX - minX) * scale);
  const oy = 180 + (next() - 0.5) * Math.max(0, 310 - (maxY - minY) * scale);
  return raw.map((pt) => ({
    x: clamp(ox + (pt.x - cx) * scale, 22, 498),
    y: clamp(oy + (pt.y - cy) * scale, 20, 340),
  }));
}

function makeChallenge(seed: string): Challenge {
  const next = random(seed);
  const clockTarget = Math.round(250 + next() * 400) * 10;
  const color: Color = {
    x: next(),
    y: 0.16 + next() * 0.68,
  };
  const areaShape = makeAreaShape(next);
  const radius = 48 + next() * 16;
  const targetSize = Math.sqrt(Math.PI * radius ** 2);
  let initialSize = 42 + next() * 96;
  if (Math.abs(initialSize - targetSize) < 14) {
    initialSize = initialSize < targetSize ? targetSize - 26 : targetSize + 26;
  }
  const points = makeBalancePoints(next);
  const slope = makeSlope(next);
  return {
    clockTarget,
    color,
    areaShape,
    radius,
    initialSize,
    points,
    center: centroid(points),
    width:
      Math.max(...points.map((point) => point.x)) -
      Math.min(...points.map((point) => point.x)),
    slope,
  };
}

function colorRgb({ x, y }: Color): [number, number, number] {
  const hue = clamp(x, 0, 1) * 6;
  const i = Math.floor(hue) % 6;
  const f = hue - Math.floor(hue);
  const pure: [number, number, number] =
    i === 0
      ? [255, 255 * f, 0]
      : i === 1
        ? [255 * (1 - f), 255, 0]
        : i === 2
          ? [0, 255, 255 * f]
          : i === 3
            ? [0, 255 * (1 - f), 255]
            : i === 4
              ? [255 * f, 0, 255]
              : [255, 0, 255 * (1 - f)];
  const yy = clamp(y, 0, 1);
  if (yy <= 0.5) {
    const a = 1 - 2 * yy;
    return [
      Math.round(pure[0] + (255 - pure[0]) * a),
      Math.round(pure[1] + (255 - pure[1]) * a),
      Math.round(pure[2] + (255 - pure[2]) * a),
    ];
  }
  const a = 2 * yy - 1;
  return [
    Math.round(pure[0] * (1 - a)),
    Math.round(pure[1] * (1 - a)),
    Math.round(pure[2] * (1 - a)),
  ];
}

function rgbToHex([r, g, b]: [number, number, number]) {
  return (
    "#" +
    [r, g, b]
      .map((c) => c.toString(16).padStart(2, "0"))
      .join("")
      .toUpperCase()
  );
}

const colorCSS = (color: Color) => `rgb(${colorRgb(color).join(", ")})`;
const colorHex = (color: Color) => rgbToHex(colorRgb(color));

function timingError(actual: number, target: number) {
  const difference = Math.round(actual - target);
  return difference === 0
    ? "0 ms error"
    : `${Math.abs(difference)} ms ${difference < 0 ? "early" : "late"}`;
}

function loadRuns(): Runs {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(KEY) || "{}");
    if (!stored || typeof stored !== "object" || Array.isArray(stored))
      return {};
    const runs: Runs = {};
    for (const [date, value] of Object.entries(stored)) {
      if (!value || typeof value !== "object") continue;
      const run = value as Partial<Run>;
      if (
        !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
        run.date !== date ||
        run.seed !== date ||
        !Array.isArray(run.results) ||
        run.results.length > 5 ||
        !run.results.every(
          (result, index) =>
            result &&
            result.id === rounds[index].id &&
            Number.isInteger(result.score) &&
            result.score >= 0 &&
            result.score <= 100 &&
            typeof result.detail === "string",
        )
      )
        continue;
      runs[date] = {
        date,
        seed: date,
        colorSeen: Boolean(run.colorSeen),
        results: run.results,
      };
    }
    return runs;
  } catch {
    return {};
  }
}

function useInterruption(interrupt: () => void, paused: boolean) {
  const callback = useEffectEvent(interrupt);
  useEffect(() => {
    const blur = () => callback();
    const hidden = () => {
      if (document.hidden) callback();
    };
    window.addEventListener("blur", blur);
    document.addEventListener("visibilitychange", hidden);
    return () => {
      window.removeEventListener("blur", blur);
      document.removeEventListener("visibilitychange", hidden);
    };
  }, []);
  useEffect(() => {
    if (paused) callback();
  }, [paused]);
}

function BlindClock({
  targetMs,
  submit,
  paused,
}: TrialProps & { targetMs: number }) {
  const [holding, setHolding] = useState(false);
  const [interrupted, setInterrupted] = useState(false);
  const start = useRef<number | null>(null);
  const source = useRef<string | null>(null);
  const targetSec = (targetMs / 1000).toFixed(2);

  function interrupt() {
    if (start.current === null) return;
    start.current = null;
    source.current = null;
    setHolding(false);
    setInterrupted(true);
  }
  useInterruption(interrupt, paused);

  function begin(input: string) {
    if (paused || document.hidden || start.current !== null) return false;
    start.current = performance.now();
    source.current = input;
    setHolding(true);
    setInterrupted(false);
    return true;
  }

  function finish(input: string) {
    if (start.current === null || source.current !== input) return;
    const elapsed = performance.now() - start.current;
    start.current = null;
    source.current = null;
    setHolding(false);
    submit({
      id: "clock",
      score: score(
        Math.abs(elapsed - targetMs),
        Math.max(320, targetMs * 0.1),
      ),
      detail: `${(elapsed / 1000).toFixed(3)} s · ${timingError(elapsed, targetMs)}`,
      elapsed,
      targetMs,
    });
  }

  return (
    <div className={s.centered}>
      <p className={s.targetTime}>
        {targetSec} <small>s</small>
      </p>
      <div className={s.holdRingWrap} data-holding={holding}>
        <button
          className={"hb-primary " + s.hold}
          data-holding={holding}
          aria-label={`Hold for ${targetSec} seconds, then release.`}
          onContextMenu={(event) => event.preventDefault()}
          onPointerDown={(event) => {
            if (event.button !== 0) return;
            event.preventDefault();
            event.currentTarget.focus();
            if (begin("pointer:" + event.pointerId))
              event.currentTarget.setPointerCapture(event.pointerId);
          }}
          onPointerUp={(event) => finish("pointer:" + event.pointerId)}
          onPointerCancel={interrupt}
          onLostPointerCapture={interrupt}
          onBlur={interrupt}
          onKeyDown={(event) => {
            if (event.code !== "Space" && event.code !== "Enter") return;
            event.preventDefault();
            if (!event.repeat) begin("key:" + event.code);
          }}
          onKeyUp={(event) => {
            if (event.code !== "Space" && event.code !== "Enter") return;
            event.preventDefault();
            finish("key:" + event.code);
          }}
        >
          {holding ? "Holding…" : "Hold"}
        </button>
      </div>
      {interrupted && (
        <p className={s.note} role="status">
          Interrupted. Hold again.
        </p>
      )}
    </div>
  );
}

function HexMemory({
  target,
  seen,
  onSeen,
  submit,
  paused,
}: TrialProps & {
  target: Color;
  seen: boolean;
  onSeen: () => void;
}) {
  const [stage, setStage] = useState<"flash" | "pick">(
    seen ? "pick" : "flash",
  );
  const [guess, setGuess] = useState<Color>({ x: 0.5, y: 0.5 });
  const [picking, setPicking] = useState(false);
  const fieldRef = useRef<HTMLDivElement>(null);
  const flashRef = useRef<HTMLDivElement>(null);
  const pointer = useRef<number | null>(null);
  const markedSeen = useRef(seen);
  const markSeen = useEffectEvent(() => onSeen());

  useInterruption(() => {
    if (stage === "flash") setStage("pick");
  }, paused);

  useEffect(() => {
    if (stage === "pick") {
      fieldRef.current?.focus();
      return;
    }
    if (!markedSeen.current) {
      markedSeen.current = true;
      markSeen();
    }
    flashRef.current?.focus();
    const timer = window.setTimeout(() => setStage("pick"), 2000);
    return () => window.clearTimeout(timer);
  }, [stage]);

  function updateFromEvent(event: PointerEvent<HTMLDivElement>) {
    const rect = event.currentTarget.getBoundingClientRect();
    const next = {
      x: clamp((event.clientX - rect.left) / rect.width, 0, 1),
      y: clamp((event.clientY - rect.top) / rect.height, 0, 1),
    };
    setGuess(next);
    return next;
  }

  function commit(selectedColor: Color) {
    const targetHex = colorHex(target);
    const guessHex = colorHex(selectedColor);
    const original = colorRgb(target);
    const selected = colorRgb(selectedColor);
    const error =
      (Math.hypot(
        ...original.map((channel, index) => channel - selected[index]),
      ) /
        (255 * Math.sqrt(3))) *
      100;
    submit({
      id: "color",
      score: score(error, 14),
      detail: `${error.toFixed(1)}% color distance · ${targetHex} vs ${guessHex}`,
      colors: [targetHex, guessHex],
    });
  }

  const targetHex = colorHex(target);

  if (stage === "flash") {
    return (
      <div
        ref={flashRef}
        className={s.hexFlash}
        style={{ backgroundColor: targetHex }}
        role="img"
        aria-label="Memorize this color"
        tabIndex={-1}
      />
    );
  }

  const loupeAbove = guess.y > 0.22;

  return (
    <div
      ref={fieldRef}
      className={s.colorField}
      role="group"
      aria-label="Color picker. Click, drag, and release to submit."
      tabIndex={0}
      onPointerDown={(event) => {
        if (event.button !== 0) return;
        event.preventDefault();
        pointer.current = event.pointerId;
        event.currentTarget.setPointerCapture(event.pointerId);
        setPicking(true);
        updateFromEvent(event);
      }}
      onPointerMove={(event) => {
        if (pointer.current === event.pointerId) updateFromEvent(event);
      }}
      onPointerUp={(event) => {
        if (pointer.current !== event.pointerId) return;
        pointer.current = null;
        setPicking(false);
        commit(updateFromEvent(event));
      }}
      onPointerCancel={() => {
        pointer.current = null;
        setPicking(false);
      }}
      onLostPointerCapture={() => {
        pointer.current = null;
        setPicking(false);
      }}
      onKeyDown={(event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          commit(guess);
          return;
        }
        if (
          !["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(
            event.key,
          )
        )
          return;
        event.preventDefault();
        const step = event.shiftKey ? 0.01 : 0.035;
        setGuess((prev) => ({
          x: clamp(
            prev.x +
              (event.key === "ArrowRight"
                ? step
                : event.key === "ArrowLeft"
                  ? -step
                  : 0),
            0,
            1,
          ),
          y: clamp(
            prev.y +
              (event.key === "ArrowDown"
                ? step
                : event.key === "ArrowUp"
                  ? -step
                  : 0),
            0,
            1,
          ),
        }));
      }}
    >
      <span
        className={s.colorDot}
        style={{
          left: `${guess.x * 100}%`,
          top: `${guess.y * 100}%`,
          backgroundColor: colorCSS(guess),
        }}
      />
      {picking && (
        <span
          className={s.colorLoupe}
          style={{
            left: `${guess.x * 100}%`,
            top: `${guess.y * 100}%`,
            backgroundColor: colorCSS(guess),
            transform: loupeAbove
              ? "translate(-50%, -145%)"
              : "translate(-50%, 45%)",
          }}
        />
      )}
    </div>
  );
}

function Shape({
  challenge,
  size,
  outline = false,
  target = false,
}: {
  challenge: Challenge;
  size: number;
  outline?: boolean;
  target?: boolean;
}) {
  const className = outline
    ? s.outline
    : target
      ? s.shapeTarget
      : s.shape;
  const points = challenge.areaShape
    .map((pt) => `${(pt.x * size).toFixed(2)},${(pt.y * size).toFixed(2)}`)
    .join(" ");
  return <polygon className={className} points={points} />;
}

function AreaBoard({
  challenge,
  size,
  solution = false,
  dragging = false,
  ...props
}: {
  challenge: Challenge;
  size: number;
  solution?: boolean;
  dragging?: boolean;
} & SVGProps<SVGSVGElement>) {
  const targetSize = Math.sqrt(Math.PI * challenge.radius ** 2);
  return (
    <svg
      className={s.boardSvg + " " + s.areaBoard}
      data-dragging={dragging}
      viewBox="0 0 600 360"
      role="img"
      aria-label="Fixed circle on the left and resizable shape on the right"
      {...props}
    >
      <circle className={s.shape} cx={150} cy={180} r={challenge.radius} />
      <g transform="translate(440 180)">
        <Shape challenge={challenge} size={size} target />
        {solution && <Shape challenge={challenge} size={targetSize} outline />}
      </g>
    </svg>
  );
}

function AreaMatch({
  challenge,
  submit,
}: TrialProps & { challenge: Challenge }) {
  const [size, setSize] = useState(challenge.initialSize);
  const [dragging, setDragging] = useState(false);
  const drag = useRef<{
    pointerId: number;
    startSize: number;
    startX: number;
    startY: number;
    ux: number;
    uy: number;
    radial: boolean;
  } | null>(null);

  function svgCoords(event: PointerEvent<SVGSVGElement>) {
    const matrix = event.currentTarget.getScreenCTM();
    if (!matrix) return null;
    const pt = event.currentTarget.createSVGPoint();
    pt.x = event.clientX;
    pt.y = event.clientY;
    return pt.matrixTransform(matrix.inverse());
  }

  function commit(finalSize: number) {
    const target = Math.PI * challenge.radius ** 2;
    const area = finalSize ** 2;
    const error = (Math.abs(area - target) / target) * 100;
    submit({
      id: "area",
      score: score(error, 12),
      detail: `${error.toFixed(1)}% area difference.`,
      size: finalSize,
    });
  }

  return (
    <AreaBoard
      challenge={challenge}
      size={size}
      dragging={dragging}
      role="slider"
      tabIndex={0}
      aria-label="Drag outward or inward and release to submit."
      aria-valuemin={22}
      aria-valuemax={155}
      aria-valuenow={Math.round(size)}
      onPointerDown={(event) => {
        if (event.button !== 0) return;
        const pos = svgCoords(event);
        if (!pos) return;
        event.preventDefault();
        event.currentTarget.setPointerCapture(event.pointerId);
        const dx = pos.x - 440;
        const dy = pos.y - 180;
        const dist = Math.hypot(dx, dy);
        drag.current = {
          pointerId: event.pointerId,
          startSize: size,
          startX: pos.x,
          startY: pos.y,
          ux: dist > 10 ? dx / dist : 1,
          uy: dist > 10 ? dy / dist : 0,
          radial: dist > 10,
        };
        setDragging(true);
      }}
      onPointerMove={(event) => {
        if (!drag.current || drag.current.pointerId !== event.pointerId) return;
        const pos = svgCoords(event);
        if (!pos) return;
        const d = drag.current;
        const delta = d.radial
          ? (pos.x - d.startX) * d.ux + (pos.y - d.startY) * d.uy
          : Math.hypot(pos.x - 440, pos.y - 180) -
            Math.hypot(d.startX - 440, d.startY - 180);
        setSize(clamp(d.startSize + delta, 22, 155));
      }}
      onPointerUp={(event) => {
        if (!drag.current || drag.current.pointerId !== event.pointerId) return;
        const d = drag.current;
        drag.current = null;
        setDragging(false);
        const pos = svgCoords(event);
        if (!pos) {
          commit(size);
          return;
        }
        const delta = d.radial
          ? (pos.x - d.startX) * d.ux + (pos.y - d.startY) * d.uy
          : Math.hypot(pos.x - 440, pos.y - 180) -
            Math.hypot(d.startX - 440, d.startY - 180);
        const finalSize = clamp(d.startSize + delta, 22, 155);
        setSize(finalSize);
        commit(finalSize);
      }}
      onPointerCancel={() => {
        drag.current = null;
        setDragging(false);
      }}
      onLostPointerCapture={() => {
        drag.current = null;
        setDragging(false);
      }}
      onKeyDown={(event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          commit(size);
          return;
        }
        if (
          !["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(
            event.key,
          )
        )
          return;
        event.preventDefault();
        const step = event.shiftKey ? 0.5 : 3;
        const dir =
          event.key === "ArrowUp" || event.key === "ArrowRight" ? 1 : -1;
        setSize((prev) => clamp(prev + dir * step, 22, 155));
      }}
    />
  );
}

function BalanceBoard({
  challenge,
  point,
  solution = false,
  ...props
}: {
  challenge: Challenge;
  point: Point | null;
  solution?: boolean;
} & SVGProps<SVGSVGElement>) {
  return (
    <svg
      className={s.boardSvg}
      viewBox="0 0 520 360"
      role="img"
      aria-label="Generated polygon and balance point"
      {...props}
    >
      <polygon
        className={s.shape}
        points={challenge.points.map((pt) => `${pt.x},${pt.y}`).join(" ")}
      />
      {solution && (
        <g>
          <circle
            className={s.answerRing}
            cx={challenge.center.x}
            cy={challenge.center.y}
            r={9}
          />
          <circle
            className={s.answerDot}
            cx={challenge.center.x}
            cy={challenge.center.y}
            r={4}
          />
        </g>
      )}
      {point && <circle className={s.point} cx={point.x} cy={point.y} r={4} />}
    </svg>
  );
}

function CenterOfMass({
  challenge,
  submit,
}: TrialProps & { challenge: Challenge }) {
  const [point, setPoint] = useState<Point | null>(null);
  const pointer = useRef<number | null>(null);

  function pointFromEvent(event: PointerEvent<SVGSVGElement>): Point | null {
    const matrix = event.currentTarget.getScreenCTM();
    if (!matrix) return null;
    const position = event.currentTarget.createSVGPoint();
    position.x = event.clientX;
    position.y = event.clientY;
    const selected = position.matrixTransform(matrix.inverse());
    return {
      x: clamp(selected.x, 0, 520),
      y: clamp(selected.y, 0, 360),
    };
  }

  function commit(chosen: Point) {
    const error =
      (Math.hypot(
        chosen.x - challenge.center.x,
        chosen.y - challenge.center.y,
      ) /
        challenge.width) *
      100;
    submit({
      id: "balance",
      score: score(error, 7),
      detail: `${error.toFixed(1)}% of shape width off center.`,
      point: chosen,
    });
  }

  return (
    <BalanceBoard
      challenge={challenge}
      point={point}
      role="group"
      tabIndex={0}
      aria-label="Tap or drag to select the balance point and release to submit."
      onPointerDown={(event) => {
        if (event.button !== 0) return;
        event.preventDefault();
        pointer.current = event.pointerId;
        event.currentTarget.setPointerCapture(event.pointerId);
        const pos = pointFromEvent(event);
        if (pos) setPoint(pos);
      }}
      onPointerMove={(event) => {
        if (pointer.current !== event.pointerId) return;
        const pos = pointFromEvent(event);
        if (pos) setPoint(pos);
      }}
      onPointerUp={(event) => {
        if (pointer.current !== event.pointerId) return;
        pointer.current = null;
        const pos = pointFromEvent(event) ?? point;
        if (pos) {
          setPoint(pos);
          commit(pos);
        }
      }}
      onPointerCancel={() => {
        pointer.current = null;
      }}
      onLostPointerCapture={() => {
        pointer.current = null;
      }}
      onKeyDown={(event) => {
        if (event.key === "Enter" || event.key === " ") {
          if (point) {
            event.preventDefault();
            commit(point);
          }
          return;
        }
        if (
          !["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(
            event.key,
          )
        )
          return;
        event.preventDefault();
        const step = event.shiftKey ? 1 : 4;
        setPoint((value) => ({
          x: clamp(
            (value?.x ?? 260) +
              (event.key === "ArrowRight"
                ? step
                : event.key === "ArrowLeft"
                  ? -step
                  : 0),
            0,
            520,
          ),
          y: clamp(
            (value?.y ?? 180) +
              (event.key === "ArrowDown"
                ? step
                : event.key === "ArrowUp"
                  ? -step
                  : 0),
            0,
            360,
          ),
        }));
      }}
    />
  );
}

function SpeedBoard({
  slope,
  frame,
  covered,
  reveal = false,
}: {
  slope: SlopeChallenge;
  frame: TrajectoryFrame;
  covered: boolean;
  reveal?: boolean;
}) {
  const normalX = Math.sin(frame.theta);
  const normalY = -Math.cos(frame.theta);
  const bx = frame.x + normalX * BALL_R;
  const by = frame.y + normalY * BALL_R;

  const targetFrame = ballAt(slope, slope.targetMs);
  const tx = targetFrame.x + Math.sin(targetFrame.theta) * BALL_R;
  const ty = targetFrame.y - Math.cos(targetFrame.theta) * BALL_R;

  return (
    <svg
      className={s.boardSvg}
      viewBox="0 0 600 380"
      role="img"
      aria-label="A ball rolls down a slope toward a flag"
    >
      <defs>
        <clipPath id="calibrate-visible-ball">
          <rect x={-40} y={-60} width={WALL + 40} height={440} />
        </clipPath>
      </defs>
      <g transform="translate(60 64)">
        <path d={slope.path} className={s.speedTrack} />
        <g
          clipPath={
            covered && !reveal ? "url(#calibrate-visible-ball)" : undefined
          }
        >
          <g transform={`translate(${bx} ${by})`}>
            <circle r={BALL_R} className={s.speedBall} />
          </g>
        </g>
        <rect
          x={WALL}
          y={-36}
          width={305}
          height={280}
          rx={10}
          className={s.speedCover}
          data-covered={covered && !reveal}
        />
        {covered && !reveal ? (
          <line
            x1={FINISH}
            y1={slope.flatY - 46}
            x2={FINISH}
            y2={slope.flatY + 46}
            className={s.speedFinish}
          />
        ) : (
          <g aria-hidden="true">
            <line
              x1={FINISH}
              y1={slope.flatY}
              x2={FINISH}
              y2={slope.flatY - 40}
              className={s.flagPole}
            />
            <polygon
              points={`${FINISH},${slope.flatY - 40} ${FINISH + 22},${slope.flatY - 32} ${FINISH},${slope.flatY - 24}`}
              className={s.flagCloth}
            />
            <circle cx={FINISH} cy={slope.flatY} r={3} className={s.flagPole} />
          </g>
        )}
        {reveal && (
          <circle cx={tx} cy={ty} r={BALL_R} className={s.speedBallGhost} />
        )}
      </g>
    </svg>
  );
}

function BlindSpeed({
  challenge,
  submit,
  paused,
}: TrialProps & { challenge: Challenge }) {
  const [running, setRunning] = useState(false);
  const [elapsedMs, setElapsedMs] = useState(0);
  const [interrupted, setInterrupted] = useState(false);
  const start = useRef<number | null>(null);
  const frameRef = useRef<number | null>(null);
  const timeoutRef = useRef<number | null>(null);
  const { slope } = challenge;

  function stop() {
    if (frameRef.current !== null) cancelAnimationFrame(frameRef.current);
    if (timeoutRef.current !== null) window.clearTimeout(timeoutRef.current);
    frameRef.current = timeoutRef.current = null;
  }

  function interrupt() {
    if (start.current === null) return;
    stop();
    start.current = null;
    setRunning(false);
    setElapsedMs(0);
    setInterrupted(true);
  }

  useInterruption(interrupt, paused);
  useEffect(() => () => stop(), []);

  function finish(missed = false) {
    if (start.current === null) return;
    const elapsed = performance.now() - start.current;
    start.current = null;
    stop();
    submit({
      id: "speed",
      score: missed ? 0 : score(Math.abs(elapsed - slope.targetMs), 250),
      detail: missed
        ? "No tap recorded."
        : timingError(elapsed, slope.targetMs),
      elapsed: missed ? slope.targetMs + 2800 : elapsed,
      targetMs: slope.targetMs,
    });
  }

  function begin() {
    if (paused || document.hidden || start.current !== null) return;
    start.current = performance.now();
    setRunning(true);
    setInterrupted(false);
    setElapsedMs(0);
    const tick = (now: number) => {
      if (start.current === null) return;
      const ms = now - start.current;
      setElapsedMs(ms);
      const current = ballAt(slope, ms);
      if (current.x < WALL + BALL_R * 2) {
        frameRef.current = requestAnimationFrame(tick);
      }
    };
    frameRef.current = requestAnimationFrame(tick);
    timeoutRef.current = window.setTimeout(
      () => finish(true),
      slope.targetMs + 2800,
    );
  }

  const currentFrame = ballAt(slope, elapsedMs);

  return (
    <div
      className={s.speedWrap}
      onPointerDown={(event) => {
        if (!running || event.button !== 0) return;
        event.preventDefault();
        finish();
      }}
    >
      <SpeedBoard slope={slope} frame={currentFrame} covered={running} />
      <button
        className={"hb-primary " + s.speedAction}
        onPointerDown={(event) => {
          if (event.button !== 0) return;
          event.stopPropagation();
          if (running) {
            event.preventDefault();
            finish();
          }
        }}
        onKeyDown={(event) => {
          if (running && (event.code === "Space" || event.code === "Enter")) {
            event.preventDefault();
            if (!event.repeat) finish();
          }
        }}
        onClick={() => (running ? finish() : begin())}
      >
        {running ? "Stop" : "Start ball"}
      </button>
      {interrupted && (
        <p className={s.speedStatus} role="status">
          Interrupted. Start again.
        </p>
      )}
    </div>
  );
}

function SkillPentagon({ results }: { results: Result[] }) {
  const [active, setActive] = useState<number | null>(null);
  const cx = 240;
  const cy = 185;
  const radius = 104;
  const levels = [0.25, 0.5, 0.75, 1];

  const vertexPoint = (index: number, r: number) => {
    const angle = -Math.PI / 2 + (index * Math.PI * 2) / 5;
    return {
      x: cx + Math.cos(angle) * r,
      y: cy + Math.sin(angle) * r,
    };
  };

  const polygonPoints = (radii: number[]) =>
    radii
      .map((r, i) => {
        const pt = vertexPoint(i, r);
        return `${pt.x.toFixed(1)},${pt.y.toFixed(1)}`;
      })
      .join(" ");

  const scoreRadii = results.map((r) => radius * (r.score / 100));
  const selected = active !== null ? results[active] : null;

  return (
    <div className={s.radarWrap}>
      <svg
        className={s.radarSvg}
        viewBox="0 0 480 365"
        role="img"
        aria-label="Pentagon chart showing scores for all five skills"
      >
        {levels.map((level) => (
          <polygon
            key={level}
            className={s.radarGrid}
            points={polygonPoints(Array(5).fill(radius * level))}
          />
        ))}
        {rounds.map((round, i) => {
          const edge = vertexPoint(i, radius);
          return (
            <line
              key={round.id}
              className={s.radarAxis}
              x1={cx}
              y1={cy}
              x2={edge.x}
              y2={edge.y}
            />
          );
        })}
        <polygon className={s.radarArea} points={polygonPoints(scoreRadii)} />
        {results.map((result, i) => {
          const dot = vertexPoint(i, scoreRadii[i]);
          const labelPt = vertexPoint(i, radius + 22);
          const anchor =
            i === 0 ? "middle" : i === 1 || i === 2 ? "start" : "end";
          const yBase = i === 0 ? labelPt.y - 10 : labelPt.y + 2;
          return (
            <g
              key={result.id}
              className={s.radarVertex}
              tabIndex={0}
              role="button"
              aria-label={`${rounds[i].title}: ${result.score} out of 100. ${result.detail}`}
              onMouseEnter={() => setActive(i)}
              onMouseLeave={() => setActive(null)}
              onFocus={() => setActive(i)}
              onBlur={() => setActive(null)}
              onClick={() => setActive((prev) => (prev === i ? null : i))}
            >
              <circle
                className={s.radarDot}
                cx={dot.x}
                cy={dot.y}
                r={active === i ? 6 : 4.5}
              />
              <text
                className={s.radarLabel}
                x={labelPt.x}
                y={yBase}
                textAnchor={anchor}
              >
                {rounds[i].title}
              </text>
              <text
                className={s.radarScore}
                x={labelPt.x}
                y={yBase + 16}
                textAnchor={anchor}
              >
                {result.score} / 100
              </text>
            </g>
          );
        })}
      </svg>
      <p className={s.radarHint}>
        {selected && active !== null
          ? `${rounds[active].title} · ${selected.detail}`
          : ""}
      </p>
    </div>
  );
}

function ResultList({ run }: { run: Run }) {
  return (
    <ul className={s.results}>
      {run.results.map((result, index) => (
        <li key={result.id}>
          <span>
            <strong>{rounds[index].title}</strong>
            <small>{result.detail}</small>
          </span>
          <b>
            {result.score}
            <small>/100</small>
          </b>
        </li>
      ))}
    </ul>
  );
}

function gradeLetter(avg: number) {
  if (avg >= 90) return "A";
  if (avg >= 80) return "B";
  if (avg >= 70) return "C";
  if (avg >= 60) return "D";
  return "F";
}

function Summary({ run, back }: { run: Run; back?: () => void }) {
  const [copied, setCopied] = useState(false);
  const [manualCopy, setManualCopy] = useState(false);
  const text = useRef<HTMLTextAreaElement>(null);
  const avg = average(run);
  const grade = gradeLetter(avg);

  const siteUrl =
    typeof window !== "undefined"
      ? new URL("/calibrate", window.location.origin).toString()
      : "";

  const share = [
    `Calibrate · ${run.date}`,
    `Score: ${avg}/100 (${grade}) · ${total(run)}/500`,
    run.results
      .map((result, index) => `${rounds[index].short} ${result.score}`)
      .join(" · "),
    siteUrl,
  ]
    .filter(Boolean)
    .join("\n");

  useEffect(() => {
    if (manualCopy) {
      text.current?.focus();
      text.current?.select();
    }
  }, [manualCopy]);

  return (
    <div className={s.stageWrap}>
      <div className={s.stageHeader}>
        <h2>Daily summary</h2>
        <span className={s.badge}>{dateLabel(run.date)}</span>
      </div>
      <section className={"panel " + s.summaryBox}>
        <div className={s.summaryTop}>
          <p className={s.score}>
            {avg}
            <small>/100</small>
          </p>
          <div className={s.summaryRight}>
            <span className={s.gradeLetter}>{grade}</span>
            <p className={s.note}>{total(run)} / 500 points</p>
          </div>
        </div>
        <SkillPentagon results={run.results} />
        <footer className="hb-actions">
          {back && (
            <button className="hb-secondary" onClick={back}>
              Done
            </button>
          )}
          <button
            className="hb-primary"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(share);
                setCopied(true);
              } catch {
                setManualCopy(true);
              }
            }}
          >
            {copied ? <Check size={16} /> : <Copy size={16} />}
            {copied ? "Copied" : "Copy results"}
          </button>
        </footer>
        {manualCopy && (
          <label className={s.copyText}>
            Copy this text
            <textarea
              ref={text}
              readOnly
              rows={5}
              value={share}
              onFocus={(event) => event.target.select()}
            />
          </label>
        )}
      </section>
    </div>
  );
}

const subscribeHydration = () => () => {};
export default function CalibratePage() {
  const ready = useSyncExternalStore(subscribeHydration, () => true, () => false);
  return ready ? <CalibrateGame /> : <main className={"hb-page " + s.page}><Skeleton className="h-48" /></main>;
}

function CalibrateGame() {
  const [date, setDate] = useState(localDate);
  const [runs, setRuns] = useState<Runs>(loadRuns);
  const [playing, setPlaying] = useState(false);
  const [enteredRound, setEnteredRound] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [modal, setModal] = useState<"history" | "rules" | null>(null);
  const [confirmClearHistory, setConfirmClearHistory] = useState(false);
  const [storageError, setStorageError] = useState(false);
  const locked = useRef(false);

  const run = runs[date];
  const index = run?.results.length ?? 0;
  const seed = run?.seed ?? date;
  const challenge = useMemo(() => makeChallenge(seed), [seed]);
  const close = () => setModal(null);

  function saveRuns(next: Runs) {
    setRuns(next);
    try {
      localStorage.setItem(KEY, JSON.stringify(next));
      setStorageError(false);
    } catch {
      setStorageError(true);
    }
  }

  useEffect(() => {
    if (!feedback || modal !== null) return;
    const timer = window.setTimeout(() => {
      setFeedback(null);
      locked.current = false;
    }, 3000);
    return () => window.clearTimeout(timer);
  }, [feedback, modal]);

  useEffect(() => {
    const check = () => {
      const next = localDate();
      if (next === date) return;
      setDate(next);
      setPlaying(false);
      setEnteredRound(null);
      setFeedback(null);
      close();
      locked.current = false;
    };
    const midnight = new Date();
    midnight.setHours(24, 0, 0, 0);
    const timer = window.setTimeout(
      check,
      midnight.getTime() - Date.now() + 20,
    );
    const interval = window.setInterval(check, 30000);
    window.addEventListener("focus", check);
    return () => {
      window.clearTimeout(timer);
      window.clearInterval(interval);
      window.removeEventListener("focus", check);
    };
  }, [date]);

  function back() {
    setPlaying(false);
    setEnteredRound(null);
    setFeedback(null);
    locked.current = false;
  }

  function startDaily() {
    if (!runs[date]) saveRuns({ ...runs, [date]: newRun(date) });
    setEnteredRound(null);
    setFeedback(null);
    setPlaying(true);
    locked.current = false;
  }

  function updateRun(change: (current: Run) => Run) {
    if (run) saveRuns({ ...runs, [date]: change(run) });
  }

  function submit(result: Feedback) {
    if (!run || locked.current || index >= 5 || result.id !== rounds[index].id)
      return;
    locked.current = true;
    const saved: Result = {
      id: result.id,
      score: result.score,
      detail: result.detail,
    };
    updateRun((current) =>
      current.results.length !== index
        ? current
        : { ...current, results: [...current.results, saved] },
    );
    setFeedback(result);
  }

  function trial() {
    if (!run) return null;
    const props = { submit, paused: modal !== null };
    switch (index) {
      case 0:
        return <BlindClock {...props} targetMs={challenge.clockTarget} />;
      case 1:
        return (
          <HexMemory
            {...props}
            target={challenge.color}
            seen={run.colorSeen}
            onSeen={() =>
              updateRun((current) => ({ ...current, colorSeen: true }))
            }
          />
        );
      case 2:
        return <AreaMatch {...props} challenge={challenge} />;
      case 3:
        return <CenterOfMass {...props} challenge={challenge} />;
      default:
        return <BlindSpeed {...props} challenge={challenge} />;
    }
  }

  const daily = runs[date];
  const completed = daily?.results.length === 5;
  const history = Object.values(runs).sort((a, b) =>
    b.date.localeCompare(a.date),
  );
  const feedbackTitle = feedback
    ? rounds.find((round) => round.id === feedback.id)?.title
    : undefined;

  return (
    <main className={"hb-page " + s.page}>
      <Head>
        <title>Calibrate · Homebase</title>
      </Head>
      <header className="hb-title">
        <h1>Calibrate</h1>
        <div className={s.actions}>
          {playing && (
            <button className="hb-secondary" onClick={back}>
              Back
            </button>
          )}
          <button
            className="hb-secondary"
            onClick={() => setModal("rules")}
          >
            <HelpCircle size={16} />
            Rules
          </button>
          <button
            className="hb-secondary"
            onClick={() => setModal("history")}
          >
            <History size={16} />
            History
          </button>
        </div>
      </header>

      {!playing || !run ? (
        completed && daily ? (
          <Summary key={daily.seed} run={daily} />
        ) : (
          <div className={s.stageWrap}>
            <div className={s.stageHeader}>
              <h2>Daily Calibration</h2>
              <span className={s.badge}>
                {dateLabel(date)}
                {daily && daily.results.length > 0
                  ? ` · ${daily.results.length} / 5`
                  : " · 5 rounds"}
              </span>
            </div>
            <section className={"panel " + s.gameBox}>
              <div className={s.dailyHero}>
                {daily && daily.results.length > 0 && (
                  <div
                    className={s.meter}
                    role="progressbar"
                    aria-label="Daily progress"
                    aria-valuemin={0}
                    aria-valuemax={5}
                    aria-valuenow={daily.results.length}
                  >
                    <span style={{ width: `${daily.results.length * 20}%` }} />
                  </div>
                )}
                <button className="hb-primary" onClick={startDaily}>
                  {daily && daily.results.length > 0 ? "Resume" : "Play daily"}
                </button>
              </div>
            </section>
          </div>
        )
      ) : feedback ? (
        <div className={s.stageWrap}>
          <div className={s.stageHeader}>
            <h2>{feedbackTitle}</h2>
            <span className={s.badge}>{index} / 5</span>
          </div>
          <section className={"panel " + s.gameBox}>
            <div
              className={s.feedbackOverlay}
              data-on-color={Boolean(feedback.colors)}
            >
              <p className={s.feedbackScore}>
                {feedback.score}
                <small>/100</small>
              </p>
              <p className={s.feedbackDetail}>{feedback.detail}</p>
            </div>
            <div className={s.feedbackBody}>
              {feedback.elapsed !== undefined &&
                feedback.targetMs !== undefined &&
                feedback.id === "clock" && (
                  <div className={s.clockTimelineWrap}>
                    <div className={s.clockTimeline}>
                      <div
                        className={s.clockFill}
                        style={{
                          width: `${clamp((feedback.elapsed / (feedback.targetMs * 1.4)) * 100, 0, 100)}%`,
                        }}
                      />
                      <div
                        className={s.clockTarget}
                        style={{
                          left: `${(1 / 1.4) * 100}%`,
                        }}
                      />
                    </div>
                  </div>
                )}
              {feedback.colors && (
                <div className={s.colorComparison}>
                  {feedback.colors.map((color, i) => (
                    <div key={i}>
                      <div
                        className={s.colorPreview}
                        style={{ backgroundColor: color }}
                      />
                      <span>
                        {i === 0 ? "Original" : "Yours"} · {color}
                      </span>
                    </div>
                  ))}
                </div>
              )}
              {feedback.size !== undefined && (
                <AreaBoard
                  challenge={challenge}
                  size={feedback.size}
                  solution
                />
              )}
              {feedback.point && (
                <BalanceBoard
                  challenge={challenge}
                  point={feedback.point}
                  solution
                />
              )}
              {feedback.id === "speed" && feedback.elapsed !== undefined && (
                <SpeedBoard
                  slope={challenge.slope}
                  frame={ballAt(challenge.slope, feedback.elapsed)}
                  covered={false}
                  reveal
                />
              )}
            </div>
            {modal === null && (
              <div
                key={`${run.seed}:${index}`}
                className={s.autoAdvance}
                aria-hidden="true"
              >
                <span />
              </div>
            )}
          </section>
        </div>
      ) : index === 5 ? (
        <Summary key={run.seed} run={run} back={back} />
      ) : (
        <div className={s.stageWrap}>
          <div className={s.stageHeader}>
            <h2>{rounds[index].title}</h2>
            <span className={s.badge}>{index + 1} / 5</span>
          </div>
          <section className={"panel " + s.gameBox}>
            {enteredRound !== `${run.seed}:${index}` &&
            !(rounds[index].id === "color" && run.colorSeen) ? (
              <div className={s.centered}>
                <p className={s.taskDesc}>{rounds[index].desc}</p>
                <button
                  className="hb-primary"
                  onClick={() => setEnteredRound(`${run.seed}:${index}`)}
                >
                  Play {rounds[index].title}
                </button>
              </div>
            ) : (
              <div key={`${run.seed}:${index}`} style={{ height: "100%" }}>
                {trial()}
              </div>
            )}
          </section>
        </div>
      )}

      {storageError && (
        <p className={s.note} role="status">
          Browser storage is unavailable. Results will not survive a reload.
        </p>
      )}

      {modal === "rules" && (
        <Modal title="Calibrate" close={close}>
          <div className={s.modalBody}>
            <p>
              Five rounds. Each scores 0–100. Your daily score is their average
              across all five skills.
            </p>
            <p>One scored daily run per browser.</p>
            <p>
              The color flash is shown once. Leaving it or reloading does not
              grant another preview.
            </p>
            <p>
              Switching away interrupts timing rounds without scoring them.
            </p>
          </div>
        </Modal>
      )}

      {modal === "history" && (
        <Modal title="History" close={close} drawer>
          <div className={s.modalBody}>
            {!history.length && <p>No saved runs.</p>}
            {history.map((entry) => (
              <details key={entry.date} className={"panel " + s.historyItem}>
                <summary>
                  <strong>{dateLabel(entry.date)}</strong>
                  <span>
                    {entry.results.length === 5
                      ? `${average(entry)} / 100`
                      : `${entry.results.length} / 5 rounds`}
                  </span>
                  <ChevronDown size={16} />
                </summary>
                <ResultList run={entry} />
              </details>
            ))}
            {!!history.length && (
              <button
                className={s.danger}
                onClick={() => setConfirmClearHistory(true)}
              >
                Delete history
              </button>
            )}
          </div>
        </Modal>
      )}
      {confirmClearHistory && (
        <ConfirmModal
          title="Delete Calibrate history?"
          message="This removes all Calibrate results and daily progress stored in this browser."
          confirmLabel="Delete history"
          danger
          onCancel={() => setConfirmClearHistory(false)}
          onConfirm={() => {
            saveRuns({});
            back();
            setConfirmClearHistory(false);
            close();
          }}
        />
      )}
    </main>
  );
}

import { useEffect, useId, useRef } from "react";
import { useReducedMotion } from "framer-motion";
import s from "@/styles/goals.module.css";

const silhouette =
  "M33 69 Q38 54 53 46 L51 27 Q51 23 55 24 Q70 27 79 38 C127 24 177 49 177 91 Q177 113 162 127 L158 144 Q157 148 153 148 H137 Q133 148 132 144 L130 138 Q104 145 79 138 L76 144 Q75 148 71 148 H55 Q51 148 50 144 L46 125 Q33 116 29 104 H20 Q14 104 14 98 V77 Q14 69 21 69 Z";

export function SavingsBank({
  total,
  fraction,
  immediate,
}: {
  total: number;
  fraction: number;
  immediate: boolean;
}) {
  const clip = useId();
  const coins = useRef<SVGGElement>(null);
  const previous = useRef({ total, immediate });
  const stream = useRef({ time: -Infinity, direction: 0, index: 0 });
  const reduced = useReducedMotion();

  // Let each coin finish while the next one starts, even on fast drags.
  useEffect(() => {
    const delta = total - previous.current.total;
    const released = previous.current.immediate && !immediate;
    previous.current = { total, immediate };
    if (released || !delta || reduced || !coins.current) return;
    const now = performance.now();
    const pool = coins.current.children;
    const last = stream.current;
    const direction = Math.sign(delta);
    if (immediate && direction === last.direction && now - last.time < 115)
      return;
    if (direction !== last.direction) {
      for (const coin of Array.from(pool))
        coin.getAnimations().forEach((a) => a.cancel());
    }
    last.time = now;
    last.direction = direction;
    const entering = delta > 0;
    for (let index = 0; index < (immediate ? 1 : 2); index++) {
      const coin = pool[last.index++ % pool.length];
      coin.getAnimations().forEach((a) => a.cancel());
      const side = last.index % 2 ? 1 : -1;
      const frames = entering
        ? [
            { transform: "translateY(-9px) scaleX(.65)", opacity: 0 },
            {
              transform: "translateY(12px) scaleX(1)",
              opacity: 1,
              offset: 0.48,
            },
            {
              transform: "translateY(28px) scaleX(.48)",
              opacity: 1,
              offset: 0.76,
            },
            { transform: "translateY(59px) scaleX(.92)", opacity: 1 },
          ]
        : [
            { transform: "translateY(59px) scaleX(.9)", opacity: 1 },
            {
              transform: "translateY(26px) scaleX(.52)",
              opacity: 1,
              offset: 0.32,
            },
            {
              transform: `translate(${side * 12}px, 10px) scaleX(1)`,
              opacity: 1,
              offset: 0.68,
            },
            {
              transform: `translate(${side * 28}px, 18px) scaleX(.55)`,
              opacity: 0,
            },
          ];
      coin.animate(frames, {
        duration: entering ? 440 : 510,
        delay: index * 155,
      });
    }
  }, [total, reduced, immediate]);
  return (
    <svg viewBox="0 0 212 165" className={s.bank} aria-hidden="true">
      <defs>
        <clipPath id={clip}>
          <path d={silhouette} />
        </clipPath>
        <clipPath id={clip + "-slot"}>
          <rect width="212" height="47" />
        </clipPath>
      </defs>
      <g
        stroke="currentColor"
        strokeWidth="3.5"
        strokeLinecap="round"
        strokeLinejoin="round"
        fill="none"
      >
        <path d="M175 79 C195 85 194 61 184 67 C174 75 193 87 201 67" />
        <path d={silhouette} fill="currentColor" fillOpacity=".08" />
        <g clipPath={"url(#" + clip + ")"} stroke="none">
          <rect
            x="0"
            width="190"
            height="150"
            fill="currentColor"
            fillOpacity=".68"
            y={150 - 128 * fraction}
            className={immediate ? undefined : s.fill}
          />
        </g>
        <g clipPath={"url(#" + clip + "-slot)"}>
          <g ref={coins} transform="translate(108 0)" strokeWidth="1.4">
            {[0, 1, 2, 3, 4, 5].map((index) => (
              <g key={index} opacity="0">
                <circle r="9" fill="#f5bd4a" stroke="#b87918" />
                <circle r="6.5" stroke="#ffdf8b" />
                <path d="M0 -3.5 V3.5" stroke="#ae6a12" strokeWidth="2" />
              </g>
            ))}
          </g>
        </g>
        <path d="M93 48 Q108 45 123 49 M24 81 V91" />
        <circle cx="55" cy="75" r="3.8" fill="currentColor" stroke="none" />
        <path d="M57 87 Q62 90 67 87" strokeOpacity=".5" />
      </g>
    </svg>
  );
}

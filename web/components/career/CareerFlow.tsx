import { useEffect, useRef, useState } from "react";
import {
  careerPaths,
  isReturnOffer,
  type CareerApplication,
  type CareerStatus,
} from "@/lib/career";
import s from "@/styles/career.module.css";

const ink = "hsl(var(--ink))";
const colors: Partial<Record<CareerStatus, string>> = {
  "No response": "var(--quiet)",
  Rejected: "var(--rose)",
  "Position closed": "var(--gold)",
  Interview: "#698be5",
  Assessment: "#9982d4",
  Offer: "var(--green)",
  Accepted: "var(--green)",
};
const color = (status: CareerStatus) => colors[status] ?? ink;

type Point = { x: number; y: number };
function band(a: Point, b: Point, width: number) {
  const mid = (a.x + b.x) / 2;
  return [
    `M ${a.x} ${a.y} C ${mid} ${a.y} ${mid} ${b.y} ${b.x} ${b.y}`,
    `v ${width} C ${mid} ${b.y + width} ${mid} ${a.y + width} ${a.x} ${a.y + width} Z`,
  ].join(" ");
}

export function CareerFlow({
  applications,
}: {
  applications: CareerApplication[];
}) {
  const container = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(390);
  useEffect(() => {
    const observer = new ResizeObserver(([entry]) =>
      setWidth(
        Math.max(370, Math.min(1100, Math.round(entry.contentRect.width))),
      ),
    );
    if (container.current) observer.observe(container.current);
    return () => observer.disconnect();
  }, []);
  const compact = width < 620;
  const endX = width - (compact ? 125 : 228);
  const paths = careerPaths(applications);
  const returns = applications.filter(isReturnOffer);
  const total = paths.reduce((n, p) => n + p.count, 0);
  if (!total) return <div ref={container}>No submitted applications yet.</div>;

  const submitted = total - returns.length;
  const { routes, ends, nodes, height, unit, returnY } = layoutPaths(
    paths,
    total,
    endX,
  );
  const describe = (p: (typeof routes)[number]) =>
    [p.source, ...p.steps, p.outcome].join(" → ") + " · " + p.count;
  return (
    <div ref={container} className={s.flowScroll}>
      <svg
        className={s.sankeySvg}
        viewBox={`0 0 ${width} ${height}`}
        role="img"
        aria-label={`Submitted ${submitted}. ${routes.map(describe).join(". ")}`}
      >
        {submitted > 0 && (
          <g>
            <text x={10} y={23} fontSize={14} fontWeight={600} fill={ink}>
              Submitted · {submitted}
            </text>
            <rect
              x={10}
              y={42}
              width={14}
              height={submitted * unit}
              rx={4}
              fill={ink}
            />
          </g>
        )}
        {returns.length > 0 && (
          <g>
            <title>
              {returns.map((a) => a.company + " · " + a.role).join(", ")}
            </title>
            <rect
              x={10}
              y={returnY - 3}
              width={14}
              height={returns.length * unit + 6}
              rx={3}
              fill="var(--green)"
            />
            <text
              x={10}
              y={returnY - 12}
              fontSize={compact ? 13 : 14}
              fontWeight={600}
              fill={ink}
            >
              Return offer · {returns.length}
            </text>
          </g>
        )}
        {routes.map((route) => (
          <g key={describe(route)}>
            <title>{describe(route)}</title>
            {route.points.slice(1).map((point, i) => (
              <path
                key={i}
                d={band(route.points[i], point, route.width)}
                fill={color(route.steps[i] ?? route.outcome)}
                fillOpacity={
                  route.source === "Return offer" || route.steps.length
                    ? 0.72
                    : 0.26
                }
                stroke={color(route.outcome)}
                strokeWidth={route.width < 1 ? 0.6 : 0}
              />
            ))}
          </g>
        ))}
        {[...nodes].map(([stage, node]) => (
          <g key={stage}>
            <rect
              x={node.x - 5}
              y={node.y - 3}
              width={10}
              height={node.count * unit + 6}
              rx={2}
              fill={color(stage)}
            />
            <text
              x={node.x}
              y={node.y + node.count * unit + 20}
              fontSize={compact ? 11 : 14}
              fontWeight={550}
              fill={ink}
              textAnchor="middle"
            >
              {stage === "Interview" ? "First interview" : stage} · {node.count}
            </text>
          </g>
        ))}
        {[...ends].map(([status, end]) => (
          <g key={status}>
            <rect
              x={endX}
              y={end.y}
              width={12}
              height={Math.max(2, end.count * unit)}
              fill={color(status)}
              rx={3}
            />
            <text
              x={endX + 20}
              y={end.y + (end.count * unit) / 2 + (compact ? -2 : 5)}
              fontSize={compact ? 13 : 14}
              fontWeight={550}
              fill={ink}
            >
              {status}
              <tspan x={compact ? endX + 20 : undefined} dy={compact ? 16 : 0}>
                {compact ? "" : " · "}
                {end.count}
                {end.submitted > 0 &&
                  end.submitted === end.count &&
                  ` (${Math.round((end.count / submitted) * 100)}%)`}
              </tspan>
            </text>
          </g>
        ))}
      </svg>
    </div>
  );
}

function layoutPaths(
  paths: ReturnType<typeof careerPaths>,
  total: number,
  endX: number,
) {
  // Every path reserves its own slice of each shared milestone.
  const unit = 220 / total;
  const ends = new Map<
    CareerStatus,
    { count: number; submitted: number; y: number; used: number }
  >();
  for (const path of paths) {
    const end = ends.get(path.outcome) ?? {
      count: 0,
      submitted: 0,
      y: 0,
      used: 0,
    };
    end.count += path.count;
    if (path.source === "Submitted") end.submitted += path.count;
    ends.set(path.outcome, end);
  }
  let endY = 42;
  for (const end of ends.values()) {
    if (!end.submitted) continue;
    end.y = endY;
    endY += end.count * unit + 36;
  }
  const nodes = new Map<
    CareerStatus,
    Point & { count: number; used: number }
  >();
  const stages = (["Assessment", "Interview", "Offer"] as const).filter(
    (stage) => paths.some((path) => path.steps.includes(stage)),
  );
  let height = endY;
  for (const [index, stage] of stages.entries()) {
    const count = paths.reduce(
      (n, p) => n + (p.steps.includes(stage) ? p.count : 0),
      0,
    );
    const x =
      24 +
      (endX - 24) *
        (stages.length === 1
          ? 0.5
          : 0.23 + (0.54 * index) / (stages.length - 1));
    const y = endY + (stages.length === 3 && index === 1 ? 32 : 0);
    nodes.set(stage, { count, x, y, used: 0 });
    height = Math.max(height, y + count * unit + 36);
  }
  const returnY = height + 20;
  let offerY = returnY;
  for (const end of ends.values()) {
    if (end.submitted) continue;
    end.y = offerY;
    offerY += end.count * unit + 36;
  }
  if (paths.some((p) => p.source === "Return offer"))
    height = Math.max(offerY, returnY + 36);
  let sourceY = 42;
  let returnOffset = 0;
  const routes = paths.map(({ source, steps, outcome, count }) => {
    const width = count * unit;
    const end = ends.get(outcome)!;
    const points = [
      { x: 24, y: source === "Submitted" ? sourceY : returnY + returnOffset },
      ...steps.map((stage) => {
        const node = nodes.get(stage)!;
        const point = { x: node.x, y: node.y + node.used };
        node.used += width;
        return point;
      }),
      { x: endX, y: end.y + end.used },
    ];
    if (source === "Submitted") sourceY += width;
    else returnOffset += width;
    end.used += width;
    return { source, steps, outcome, count, points, width };
  });
  return {
    routes,
    ends,
    nodes,
    height: Math.max(height, returnOffset ? returnY + returnOffset + 20 : 0),
    unit,
    returnY,
  };
}

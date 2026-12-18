import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  computeActivityTrend,
  computeFunnel,
  type CareerApplication,
} from "@/lib/career";
import s from "@/styles/career.module.css";

export function AnalyticsPanel({
  applications,
}: {
  applications: CareerApplication[];
}) {
  const funnel = computeFunnel(applications);
  const trend = computeActivityTrend(applications, 8);

  const current = (stage: CareerApplication["status"]) => applications.filter(a => a.status === stage).length;
  const branches = [
    { label: "Applied", count: current("Applied"), color: "var(--quiet)" },
    { label: "No response", count: current("No response"), color: "hsl(var(--ink) / 0.35)" },
    { label: "Assessment", count: current("Assessment"), color: "var(--gold)" },
    { label: "Interview", count: current("Interview"), color: "var(--accent-color)" },
    { label: "Offer", count: current("Offer"), color: "var(--green)" },
    { label: "Rejected", count: funnel.rejected, color: "var(--rose)" },
    { label: "Position closed", count: funnel.closed, color: "var(--quiet)" },
    { label: "Withdrawn", count: funnel.withdrawn, color: "hsl(var(--ink) / 0.5)" },
  ].filter(branch => branch.count > 0);

  const totalOut = Math.max(
    1,
    branches.reduce((sum, b) => sum + b.count, 0),
  );
  const totalHeight = 220;
  const startY = 30;

  let curLeftY = startY;
  let curRightY = 18;
  const rightGap = 10;

  return (
    <>
      <div className={s.kpiGrid}>
        <div className={"panel " + s.kpi}>
          <span>Applications Submitted</span>
          <strong>{funnel.totalSubmitted}</strong>
        </div>
        <div className={"panel " + s.kpi}>
          <span>Response Rate</span>
          <strong>{funnel.responseRate}%</strong>
        </div>
        <div className={"panel " + s.kpi}>
          <span>Interview Rate</span>
          <strong>{funnel.interviewRate}%</strong>
        </div>
        <div className={"panel " + s.kpi}>
          <span>Offers</span>
          <strong>{funnel.offer}</strong>
        </div>
      </div>

      <div className={s.chartsGrid}>
        <section className={"panel " + s.chartCard}>
          <h3>Application Funnel</h3>
          <p className={s.chartSub}>
            Current status of {funnel.totalSubmitted} submitted applications. {funnel.interview} reached interview.
          </p>
          <svg
            className={s.sankeySvg}
            viewBox="0 0 570 290"
            role="img"
            aria-label="Sankey funnel chart of application outcomes"
          >
            <rect
              x={16}
              y={startY}
              width={22}
              height={totalHeight}
              rx={5}
              fill="hsl(var(--ink) / 0.85)"
            />
            <text
              x={27}
              y={startY - 10}
              textAnchor="start"
              fontSize={12}
              fontWeight={600}
              fill="hsl(var(--ink))"
            >
              Submitted ({funnel.totalSubmitted})
            </text>

            {branches.map((branch) => {
              const frac = funnel.totalSubmitted ? branch.count / totalOut : 0;
              const bandH = 16 + frac * (totalHeight - (16 + rightGap) * branches.length);
              const leftH = frac * totalHeight;
              const y0Top = curLeftY;
              const y0Bot = curLeftY + leftH;
              curLeftY = y0Bot;

              const y1Top = curRightY;
              const y1Bot = curRightY + bandH;
              curRightY = y1Bot + rightGap;

              const x0 = 38;
              const x1 = 355;
              const cx = (x0 + x1) / 2;
              const d = [
                `M${x0},${y0Top}`,
                `C${cx},${y0Top} ${cx},${y1Top} ${x1},${y1Top}`,
                `L${x1},${y1Bot}`,
                `C${cx},${y1Bot} ${cx},${y0Bot} ${x0},${y0Bot}`,
                "Z",
              ].join(" ");
              const pct = funnel.totalSubmitted
                ? Math.round((branch.count / funnel.totalSubmitted) * 100)
                : 0;

              return (
                <g key={branch.label}>
                  {branch.count > 0 && (
                    <path d={d} fill={branch.color} fillOpacity={0.28} />
                  )}
                  <rect
                    x={x1}
                    y={y1Top}
                    width={16}
                    height={bandH}
                    rx={4}
                    fill={branch.color}
                  />
                  <text
                    x={x1 + 26}
                    y={(y1Top + y1Bot) / 2 + 4}
                    fontSize={12.5}
                    fontWeight={550}
                    fill="hsl(var(--ink))"
                  >
                    {branch.label} · {branch.count} ({pct}%)
                  </text>
                </g>
              );
            })}
          </svg>
        </section>

        <section className={"panel " + s.chartCard}>
          <h3>Weekly Activity</h3>
          <p className={s.chartSub}>
            Applications submitted vs. responses received over the past 8 weeks.
          </p>
          <div style={{ width: "100%", height: 260 }}>
            <ResponsiveContainer>
              <BarChart data={trend}>
                <CartesianGrid
                  stroke="hsl(var(--ink) / 0.08)"
                  vertical={false}
                />
                <XAxis
                  dataKey="label"
                  tick={{ fill: "hsl(var(--muted))", fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  allowDecimals={false}
                  tick={{ fill: "hsl(var(--muted))", fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  contentStyle={{
                    background: "hsl(var(--surface))",
                    border: "1px solid var(--border)",
                    borderRadius: 10,
                    fontSize: 12,
                  }}
                />
                <Bar
                  dataKey="submitted"
                  name="Submitted"
                  fill="hsl(var(--ink))"
                  radius={[4, 4, 0, 0]}
                />
                <Bar
                  dataKey="responses"
                  name="Responses"
                  fill="var(--green)"
                  radius={[4, 4, 0, 0]}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>
      </div>
    </>
  );
}

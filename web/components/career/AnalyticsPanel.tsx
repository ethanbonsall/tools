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
import { CareerFlow } from "./CareerFlow";
import s from "@/styles/career.module.css";

export function AnalyticsPanel({
  applications,
}: {
  applications: CareerApplication[];
}) {
  const funnel = computeFunnel(applications);
  const trend = computeActivityTrend(applications, 8);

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
        <section className={`panel ${s.chartCard} ${s.flowCard}`}>
          <h3>Application Funnel</h3>
          <p className={s.chartSub}>
            Flows follow each application’s recorded stage history.
          </p>
          <CareerFlow applications={applications} />
        </section>

        <section className={`panel ${s.chartCard} ${s.flowCard}`}>
          <h3>Weekly Activity</h3>
          <p className={s.chartSub}>
            Applications submitted vs. responses received over the past 8 weeks.
          </p>
          <div className={s.weeklyChart} style={{ width: "100%", height: 260 }}>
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
                  cursor={{ fill: "hsl(var(--ink) / 0.065)" }}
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

"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  ArrowDownToLine,
  CalendarDays,
  CheckCheck,
  Clock3,
  Inbox,
  RefreshCw,
  ShieldCheck,
  TriangleAlert,
  TrendingUp,
} from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { useData } from "@/lib/store";
import {
  can,
  METRIC_HELP,
  metrics,
  actionQueue,
  queueMatches,
  series,
  workload,
} from "@/lib/selectors";
import {
  DAY,
  dateLabel,
  daysOld,
  localDay,
  number,
  periodRange,
  startOfDay,
} from "@/lib/dates";
import { STATUSES } from "@/lib/types";
import { moduleLink } from "@/lib/navigation";
import { exportCSV } from "@/lib/export";
import { Avatar, Badge, Btn, Header, Metric, Panel, Select } from "./shared";
const COLORS = [
  "#2563eb",
  "#7c92ff",
  "#0891b2",
  "#f59e0b",
  "#8b5cf6",
  "#16a36a",
  "#94a3b8",
  "#e77b54",
];
export function Chart({
  children,
  height = 230,
}: {
  children: React.ReactElement;
  height?: number;
}) {
  return (
    <div className="chart-container" style={{ height }}>
      <ResponsiveContainer width="100%" height="100%">
        {children}
      </ResponsiveContainer>
    </div>
  );
}
export function Dashboard() {
  const { state: s, now, refresh } = useData();
  const router = useRouter();
  const [period, setPeriod] = useState("Monthly");
  const [range, setRange] = useState(periodRange("Monthly"));
  const [dept, setDept] = useState("");
  const [agent, setAgent] = useState("");
  const f = { ...range, departmentId: dept, agentId: agent };
  const m = metrics(s, f, now);
  const duration =
    Math.round(
      (new Date(range.to).getTime() - new Date(range.from).getTime()) / DAY,
    ) + 1;
  const previous = {
    ...f,
    from: localDay(new Date(startOfDay(range.from)).getTime() - duration * DAY),
    to: localDay(new Date(startOfDay(range.from)).getTime() - DAY),
  };
  const prior = metrics(s, previous, now);
  const chart = series(s, f, now);
  const status = STATUSES.map((name, i) => ({
    name,
    value: m.cases.filter((c) => c.status === name).length,
    fill: COLORS[i],
  })).filter((d) => d.value);
  const aging = [
    "0–3 days",
    "4–7 days",
    "8–14 days",
    "15–30 days",
    "More than 30",
  ].map((name, i) => ({
    name,
    Cases: m.active.filter((c) => {
      const age = daysOld(c.receivedAt, new Date(m.cutoff).getTime());
      return age >= [0, 4, 8, 15, 31][i] && age <= [3, 7, 14, 30, Infinity][i];
    }).length,
  }));
  const category = s.categories.map((name) => ({
    name: name.replace(" Concern", "").replace(" Management", ""),
    Cases: m.cases.filter((c) => c.category === name).length,
  }));
  const team = s.departments
    .filter((d) => !dept || d.id === dept)
    .map((d) => {
      const dm = metrics(s, { ...f, departmentId: d.id }, now);
      return {
        name: d.name.replace(" Services", "").replace(" Resolution", ""),
        Resolved: dm.resolved,
        Pending: dm.pending,
      };
    });
  const agents = s.employees
    .filter(
      (u) =>
        u.role === "CCR Agent" &&
        (!dept || u.departmentId === dept) &&
        (!agent || u.id === agent),
    )
    .map((u) => {
      const w = workload(s, u, now);
      const um = metrics(s, { ...f, agentId: u.id }, now);
      return {
        ...w,
        average: um.averageDays || 0,
        periodResolved: um.resolved,
      };
    })
    .sort((a, b) => b.periodResolved - a.periodResolved);
  const currentScope = { departmentId: dept, agentId: agent };
  const queue = actionQueue(s, currentScope, now);
  const count = (bucket: string) =>
    queue.filter((row) =>
      queueMatches(row, bucket, now, s.settings.approachingHours),
    ).length;
  const delta = (a: number, b: number) => (b ? ((a - b) / b) * 100 : null);
  const canDrill = can(s, "cases") || can(s, "reports");
  const drill = (bucket: string) =>
    router.push(
      moduleLink(can(s, "cases") ? "cases" : "reports", f, { bucket }),
    );
  const kpis = [
    {
      label: "Incoming Cases",
      value: number(m.incoming),
      icon: Inbox,
      tone: "blue",
      current: m.incoming,
      old: prior.incoming,
      bucket: "incoming",
    },
    {
      label: "Resolved Cases",
      value: number(m.resolved),
      icon: CheckCheck,
      tone: "green",
      current: m.resolved,
      old: prior.resolved,
      bucket: "resolved",
    },
    {
      label: "Pending Cases",
      value: number(m.pending),
      icon: Clock3,
      tone: "amber",
      current: m.pending,
      old: prior.pending,
      bucket: "active",
    },
    {
      label: "Overdue Cases",
      value: number(m.overdue),
      icon: TriangleAlert,
      tone: "red",
      current: m.overdue,
      old: prior.overdue,
      bucket: "overdue",
    },
    {
      label: "Resolution Rate",
      value:
        m.resolutionRate === null ? "N/A" : number(m.resolutionRate, 1) + "%",
      icon: TrendingUp,
      tone: "blue",
      current: m.resolutionRate || 0,
      old: prior.resolutionRate || 0,
      bucket: "cohort",
    },
    {
      label: "Average Resolution Time",
      value: m.averageDays === null ? "N/A" : number(m.averageDays, 1) + "d",
      icon: CalendarDays,
      tone: "purple",
      current: m.averageDays || 0,
      old: prior.averageDays || 0,
      bucket: "resolved",
    },
    {
      label: "SLA Compliance",
      value: m.slaRate === null ? "N/A" : number(m.slaRate, 1) + "%",
      icon: ShieldCheck,
      tone: "green",
      current: m.slaRate || 0,
      old: prior.slaRate || 0,
      bucket: "sla",
    },
  ];
  return (
    <>
      <Header
        title="Dashboard"
        description="Case performance for the selected reporting period, with a separate current operational summary."
        actions={
          <>
            <Btn onClick={refresh}>
              <RefreshCw size={14} />
              Refresh
            </Btn>
            {can(s, "dashboard", "Export") && (
              <Btn
                variant="primary"
                onClick={() =>
                  exportCSV(
                    "casetrack-dashboard",
                    kpis.map((k) => ({
                      Metric: k.label,
                      Value: String(k.value),
                    })),
                  )
                }
              >
                <ArrowDownToLine size={14} />
                Export
              </Btn>
            )}
          </>
        }
      />
      <div className="dashboard-filters">
        <div className="period-switch">
          {["Today", "Weekly", "Monthly", "Yearly", "Custom"].map((p) => (
            <button
              key={p}
              className={period === p ? "active" : ""}
              onClick={() => {
                setPeriod(p);
                if (p !== "Custom") setRange(periodRange(p, now));
              }}
            >
              {p}
            </button>
          ))}
        </div>
        <div className="row filter-controls">
          {period === "Custom" && (
            <>
              <input
                aria-label="Start date"
                className="input date-input"
                type="date"
                value={range.from}
                max={range.to}
                onChange={(e) => {
                  if (e.target.value && e.target.value <= range.to)
                    setRange({ ...range, from: e.target.value });
                }}
              />
              <input
                aria-label="End date"
                className="input date-input"
                type="date"
                value={range.to}
                min={range.from}
                max={localDay(now)}
                onChange={(e) => {
                  if (
                    e.target.value &&
                    e.target.value >= range.from &&
                    e.target.value <= localDay(now)
                  )
                    setRange({ ...range, to: e.target.value });
                }}
              />
            </>
          )}
          <Select
            label="Department filter"
            value={dept}
            onChange={(v) => {
              setDept(v);
              setAgent("");
            }}
            options={s.departments.map((d) => ({ value: d.id, label: d.name }))}
            placeholder="All departments"
          />
          <Select
            label="Agent filter"
            value={agent}
            onChange={setAgent}
            options={s.employees
              .filter(
                (u) =>
                  u.role === "CCR Agent" && (!dept || u.departmentId === dept),
              )
              .map((u) => ({ value: u.id, label: u.name }))}
            placeholder="All agents"
          />
        </div>
      </div>
      <div className="metric-grid dashboard-metrics">
        {kpis.map((k) => (
          <Metric
            key={k.label}
            label={k.label}
            value={k.value}
            icon={k.icon}
            tone={k.tone}
            help={METRIC_HELP[k.label]}
            inverseTrend={[
              "Pending Cases",
              "Overdue Cases",
              "Average Resolution Time",
            ].includes(k.label)}
            delta={delta(k.current, k.old)}
            detail={
              k.label === "Pending Cases" || k.label === "Overdue Cases"
                ? "At reporting cutoff"
                : "vs. previous period"
            }
            onClick={canDrill ? () => drill(k.bucket) : undefined}
          />
        ))}
      </div>
      <div className="dashboard-main">
        <Panel
          title="Case volume: incoming and resolved"
          subtitle={
            dateLabel(startOfDay(range.from)) +
            " – " +
            dateLabel(startOfDay(range.to))
          }
          actions={<Badge tone="blue">Case performance</Badge>}
        >
          <Chart>
            <BarChart data={chart} barGap={3}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} />
              <XAxis
                dataKey="label"
                tickLine={false}
                axisLine={false}
                minTickGap={24}
              />
              <YAxis
                allowDecimals={false}
                axisLine={false}
                tickLine={false}
                width={30}
              />
              <Tooltip />
              <Legend iconType="circle" iconSize={8} />
              <Bar
                isAnimationActive={false}
                dataKey="Incoming"
                fill="#2563eb"
                radius={[3, 3, 0, 0]}
              />
              <Bar
                isAnimationActive={false}
                dataKey="Resolved"
                fill="#39b88c"
                radius={[3, 3, 0, 0]}
              />
            </BarChart>
          </Chart>
        </Panel>
        <Panel
          title="Case status distribution"
          subtitle="State at the reporting cutoff"
        >
          <Chart>
            <PieChart>
              <Pie
                isAnimationActive={false}
                data={status}
                dataKey="value"
                nameKey="name"
                innerRadius={59}
                outerRadius={84}
                paddingAngle={3}
                stroke="none"
              >
                {status.map((d) => (
                  <Cell key={d.name} fill={d.fill} />
                ))}
              </Pie>
              <Tooltip />
              <Legend
                iconSize={7}
                iconType="circle"
                wrapperStyle={{ fontSize: 10 }}
              />
            </PieChart>
          </Chart>
        </Panel>
      </div>
      <div className="dashboard-secondary">
        <Panel
          title="Action Center"
          subtitle="Current work · department and employee scope"
          actions={
            <Btn
              variant="ghost"
              disabled={!can(s, "actions")}
              onClick={() => router.push(moduleLink("actions", currentScope))}
            >
              View all
              <ArrowRight size={14} />
            </Btn>
          }
        >
          <div className="action-summary">
            {[
              {
                label: "Overdue cases",
                value: count("Overdue Cases"),
                tone: "red",
                href: moduleLink("actions", currentScope, {
                  tab: "Overdue Cases",
                }),
                allowed: can(s, "actions"),
              },
              {
                label: "Due today",
                value: count("Cases Due Today"),
                tone: "amber",
                href: moduleLink("actions", currentScope, {
                  tab: "Cases Due Today",
                }),
                allowed: can(s, "actions"),
              },
              {
                label: "Pending follow-ups",
                value: count("Follow-ups"),
                tone: "blue",
                href: moduleLink("actions", currentScope, {
                  tab: "Follow-ups",
                }),
                allowed: can(s, "actions"),
              },
              {
                label: "Pending endorsements",
                value: count("Endorsements"),
                tone: "purple",
                href: moduleLink("endorsements", currentScope, {
                  bucket: "pending",
                }),
                allowed: can(s, "endorsements"),
              },
              {
                label: "Unassigned cases",
                value: count("Unassigned"),
                tone: "gray",
                href: moduleLink("cases", currentScope, {
                  bucket: "unassigned",
                }),
                allowed: can(s, "cases"),
              },
              {
                label: "Approaching deadlines",
                value: count("Approaching"),
                tone: "amber",
                href: moduleLink("actions", currentScope, {
                  tab: "Approaching",
                }),
                allowed: can(s, "actions"),
              },
            ].map((item) => (
              <button
                key={item.label}
                disabled={!item.allowed}
                onClick={() => router.push(item.href)}
              >
                <span className={"summary-dot " + item.tone} />
                <span>{item.label}</span>
                <strong>{item.value}</strong>
                <ArrowRight size={13} />
              </button>
            ))}
          </div>
        </Panel>
        <Panel title="Case aging" subtitle="Unresolved cases · calendar days">
          <Chart height={228}>
            <BarChart
              data={aging}
              layout="vertical"
              margin={{ left: 6, right: 12 }}
            >
              <XAxis type="number" hide />
              <YAxis
                dataKey="name"
                type="category"
                axisLine={false}
                tickLine={false}
                width={95}
              />
              <Tooltip />
              <Bar
                isAnimationActive={false}
                dataKey="Cases"
                fill="#7195ef"
                radius={[0, 3, 3, 0]}
                barSize={14}
              />
            </BarChart>
          </Chart>
        </Panel>
      </div>
      <div className="two-col">
        <Panel
          title="Individual productivity"
          subtitle="Resolutions in period; current assigned workload"
        >
          <div className="leaderboard">
            {agents.slice(0, 6).map((w, i) => (
              <button
                key={w.employee.id}
                disabled={!can(s, "team")}
                onClick={() =>
                  router.push(
                    moduleLink("team", f, { employee: w.employee.id }),
                  )
                }
              >
                <span className="rank">{i + 1}</span>
                <Avatar name={w.employee.name} />
                <div className="leader-name">
                  <strong>{w.employee.name}</strong>
                  <span>
                    {w.active} active · {w.pending} pending ·{" "}
                    {number(w.average, 1)}d avg.
                  </span>
                </div>
                <div className="leader-value">
                  <strong>{w.periodResolved}</strong>
                  <span>resolved</span>
                </div>
              </button>
            ))}
          </div>
        </Panel>
        <Panel
          title="Team productivity"
          subtitle="Resolved during period and pending at cutoff"
        >
          <Chart>
            <BarChart data={team}>
              <CartesianGrid vertical={false} strokeDasharray="3 3" />
              <XAxis
                dataKey="name"
                tickLine={false}
                axisLine={false}
                tick={{ fontSize: 10 }}
              />
              <YAxis width={30} tickLine={false} axisLine={false} />
              <Tooltip />
              <Legend iconSize={8} />
              <Bar
                isAnimationActive={false}
                dataKey="Resolved"
                stackId="a"
                fill="#39b88c"
              />
              <Bar
                isAnimationActive={false}
                dataKey="Pending"
                stackId="a"
                fill="#f5b455"
                radius={[3, 3, 0, 0]}
              />
            </BarChart>
          </Chart>
        </Panel>
        <Panel
          title="Case categories"
          subtitle="Received by the reporting cutoff"
        >
          <Chart height={245}>
            <BarChart data={category} layout="vertical">
              <XAxis type="number" hide />
              <YAxis
                dataKey="name"
                type="category"
                width={125}
                tickLine={false}
                axisLine={false}
                tick={{ fontSize: 10 }}
              />
              <Tooltip />
              <Bar
                isAnimationActive={false}
                dataKey="Cases"
                fill="#4f7df0"
                radius={[0, 3, 3, 0]}
                barSize={12}
              />
            </BarChart>
          </Chart>
        </Panel>
      </div>
    </>
  );
}

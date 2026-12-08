"use client";
import { useMemo, useState, useRef } from "react";
import { useSearchParams } from "next/navigation";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  ArrowRight,
  Calculator,
  CheckCheck,
  Download,
  Save,
  TrendingUp,
  UserCheck,
  UsersRound,
  TriangleAlert,
} from "lucide-react";
import { useData } from "@/lib/store";
import { uid } from "@/lib/engine";
import {
  CAPACITY_DEFAULTS,
  staffingInputs,
  availableStaff,
  can,
  capacity,
  departmentName,
  employeeName,
  forecast,
  isActive,
  METRIC_HELP,
  metrics,
  visibleCases,
  workload,
} from "@/lib/selectors";
import { DAY, dateLabel, localDay, number } from "@/lib/dates";
import { exportCSV } from "@/lib/export";
import type { CapacityInputs, CaseRecord } from "@/lib/types";
import {
  Avatar,
  Badge,
  Btn,
  DataTable,
  Empty,
  Field,
  Header,
  Hint,
  Metric,
  Modal,
  Panel,
  Progress,
  Select,
  Tabs,
  useConfirmation,
  type Col,
} from "./shared";
import { EmployeeAvailability } from "./employee-availability";
import { readFilters } from "@/lib/navigation";
import { Chart } from "./dashboard";
import { caseAssignmentConfirmation } from "./confirmation-actions";
import {
  useDraftNavigation,
  useUnsavedDraft,
} from "./workflow-builder/workflow-navigation";
export function TeamPage() {
  const { state: s, now, commit, openCase } = useData();
  const { requestConfirmation } = useConfirmation();
  const { leave } = useDraftNavigation();
  const params = useSearchParams();
  const [selected, setSelected] = useState(params.get("employee") || "");
  const [tab, setTab] = useState(params.get("tab") || "Assigned Cases");
  const scope = readFilters(params);
  const [dept, setDept] = useState(params.get("department") || "");
  const [reassign, setReassign] = useState(false);
  const [caseId, setCaseId] = useState("");
  const [destination, setDestination] = useState("");
  const agents = s.employees.filter(
    (u) =>
      u.active && u.role === "CCR Agent" && (!dept || u.departmentId === dept),
  );
  const rows = agents.map((u) => ({ id: u.id, ...workload(s, u, now) }));
  const exportRowsRef = useRef<(() => (typeof rows)[number][]) | null>(null);
  const active = visibleCases(s).filter(
    (c) => isActive(c.status) && (!dept || c.departmentId === dept),
  );
  const selectedEmployee = s.employees.find((u) => u.id === selected);
  const detail = selectedEmployee ? workload(s, selectedEmployee, now) : null;
  const selectedMetrics = selectedEmployee
    ? metrics(
        s,
        {
          from:
            scope.from ||
            s.cases.reduce(
              (first, c) =>
                c.receivedAt.slice(0, 10) < first
                  ? c.receivedAt.slice(0, 10)
                  : first,
              localDay(now),
            ),
          to: scope.to || localDay(now),
          agentId: selectedEmployee.id,
        },
        now,
      )
    : null;
  const selectedCases = visibleCases(s).filter((c) => c.agentId === selected);
  const employeeTrend = useMemo(
    () =>
      selected
        ? Array.from({ length: 8 }, (_, i) => {
            const end = localDay(now - (7 - i) * 7 * DAY);
            const start = localDay(now - (8 - i) * 7 * DAY + DAY);
            const m = metrics(
              s,
              { from: start, to: end, agentId: selected },
              Math.min(now, new Date(end + "T23:59:59+08:00").getTime()),
            );
            return { label: end, Active: m.pending, Resolved: m.resolved };
          })
        : [],
    [s, selected, now],
  );
  const target = s.employees.find((u) => u.id === destination);
  const chosen = s.cases.find((c) => c.id === caseId);
  const from = chosen ? s.employees.find((u) => u.id === chosen.agentId) : null;
  const tone = (value: number) =>
    value > s.settings.thresholds[2]
      ? "red"
      : value > s.settings.thresholds[1]
        ? "amber"
        : value >= s.settings.thresholds[0]
          ? "blue"
          : "green";
  const columns: Col<(typeof rows)[number]>[] = [
    {
      key: "name",
      label: "Employee",
      value: (r) => r.employee.name,
      render: (r) => (
        <span className="row">
          <Avatar name={r.employee.name} />
          <strong>{r.employee.name}</strong>
        </span>
      ),
    },
    {
      key: "team",
      label: "Team",
      value: (r) => departmentName(s, r.employee.departmentId),
      hidden: true,
    },
    {
      key: "availability",
      label: "Availability",
      value: (r) => r.employee.availability,
      render: (r) => <Badge>{r.employee.availability}</Badge>,
    },
    { key: "active", label: "Active" },
    { key: "pending", label: "Pending" },
    { key: "resolved", label: "Resolved" },
    {
      key: "overdue",
      label: "Overdue",
      render: (r) => (
        <span className={r.overdue ? "text-red" : ""}>{r.overdue}</span>
      ),
    },
    {
      key: "capacity",
      label: "Daily capacity",
      value: (r) => r.employee.capacity,
    },
    {
      key: "load",
      label: "Workload",
      render: (r) => (
        <div className="workload-cell">
          <span className={"text-" + tone(r.load)}>{number(r.load)}%</span>
          <Progress value={r.load} tone={tone(r.load)} />
        </div>
      ),
    },
    {
      key: "average",
      label: "Avg. resolution",
      render: (r) => number(r.average, 1) + "d",
      hidden: true,
    },
    {
      key: "sla",
      label: "SLA",
      render: (r) => (r.sla === null ? "N/A" : number(r.sla, 1) + "%"),
      hidden: true,
    },
  ];
  const caseColumns: Col<CaseRecord>[] = [
    {
      key: "id",
      label: "Case ID",
      render: (c) => (
        <button
          className="case-id"
          disabled={!can(s, "cases")}
          onClick={() => openCase(c.id)}
        >
          {c.id}
        </button>
      ),
    },
    { key: "subject", label: "Subject" },
    {
      key: "status",
      label: "Status",
      render: (c) => <Badge>{c.status}</Badge>,
    },
    {
      key: "priority",
      label: "Priority",
      render: (c) => <Badge>{c.priority}</Badge>,
    },
  ];
  return (
    <>
      <Header
        title="Team Management"
        description="Understand availability, case ownership, and where your team needs support."
        actions={
          <>
            {can(s, "team", "Export") && (
              <Btn
                onClick={() =>
                  exportCSV(
                    "casetrack-team",
                    (exportRowsRef.current?.() || rows).map((r) => ({
                      Employee: r.employee.name,
                      Team: departmentName(s, r.employee.departmentId),
                      Availability: r.employee.availability,
                      Active: r.active,
                      Resolved: r.resolved,
                      Pending: r.pending,
                      Overdue: r.overdue,
                      Capacity: r.employee.capacity,
                      "Workload %": Number(r.load.toFixed(1)),
                    })),
                  )
                }
              >
                <Download size={14} />
                Export
              </Btn>
            )}
            {can(s, "cases", "Assign") && (
              <Btn variant="primary" onClick={() => setReassign(true)}>
                <UsersRound size={15} />
                Reassign case
              </Btn>
            )}
          </>
        }
      />
      <div className="metric-grid six">
        <Metric label="Active Agents" value={agents.length} icon={UsersRound} />
        <Metric
          label="Available Employees"
          value={agents.filter((u) => u.availability === "Available").length}
          icon={UserCheck}
          tone="green"
        />
        <Metric
          label="Total Active Cases"
          value={active.length}
          icon={Calculator}
        />
        <Metric
          label="Average Cases per Agent"
          value={number(
            rows.reduce((total, row) => total + row.active, 0) /
              Math.max(1, agents.length),
            1,
          )}
        />
        <Metric
          label="Overloaded Agents"
          value={rows.filter((r) => r.load > 100).length}
          icon={TriangleAlert}
          tone="red"
        />
        <Metric
          label="Team Resolution Rate"
          value={
            number(
              (visibleCases(s).filter(
                (c) =>
                  !isActive(c.status) && (!dept || c.departmentId === dept),
              ).length /
                Math.max(
                  1,
                  visibleCases(s).filter(
                    (c) => !dept || c.departmentId === dept,
                  ).length,
                )) *
                100,
              1,
            ) + "%"
          }
          icon={CheckCheck}
          help="All-time resolved and closed cases divided by all received cases."
        />
      </div>
      <Panel
        title="Employee workload"
        subtitle="Select an employee for case ownership and performance details"
        actions={
          <Select
            label="Team department"
            value={dept}
            onChange={setDept}
            options={s.departments.map((d) => ({ value: d.id, label: d.name }))}
            placeholder="All teams"
          />
        }
      >
        <DataTable
          data={rows}
          exportRowsRef={exportRowsRef}
          columns={columns}
          onRow={(r) => setSelected(r.id)}
          searchPlaceholder="Search employees…"
        />
      </Panel>
      <Panel
        title="Workload distribution"
        subtitle="Active assigned cases ÷ configured daily capacity"
      >
        <div className="workload-grid">
          {rows.map((r) => (
            <button
              className="workload-agent"
              key={r.id}
              onClick={() => setSelected(r.id)}
            >
              <div className="row spread">
                <span className="row">
                  <Avatar name={r.employee.name} />
                  <strong>{r.employee.name}</strong>
                </span>
                <b className={"text-" + tone(r.load)}>{number(r.load)}%</b>
              </div>
              <Progress value={r.load} tone={tone(r.load)} />
              <div className="row spread muted text-xs">
                <span>
                  {r.active} active / {r.employee.capacity} capacity
                </span>
                <span>
                  {r.load > s.settings.thresholds[2]
                    ? "Overloaded"
                    : r.load > s.settings.thresholds[1]
                      ? "High workload"
                      : r.load >= s.settings.thresholds[0]
                        ? "Moderate"
                        : "Available capacity"}
                </span>
              </div>
            </button>
          ))}
        </div>
      </Panel>
      {selectedEmployee && detail && (
        <Modal
          open
          onClose={() => leave(() => setSelected(""), "availability")}
          title={selectedEmployee.name}
          description={departmentName(s, selectedEmployee.departmentId)}
          wide
        >
          <div className="row spread">
            <div className="row">
              <Avatar name={selectedEmployee.name} size="lg" />
              <div>
                <Badge>{selectedEmployee.availability}</Badge>
                <p className="muted text-xs mt">{selectedEmployee.email}</p>
              </div>
            </div>
            <strong>{number(detail.load)}% workload</strong>
          </div>
          <Tabs
            items={["Assigned Cases", "Performance History", "Availability"]}
            value={tab}
            onChange={(next) => {
              if (next !== tab) leave(() => setTab(next), "availability");
            }}
          />
          {tab === "Assigned Cases" ? (
            <DataTable
              data={selectedCases}
              searchPlaceholder="Search assigned cases…"
              columns={caseColumns}
              onRow={can(s, "cases") ? (c) => openCase(c.id) : undefined}
            />
          ) : tab === "Performance History" ? (
            <>
              <div className="metric-grid three">
                <Metric
                  label="Resolved"
                  value={selectedMetrics?.resolved || 0}
                  detail={scope.from ? "Selected reporting period" : "All time"}
                />
                <Metric
                  label="Avg. Resolution"
                  value={
                    selectedMetrics?.averageDays == null
                      ? "N/A"
                      : number(selectedMetrics.averageDays, 1) + "d"
                  }
                />
                <Metric
                  label="SLA Compliance"
                  value={
                    selectedMetrics?.slaRate == null
                      ? "N/A"
                      : number(selectedMetrics.slaRate, 1) + "%"
                  }
                />
              </div>
              <Chart>
                <LineChart data={employeeTrend}>
                  <CartesianGrid vertical={false} strokeDasharray="3 3" />
                  <XAxis dataKey="label" minTickGap={30} />
                  <YAxis width={30} />
                  <Tooltip />
                  <Legend />
                  <Line
                    isAnimationActive={false}
                    dataKey="Active"
                    stroke="#2563eb"
                    dot={false}
                  />
                  <Line
                    isAnimationActive={false}
                    dataKey="Resolved"
                    stroke="#16a36a"
                    dot={false}
                  />
                </LineChart>
              </Chart>
            </>
          ) : (
            <div className="detail-grid">
              <div>
                <span>Availability</span>
                <strong>{selectedEmployee.availability}</strong>
              </div>
              <div>
                <span>Working schedule</span>
                <strong>{selectedEmployee.schedule}</strong>
              </div>
              <div>
                <span>Daily capacity</span>
                <strong>{selectedEmployee.capacity} cases</strong>
              </div>
              <div>
                <span>Time zone</span>
                <strong>Asia/Manila</strong>
              </div>
              {can(s, "team", "Edit") && (
                <div className="span-2">
                  <EmployeeAvailability
                    key={selectedEmployee.id}
                    employee={selectedEmployee}
                  />
                </div>
              )}
            </div>
          )}
        </Modal>
      )}
      {reassign && (
        <Modal
          open
          onClose={() => setReassign(false)}
          title="Preview case reassignment"
          description="Review the workload impact before updating ownership."
        >
          <Field label="Active case">
            <Select
              value={caseId}
              onChange={(v) => {
                setCaseId(v);
                setDestination("");
              }}
              options={active.map((c) => ({
                value: c.id,
                label: c.id + " · " + employeeName(s, c.agentId),
              }))}
              placeholder="Choose case"
            />
          </Field>
          <Field label="Destination agent">
            <Select
              value={destination}
              onChange={setDestination}
              options={s.employees
                .filter(
                  (u) =>
                    u.role === "CCR Agent" &&
                    u.active &&
                    u.id !== chosen?.agentId,
                )
                .map((u) => ({
                  value: u.id,
                  label: u.name + " · " + departmentName(s, u.departmentId),
                }))}
              placeholder="Choose agent"
            />
          </Field>
          {chosen && target && (
            <div className="reassignment-preview">
              {from && (
                <p>
                  {from.name}:{" "}
                  <strong>
                    {number(workload(s, from).load)}% →{" "}
                    {number(
                      ((workload(s, from).active - 1) / from.capacity) * 100,
                    )}
                    %
                  </strong>
                </p>
              )}
              <p>
                {target.name}:{" "}
                <strong>
                  {number(workload(s, target).load)}% →{" "}
                  {number(
                    ((workload(s, target).active + 1) / target.capacity) * 100,
                  )}
                  %
                </strong>
              </p>
              {target.availability !== "Available" && (
                <p className="text-amber">
                  This employee is currently {target.availability.toLowerCase()}
                  .
                </p>
              )}
              <p className="muted text-xs">
                The case and its pending actions move to the destination
                department.
              </p>
            </div>
          )}
          <div className="modal-actions">
            <Btn onClick={() => setReassign(false)}>Cancel</Btn>
            <Btn
              variant="primary"
              disabled={!chosen || !target}
              onClick={() => {
                if (!chosen || !target) return;
                requestConfirmation(
                  caseAssignmentConfirmation(
                    chosen.id,
                    target.name,
                    departmentName(s, target.departmentId),
                    () => {
                      const result = commit(
                        {
                          type: "case.assign",
                          id: chosen.id,
                          agentId: target.id,
                          departmentId: target.departmentId,
                        },
                        { requirePersistence: true },
                      );
                      if (result.ok) setReassign(false);
                      return result;
                    },
                  ),
                );
              }}
            >
              Review assignment
            </Btn>
          </div>
        </Modal>
      )}
    </>
  );
}
export function ForecastPage() {
  const { state: s, now, commit } = useData();
  const [tab, setTab] = useState("Case Volume Forecasting");
  const [days, setDays] = useState(30);
  const [window, setWindow] = useState(30);
  const [dept, setDept] = useState("");
  const [category, setCategory] = useState("");
  const [inputs, setInputs] = useState<CapacityInputs>({
    ...staffingInputs(s, now),
  });
  const [scenarioName, setScenarioName] = useState("");
  const scenarioDraft = useUnsavedDraft(
    !!scenarioName.trim(),
    "the staffing scenario",
  );
  const [historyDays, setHistoryDays] = useState(90);
  const fc = useMemo(
    () => forecast(s, days, window, dept, category, now, historyDays),
    [s, days, window, dept, category, now, historyDays],
  );
  let result: ReturnType<typeof capacity> | null = null;
  try {
    result = capacity(inputs);
  } catch {
    /* Invalid edits are explained inline until corrected. */
  }
  const historical = fc.history.slice(-historyDays);
  const previousWindow = historical.slice(-window * 2, -window);
  const previousAverage =
    previousWindow.length === window
      ? previousWindow.reduce((a, d) => a + d.actual, 0) / window
      : null;
  const change = previousAverage
    ? ((fc.average - previousAverage) / previousAverage) * 100
    : null;
  const chartData = [
    ...historical.map((d) => ({
      date: d.date,
      Historical: d.actual,
      Forecast: null as number | null,
    })),
    ...fc.future.map((d) => ({
      date: d.date,
      Historical: null as number | null,
      Forecast: d.predicted,
    })),
  ];
  const staff = availableStaff(s, dept);
  const actualCapacity = staff.reduce(
    (sum, employee) => sum + employee.capacity,
    0,
  );
  const fields: {
    key: keyof CapacityInputs;
    label: string;
    max?: number;
    help?: string;
  }[] = [
    { key: "volume", label: "Expected daily cases" },
    {
      key: "backlog",
      label: "Existing case backlog",
      help: METRIC_HELP["Case Backlog"],
    },
    { key: "clearance", label: "Backlog clearance period (days)" },
    {
      key: "handling",
      label: "Average handling time (minutes)",
      help: "Average productive time required to handle one case.",
    },
    { key: "hours", label: "Scheduled working hours", max: 24 },
    { key: "productive", label: "Productive time (%)", max: 100 },
    { key: "employees", label: "Scenario employees" },
    { key: "utilization", label: "Maximum target utilization (%)", max: 100 },
  ];
  const futureRows = fc.future.map((d) => ({
    id: d.date,
    date: d.date,
    expected: d.predicted!,
    actual: "—",
    error: "—",
  }));
  const exportForecastRef = useRef<(() => typeof futureRows) | null>(null);
  return (
    <>
      <Header
        title="Forecasting & Capacity"
        description="Turn historical case volumes into practical staffing decisions."
        actions={
          <Btn
            onClick={() =>
              tab === "Case Volume Forecasting"
                ? exportCSV(
                    "casetrack-forecast",
                    (exportForecastRef.current?.() || futureRows).map((r) => ({
                      Date: r.date,
                      "Expected incoming": Number(r.expected.toFixed(2)),
                      Actual: r.actual,
                      Error: r.error,
                    })),
                  )
                : result &&
                  exportCSV(
                    "casetrack-capacity",
                    Object.entries({ ...inputs, ...result }).map(
                      ([Metric, Value]) => ({
                        Metric,
                        Value: Value === null ? "N/A" : number(Value, 2),
                      }),
                    ),
                  )
            }
            disabled={!can(s, "forecasting", "Export")}
          >
            <Download size={14} />
            Export results
          </Btn>
        }
      />
      <Tabs
        items={["Case Volume Forecasting", "Manpower Capacity Planning"]}
        value={tab}
        onChange={setTab}
      />
      <div className="notice-strip blue">
        Current configured capacity: {staff.length} available active agents;{" "}
        {actualCapacity} cases/day. Staffing scenarios are hypothetical and
        never edit employee records.
      </div>
      {tab === "Case Volume Forecasting" ? (
        <>
          <div className="forecast-filters">
            <Field label="Forecast period">
              <Select
                value={String(days)}
                onChange={(v) => setDays(Number(v))}
                options={[7, 30, 90].map((n) => ({
                  value: String(n),
                  label: "Next " + n + " days",
                }))}
                placeholder=""
              />
            </Field>
            <Field label="Moving average window">
              <Select
                value={String(window)}
                onChange={(v) => setWindow(Number(v))}
                options={[7, 14, 30, 60].map((n) => ({
                  value: String(n),
                  label: n + " days",
                }))}
                placeholder=""
              />
            </Field>
            <Field label="Historical range">
              <Select
                value={String(historyDays)}
                onChange={(v) => setHistoryDays(Number(v))}
                options={[90, 180, 210].map((n) => ({
                  value: String(n),
                  label: n + " days",
                }))}
                placeholder=""
              />
            </Field>
            <Field label="Department">
              <Select
                value={dept}
                onChange={setDept}
                options={s.departments.map((d) => ({
                  value: d.id,
                  label: d.name,
                }))}
                placeholder="All departments"
              />
            </Field>
            <Field label="Category">
              <Select
                value={category}
                onChange={setCategory}
                options={s.categories}
                placeholder="All categories"
              />
            </Field>
          </div>
          <div className="metric-grid five">
            <Metric
              label="Historical Daily Average"
              value={number(fc.average, 1)}
              help="Trailing daily incoming case average, including days with zero cases."
            />
            <Metric
              label="Forecasted Case Volume"
              value={number(fc.total, 1)}
              detail={"Over the next " + days + " days"}
              icon={TrendingUp}
            />
            <Metric
              label="Expected Volume Change"
              value={
                change === null
                  ? "N/A"
                  : (change >= 0 ? "+" : "") + number(change, 1) + "%"
              }
              detail={
                previousWindow.length === window
                  ? "vs. preceding historical window"
                  : "Insufficient history for comparison"
              }
            />
            <Metric
              label="Current Case Backlog"
              value={fc.backlog}
              help={METRIC_HELP["Case Backlog"]}
            />
            <Metric
              label="Forecast Error (MAE)"
              value={fc.mae === null ? "N/A" : number(fc.mae, 2)}
              help="Mean absolute error from rolling historical backtests. Lower is better; unavailable without enough history."
            />
          </div>
          <Panel
            title="Historical volume and moving average forecast"
            subtitle="Simple moving average, not an AI or machine learning prediction"
            actions={
              <Hint text="The future daily estimate is the average received case count over the chosen historical window. Zero-volume days are included. The dashed segment represents estimates, not actual records." />
            }
          >
            <Chart height={300}>
              <LineChart data={chartData}>
                <CartesianGrid vertical={false} strokeDasharray="3 3" />
                <XAxis
                  dataKey="date"
                  tickFormatter={(d) => dateLabel(d, { year: undefined })}
                  minTickGap={60}
                  tickLine={false}
                />
                <YAxis width={30} allowDecimals={false} />
                <Tooltip />
                <Legend />
                <Line
                  isAnimationActive={false}
                  dataKey="Historical"
                  stroke="#2563eb"
                  strokeWidth={2}
                  dot={false}
                />
                <Line
                  isAnimationActive={false}
                  dataKey="Forecast"
                  stroke="#16a36a"
                  strokeDasharray="6 4"
                  strokeWidth={2.5}
                  dot={false}
                />
              </LineChart>
            </Chart>
          </Panel>
          <Panel
            title="Forecast results"
            subtitle="Actuals and errors are unavailable for future dates"
            actions={
              <Btn
                onClick={() => {
                  setInputs({
                    ...inputs,
                    volume: Number(fc.average.toFixed(2)),
                    backlog: fc.backlog,
                  });
                  setTab("Manpower Capacity Planning");
                }}
              >
                Use forecast in staffing
                <ArrowRight size={14} />
              </Btn>
            }
          >
            <DataTable
              data={futureRows}
              searchPlaceholder="Search forecast results…"
              exportRowsRef={exportForecastRef}
              columns={[
                {
                  key: "date",
                  label: "Forecast date",
                  render: (r) => dateLabel(r.date),
                },
                {
                  key: "expected",
                  label: "Expected incoming",
                  render: (r) => number(r.expected, 2),
                },
                { key: "actual", label: "Actual incoming" },
                { key: "error", label: "Forecast error" },
              ]}
            />
          </Panel>
        </>
      ) : (
        <>
          <div className="capacity-layout">
            <Panel
              title="Scenario assumptions"
              subtitle="Hypothetical inputs; initialized from current operations"
            >
              <div className="form-grid">
                {fields.map((f) => (
                  <Field key={f.key} label={f.label} help={f.help}>
                    <input
                      className="input"
                      type="number"
                      min={
                        ["volume", "backlog", "employees"].includes(f.key)
                          ? 0
                          : 0.1
                      }
                      max={f.max}
                      step={
                        ["employees", "clearance"].includes(f.key) ? 1 : 0.1
                      }
                      value={Number.isNaN(inputs[f.key]) ? "" : inputs[f.key]}
                      onChange={(e) =>
                        setInputs({
                          ...inputs,
                          [f.key]:
                            e.target.value === "" ? 0 : Number(e.target.value),
                        })
                      }
                    />
                  </Field>
                ))}
              </div>
              <div className="row wrap mt">
                <Btn
                  onClick={() =>
                    setInputs(staffingInputs(s, now, dept, category))
                  }
                >
                  Use current configuration
                </Btn>
                <Btn onClick={() => setInputs({ ...CAPACITY_DEFAULTS })}>
                  Restore example
                </Btn>
                <Btn
                  onClick={() =>
                    setInputs({
                      ...inputs,
                      volume: Number(fc.average.toFixed(2)),
                      backlog: fc.backlog,
                    })
                  }
                >
                  Use current forecast
                </Btn>
              </div>
              <div className="formula-box">
                Productive minutes = hours × 60 × productive %<br />
                Daily required workload = daily cases + backlog ÷ clearance days
                <br />
                Required employees = round up(workload ÷ (employee capacity ×
                target utilization))
              </div>
            </Panel>
            <Panel
              title="Capacity outlook"
              subtitle="Daily case handling and staffing requirements"
            >
              {result ? (
                <>
                  <div className="metric-grid two">
                    <Metric
                      label="Capacity per Employee"
                      value={number(result.perEmployee, 1)}
                      detail="cases / day"
                    />
                    <Metric
                      label="Team Capacity"
                      value={number(result.total, 1)}
                      detail="cases / day"
                    />
                    <Metric
                      label="Required Employees"
                      value={result.required}
                    />
                    <Metric
                      label={
                        result.shortage >= 0
                          ? "Staffing Shortage"
                          : "Staffing Surplus"
                      }
                      value={Math.abs(result.shortage)}
                      tone={result.shortage > 0 ? "red" : "green"}
                    />
                    <Metric
                      label="Workload Coverage"
                      value={number(result.coverage, 1) + "%"}
                    />
                    <Metric
                      label="Expected Utilization"
                      value={
                        result.utilization === null
                          ? "N/A"
                          : number(result.utilization, 1) + "%"
                      }
                      help="Daily required workload divided by total available productive capacity."
                    />
                  </div>
                  <Chart height={150}>
                    <BarChart
                      layout="vertical"
                      data={[
                        {
                          name: "Required workload",
                          Cases: result.workload,
                          fill: "#2563eb",
                        },
                        {
                          name: "Available capacity",
                          Cases: result.targetCapacity,
                          fill: "#39b88c",
                        },
                      ]}
                    >
                      <XAxis type="number" hide />
                      <YAxis
                        type="category"
                        dataKey="name"
                        width={125}
                        axisLine={false}
                        tickLine={false}
                      />
                      <Tooltip />
                      <Bar
                        isAnimationActive={false}
                        dataKey="Cases"
                        radius={[0, 4, 4, 0]}
                        barSize={24}
                      />
                    </BarChart>
                  </Chart>
                </>
              ) : (
                <div className="notice-strip red">
                  Enter valid positive time and percentage values. Percentages
                  must be at most 100.
                </div>
              )}
            </Panel>
          </div>
          <Panel
            title="Scenario comparison"
            subtitle="Save staffing arrangements and compare their impact"
            actions={
              can(s, "forecasting", "Manage") && (
                <div className="row">
                  <input
                    className="input"
                    aria-label="Scenario name"
                    placeholder="Enter scenario name"
                    value={scenarioName}
                    onChange={(e) => setScenarioName(e.target.value)}
                  />
                  <Btn
                    variant="primary"
                    disabled={!result || !scenarioName.trim()}
                    onClick={() => {
                      if (
                        commit({
                          type: "scenario.save",
                          record: {
                            id: uid("scenario"),
                            name: scenarioName,
                            inputs: { ...inputs },
                          },
                        }).ok
                      ) {
                        scenarioDraft.clearDraft();
                        setScenarioName("");
                      }
                    }}
                  >
                    <Save size={14} />
                    Save
                  </Btn>
                </div>
              )
            }
          >
            {s.scenarios.length ? (
              <div className="scenario-grid">
                {s.scenarios.map((sc) => {
                  const r = capacity(sc.inputs);
                  return (
                    <div className="scenario-card" key={sc.id}>
                      <h3>{sc.name}</h3>
                      <p>
                        {sc.inputs.employees} employees · {sc.inputs.hours}h ·{" "}
                        {sc.inputs.handling}m handling
                      </p>
                      <div className="row spread">
                        <span>Required employees</span>
                        <strong>{r.required}</strong>
                      </div>
                      <div className="row spread">
                        <span>Staffing gap</span>
                        <Badge tone={r.shortage > 0 ? "red" : "green"}>
                          {r.shortage > 0
                            ? "-" + r.shortage
                            : "+" + Math.abs(r.shortage)}
                        </Badge>
                      </div>
                      <div className="row spread">
                        <span>Coverage</span>
                        <strong>{number(r.coverage, 1)}%</strong>
                      </div>
                      <Btn onClick={() => setInputs({ ...sc.inputs })}>
                        Load scenario
                      </Btn>
                    </div>
                  );
                })}
              </div>
            ) : (
              <Empty
                title="Compare your first staffing scenario"
                text="Save the current assumptions, change an input, and save another arrangement."
              />
            )}
          </Panel>
        </>
      )}
    </>
  );
}

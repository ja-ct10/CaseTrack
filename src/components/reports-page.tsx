"use client";
import { useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  CalendarClock,
  Download,
  FileBarChart,
  Plus,
  Save,
} from "lucide-react";
import { useData } from "@/lib/store";
import { uid } from "@/lib/engine";
import { can, employeeName, reportData, visibleReports } from "@/lib/selectors";
import { readFilters, moduleLink } from "@/lib/navigation";
import {
  dateLabel,
  dateTime,
  iso,
  localDay,
  periodRange,
  validRange,
} from "@/lib/dates";
import { exportReport } from "@/lib/export";
import {
  PRIORITIES,
  REPORT_TYPES,
  STATUSES,
  type Report,
  type ReportConfig,
  type ReportSchedule,
} from "@/lib/types";
import {
  Badge,
  Btn,
  DataTable,
  Field,
  Header,
  Modal,
  Panel,
  Select,
  Tabs,
  useConfirmation,
  type ConfirmAction,
} from "./shared";
import { Chart } from "./dashboard";
import {
  useDraftNavigation,
  useUnsavedDraft,
} from "./workflow-builder/workflow-navigation";
const COLUMNS = [
  "Case ID",
  "Subject",
  "Customer",
  "Category",
  "Priority",
  "Status",
  "Assigned Agent",
  "Department",
  "Date Received",
  "Case Age",
  "Resolution Deadline",
  "SLA Status",
];
const reportDraftKey = (
  { name, type, columns, charts }: ReportConfig,
  format: Report["format"],
) => JSON.stringify({ name, type, columns, charts, format });

function scheduleConfirmation(
  name: string,
  active: boolean,
  onConfirm: ConfirmAction,
) {
  const label = active ? "Activate report schedule" : "Pause report schedule";
  return {
    title: label + "?",
    description: active
      ? `“${name}” can generate reports in the demo when this schedule is due.`
      : `“${name}” will stop generating scheduled reports until it is activated again.`,
    confirmLabel: label,
    variant: active ? ("standard" as const) : ("warning" as const),
    icon: CalendarClock,
    onConfirm,
  };
}
export function ReportsPage() {
  const { state: s, commit, now } = useData();
  const { requestConfirmation } = useConfirmation();
  const { followLink } = useDraftNavigation();
  const router = useRouter();
  const simulationHref = moduleLink(
    "workflows",
    {},
    { tab: "Testing & Simulation" },
  );
  const params = useSearchParams();
  const initial = readFilters(params);
  const [tab, setTab] = useState(params.get("tab") || "Report Builder");
  const [config, setConfig] = useState<ReportConfig>({
    name: "Monthly Operations Report",
    type: "Monthly Operations Report",
    ...periodRange("Monthly"),
    departmentId: "",
    agentId: "",
    category: "",
    status: "",
    priority: "",
    columns: [
      "Case ID",
      "Subject",
      "Status",
      "Priority",
      "Assigned Agent",
      "Department",
    ],
    charts: true,
    ...Object.fromEntries(
      Object.entries(initial).filter(([, value]) => !!value),
    ),
    bucket: params.get("bucket") || undefined,
  });
  const [format, setFormat] = useState<Report["format"]>("CSV");
  const [savedDefinition, setSavedDefinition] = useState(() =>
    reportDraftKey(config, format),
  );
  const reportDraft = useUnsavedDraft(
    reportDraftKey(config, format) !== savedDefinition,
    "the report definition",
  );
  const [viewingRecord, setViewing] = useState<Report | null>(null);
  const viewing = viewingRecord
    ? s.reports.find((report) => report.id === viewingRecord.id) || viewingRecord
    : null;
  const [schedule, setSchedule] = useState<ReportSchedule | null>(() =>
    can(s, "reports", "Manage")
      ? s.schedules.find((r) => r.id === params.get("schedule")) || null
      : null,
  );
  const patch = (p: Partial<ReportConfig>) => setConfig({ ...config, ...p });
  const rangeValid = validRange(config.from, config.to);
  const data = rangeValid
    ? reportData(s, config, now)
    : { rows: [], metrics: {}, sourceCaseIds: [], sourceEndorsementIds: [] };
  const preview: Report = {
    id: "preview",
    config,
    format,
    at: iso(now),
    by: s.currentUserId,
    status: "Ready",
    ...data,
  };
  const openDownload = (r: Report) => {
    if (r.format === "PDF") {
      setViewing(r);
      setTimeout(() => window.print(), 250);
    } else void exportReport(r);
  };
  return (
    <>
      <Header
        title="Reports & Analytics"
        description="Build reliable reports from the same records your team works with."
        actions={
          can(s, "reports", "Manage") && (
            <Btn
              variant="primary"
              onClick={() => {
                setTab("Report Schedules");
                setSchedule({
                  id: uid("schedule"),
                  name: "",
                  type: "Weekly Performance Report",
                  frequency: "Weekly",
                  day: "Monday",
                  time: "08:00",
                  recipients: "",
                  format: "CSV",
                  active: true,
                });
              }}
            >
              <Plus size={14} />
              New schedule
            </Btn>
          )
        }
      />
      <Tabs
        items={["Report Builder", "Report History", "Report Schedules"]}
        value={tab}
        onChange={setTab}
      />
      {!rangeValid && (
        <div className="notice-strip red">
          Choose valid start and end dates.
        </div>
      )}
      {config.bucket && tab === "Report Builder" && (
        <div className="notice-strip blue">
          Dashboard selection: {config.bucket} · Reporting dates and employee
          scope retained.{" "}
          <Btn variant="ghost" onClick={() => patch({ bucket: undefined })}>
            Clear selection
          </Btn>
        </div>
      )}
      {tab === "Report Builder" ? (
        <div className="report-layout">
          <Panel
            title="Report configuration"
            subtitle="Choose the view your audience needs"
          >
            <div className="form-stack">
              <Field label="Report title">
                <input
                  className="input"
                  value={config.name}
                  placeholder="Enter report title"
                  onChange={(e) => patch({ name: e.target.value })}
                />
              </Field>
              <Field label="Report type">
                <Select
                  value={config.type}
                  onChange={(v) => patch({ type: v, name: v })}
                  options={REPORT_TYPES}
                  placeholder=""
                />
              </Field>
              <div className="form-grid">
                <Field label="From">
                  <input
                    type="date"
                    className="input"
                    value={config.from}
                    max={config.to}
                    onChange={(e) => patch({ from: e.target.value })}
                  />
                </Field>
                <Field label="To">
                  <input
                    type="date"
                    className="input"
                    value={config.to}
                    min={config.from}
                    max={localDay()}
                    onChange={(e) => patch({ to: e.target.value })}
                  />
                </Field>
              </div>
              <Field label="Department">
                <Select
                  value={config.departmentId}
                  onChange={(v) => patch({ departmentId: v, agentId: "" })}
                  options={s.departments.map((d) => ({
                    value: d.id,
                    label: d.name,
                  }))}
                  placeholder="All departments"
                />
              </Field>
              <Field label="Assigned employee">
                <Select
                  value={config.agentId}
                  onChange={(v) => patch({ agentId: v })}
                  options={s.employees
                    .filter(
                      (u) =>
                        u.role === "CCR Agent" &&
                        (!config.departmentId ||
                          u.departmentId === config.departmentId),
                    )
                    .map((u) => ({ value: u.id, label: u.name }))}
                  placeholder="All employees"
                />
              </Field>
              <Field label="Category">
                <Select
                  value={config.category}
                  onChange={(v) => patch({ category: v })}
                  options={s.categories}
                  placeholder="All categories"
                />
              </Field>
              <div className="form-grid">
                <Field label="Status">
                  <Select
                    value={config.status}
                    onChange={(v) => patch({ status: v })}
                    options={[...STATUSES]}
                    placeholder="All statuses"
                  />
                </Field>
                <Field label="Priority">
                  <Select
                    value={config.priority}
                    onChange={(v) => patch({ priority: v })}
                    options={[...PRIORITIES]}
                    placeholder="All priorities"
                  />
                </Field>
              </div>
              <fieldset className="column-options">
                <legend>Included case columns</legend>
                {COLUMNS.map((c) => (
                  <label key={c}>
                    <input
                      type="checkbox"
                      checked={config.columns.includes(c)}
                      onChange={(e) =>
                        patch({
                          columns: e.target.checked
                            ? [...config.columns, c]
                            : config.columns.filter((x) => x !== c),
                        })
                      }
                    />
                    {c}
                  </label>
                ))}
              </fieldset>
              <label className="checkbox-label">
                <input
                  type="checkbox"
                  checked={config.charts}
                  onChange={(e) => patch({ charts: e.target.checked })}
                />
                Show summary chart
              </label>
              <Field label="Export format">
                <Select
                  value={format}
                  onChange={(v) => setFormat(v as Report["format"])}
                  options={["CSV", "Excel", "PDF"]}
                  placeholder=""
                />
              </Field>
              {can(s, "reports", "Create") && (
                <Btn
                  variant="primary"
                  disabled={!config.name.trim() || !rangeValid}
                  onClick={() => {
                    const result = commit({
                      type: "report.generate",
                      config,
                      format,
                    });
                    if (result.ok) {
                      reportDraft.clearDraft();
                      setSavedDefinition(reportDraftKey(config, format));
                      setViewing({ ...preview, id: result.id! });
                    }
                  }}
                >
                  <FileBarChart size={15} />
                  Save report snapshot
                </Btn>
              )}
              {can(s, "reports", "Export") && (
                <Btn
                  disabled={!rangeValid}
                  onClick={() => openDownload(preview)}
                >
                  <Download size={14} />
                  {format === "PDF"
                    ? "Print / Save as PDF"
                    : "Export preview " + format}
                </Btn>
              )}
            </div>
          </Panel>
          <ReportView report={preview} />
        </div>
      ) : tab === "Report History" ? (
        <Panel className="table-panel">
          <DataTable
            data={visibleReports(s)}
            columns={[
              {
                key: "name",
                label: "Report name",
                value: (r) => r.config.name,
                render: (r) => (
                  <div className="subject-cell">
                    <strong>{r.config.name}</strong>
                    <span>{r.config.type}</span>
                  </div>
                ),
              },
              { key: "at", label: "Generated", render: (r) => dateTime(r.at) },
              {
                key: "period",
                label: "Reporting period",
                value: (r) => r.config.from + " – " + r.config.to,
              },
              {
                key: "by",
                label: "Generated by",
                value: (r) => employeeName(s, r.by),
              },
              {
                key: "format",
                label: "Format",
                render: (r) => <Badge>{r.format}</Badge>,
              },
              {
                key: "status",
                label: "Status",
                render: (r) => <Badge>{r.status}</Badge>,
              },
              {
                key: "actions",
                label: "",
                render: (r) => (
                  <div className="row">
                    <Btn variant="ghost" onClick={() => setViewing(r)}>
                      Preview
                    </Btn>
                    {can(s, "reports", "Export") && (
                      <Btn
                        onClick={() => openDownload(r)}
                        aria-label={"Download " + r.config.name}
                      >
                        <Download size={14} />
                      </Btn>
                    )}
                  </div>
                ),
              },
            ]}
            onRow={setViewing}
            searchPlaceholder="Search generated reports…"
          />
        </Panel>
      ) : (
        <>
          <div className="notice-strip blue">
            <CalendarClock size={16} />
            <span>
              Schedules and recipient delivery are simulated. Reports are
              generated locally and no email is sent.
              {can(s, "workflows") && can(s, "workflows", "Edit") && (
                <Link
                  className="text-link"
                  href={simulationHref}
                  onNavigate={(event) =>
                    followLink(event, () => router.push(simulationHref))
                  }
                >
                  {" "}
                  Open Testing & Simulation
                </Link>
              )}
            </span>
          </div>
          <Panel className="table-panel">
            <DataTable
              data={s.schedules}
              searchPlaceholder="Search report schedules…"
              columns={[
                { key: "name", label: "Schedule" },
                { key: "type", label: "Report type" },
                { key: "frequency", label: "Frequency" },
                { key: "day", label: "Day" },
                { key: "time", label: "Time (Manila)" },
                { key: "recipients", label: "Recipients" },
                { key: "format", label: "Format" },
                {
                  key: "active",
                  label: "Status",
                  value: (r) => (r.active ? "Active" : "Paused"),
                  render: (r) => (
                    <Badge tone={r.active ? "green" : "gray"}>
                      {r.active ? "Active" : "Paused"}
                    </Badge>
                  ),
                },
                {
                  key: "actions",
                  label: "",
                  render: (r) =>
                    can(s, "reports", "Manage") ? (
                      <div className="row">
                        <Btn onClick={() => setSchedule(r)}>Edit</Btn>
                        <Btn
                          variant="ghost"
                          onClick={() =>
                            requestConfirmation(
                              scheduleConfirmation(r.name, !r.active, () =>
                                commit(
                                  {
                                    type: "schedule.save",
                                    record: { ...r, active: !r.active },
                                  },
                                  { requirePersistence: true },
                                ),
                              ),
                            )
                          }
                        >
                          {r.active ? "Pause" : "Activate"}
                        </Btn>
                      </div>
                    ) : null,
                },
              ]}
            />
          </Panel>
        </>
      )}
      {viewing && (
        <Modal
          open
          onClose={() => setViewing(null)}
          title="Report preview"
          description="A frozen snapshot of the selected report."
          wide
        >
          <ReportView report={viewing} />
          <div className="modal-actions">
            <Btn onClick={() => setViewing(null)}>Close</Btn>
            {can(s, "reports", "Export") && (
              <Btn variant="primary" onClick={() => void exportReport(viewing)}>
                <Download size={14} />
                {viewing.format === "PDF"
                  ? "Print / Save as PDF"
                  : "Download " + viewing.format}
              </Btn>
            )}
          </div>
        </Modal>
      )}
      {schedule && (
        <ScheduleForm value={schedule} onClose={() => setSchedule(null)} />
      )}
    </>
  );
}
function ReportView({ report: r }: { report: Report }) {
  const { state: s } = useData();
  const keys = Object.keys(r.rows[0] || {});
  const rows = r.rows.map((row, index) => ({ ...row, id: String(index) }));
  const summary = Object.entries(r.metrics)
    .slice(0, 4)
    .map(([name, value]) => ({
      name,
      value: typeof value === "number" ? value : 0,
    }));
  return (
    <section className="panel report-view">
      <div className="report-brand">
        CASETRACK <span>OPERATIONS REPORT</span>
      </div>
      <h2>{r.config.name}</h2>
      <p className="muted">
        {dateLabel(r.config.from)} – {dateLabel(r.config.to)}
      </p>
      <div className="report-meta">
        Generated {dateTime(r.at)} · Fictional demonstration data · Asia/Manila
      </div>
      <div className="report-metrics">
        {Object.entries(r.metrics).map(([label, value]) => (
          <div key={label}>
            <span>{label}</span>
            <strong>{value}</strong>
          </div>
        ))}
      </div>
      {r.config.charts && (
        <Chart height={180}>
          <BarChart data={summary}>
            <CartesianGrid vertical={false} strokeDasharray="3 3" />
            <XAxis dataKey="name" tick={{ fontSize: 9 }} />
            <YAxis width={30} />
            <Tooltip />
            <Bar
              isAnimationActive={false}
              dataKey="value"
              radius={[3, 3, 0, 0]}
            >
              {summary.map((d, i) => (
                <Cell
                  key={d.name}
                  fill={["#2563eb", "#39b88c", "#f5b455", "#e46570"][i]}
                />
              ))}
            </Bar>
          </BarChart>
        </Chart>
      )}
      <div className="screen-table">
        <DataTable
          data={rows}
          searchPlaceholder="Search report rows…"
          columns={keys.map((key) => ({ key, label: key }))}
        />
      </div>
      <table className="print-table">
        <thead>
          <tr>
            {keys.map((k) => (
              <th key={k}>{k}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {r.rows.map((row, i) => (
            <tr key={i}>
              {keys.map((k) => (
                <td key={k}>{row[k]}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      <p className="report-footer">
        {s.settings.reportFooter} · {r.rows.length} records
      </p>
    </section>
  );
}
function ScheduleForm({
  value,
  onClose,
}: {
  value: ReportSchedule;
  onClose: () => void;
}) {
  const { state, commit } = useData();
  const { requestConfirmation } = useConfirmation();
  const [v, setV] = useState(value);
  const { dismiss, clearDraft } = useUnsavedDraft(
    JSON.stringify(v) !== JSON.stringify(value),
    value.name ? `report schedule “${value.name}”` : "the new report schedule",
  );
  const close = () => dismiss(onClose);
  const patch = (p: Partial<ReportSchedule>) => setV({ ...v, ...p });
  return (
    <Modal
      open
      onClose={close}
      title="Configure report schedule"
      description="Simulated generation and delivery only."
    >
      <form
        className="form-stack"
        onSubmit={(e) => {
          e.preventDefault();
          const existing = state.schedules.find((entry) => entry.id === v.id);
          const changesState = !!existing && existing.active !== v.active;
          const persist = () => {
            const result = commit(
              { type: "schedule.save", record: v },
              { requirePersistence: changesState },
            );
            if (result.ok) {
              clearDraft();
              onClose();
            }
            return result;
          };
          if (changesState)
            requestConfirmation(
              scheduleConfirmation(v.name, v.active, persist),
            );
          else persist();
        }}
      >
        <Field label="Schedule name" required>
          <input
            className="input"
            value={v.name}
            placeholder="Enter schedule name"
            onChange={(e) => patch({ name: e.target.value })}
            required
          />
        </Field>
        <Field label="Report type">
          <Select
            value={v.type}
            onChange={(type) => patch({ type })}
            options={REPORT_TYPES}
            placeholder=""
          />
        </Field>
        <div className="form-grid">
          <Field label="Frequency">
            <Select
              value={v.frequency}
              onChange={(f) =>
                patch({
                  frequency: f as ReportSchedule["frequency"],
                  day: f === "Monthly" ? "1" : "Monday",
                })
              }
              options={["Daily", "Weekly", "Monthly"]}
              placeholder=""
            />
          </Field>
          <Field label="Time (Asia/Manila)">
            <input
              className="input"
              type="time"
              value={v.time}
              onChange={(e) => patch({ time: e.target.value })}
              required
            />
          </Field>
        </div>
        {v.frequency === "Weekly" && (
          <Field label="Day">
            <Select
              value={v.day}
              onChange={(day) => patch({ day })}
              options={[
                "Monday",
                "Tuesday",
                "Wednesday",
                "Thursday",
                "Friday",
                "Saturday",
                "Sunday",
              ]}
              placeholder=""
            />
          </Field>
        )}
        {v.frequency === "Monthly" && (
          <Field label="Day of month">
            <input
              className="input"
              type="number"
              min={1}
              max={28}
              value={v.day}
              onChange={(e) => patch({ day: e.target.value })}
              placeholder="e.g. 1"
            />
          </Field>
        )}
        <Field label="Recipients (comma separated)" required>
          <input
            className="input"
            value={v.recipients}
            onChange={(e) => patch({ recipients: e.target.value })}
            placeholder="supervisor@example.com, manager@example.com"
            required
          />
        </Field>
        <Field label="Export format">
          <Select
            value={v.format}
            onChange={(f) => patch({ format: f as ReportSchedule["format"] })}
            options={["CSV", "Excel", "PDF"]}
            placeholder=""
          />
        </Field>
        <label className="checkbox-label">
          <input
            type="checkbox"
            checked={v.active}
            onChange={(e) => patch({ active: e.target.checked })}
          />
          Schedule active
        </label>
        <div className="modal-actions">
          <Btn onClick={close}>Cancel</Btn>
          <Btn type="submit" variant="primary">
            <Save size={14} />
            Save schedule
          </Btn>
        </div>
      </form>
    </Modal>
  );
}

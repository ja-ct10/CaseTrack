"use client";
import { useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { moduleLink } from "@/lib/navigation";
import {
  ArrowDown,
  Check,
  Copy,
  GitBranch,
  Play,
  Plus,
  Settings2,
  Trash2,
  Zap,
  CalendarClock,
} from "lucide-react";
import { useData } from "@/lib/store";
import { uid } from "@/lib/engine";
import { can, employeeName, visibleCases } from "@/lib/selectors";
import { dateTime, datetimeInput, fromInput, iso } from "@/lib/dates";
import {
  ACTION_TYPES,
  PRIORITIES,
  REPORT_TYPES,
  STATUSES,
  TRIGGERS,
  type Workflow,
} from "@/lib/types";
import {
  Badge,
  Btn,
  Confirm,
  DataTable,
  Field,
  Header,
  Metric,
  Modal,
  Panel,
  Select,
  Tabs,
  type Col,
} from "./shared";
export function WorkflowsPage() {
  const { state: s, commit, openCase } = useData();
  const params = useSearchParams();
  const [tab, setTab] = useState(params.get("tab") || "Workflows");
  const [editing, setEditing] = useState<Workflow | null>(null);
  const [deleting, setDeleting] = useState("");
  const [testing, setTesting] = useState("");
  const [testCase, setTestCase] = useState(
    () => s.cases.find((c) => c.status === "New")?.id || s.cases[0].id,
  );
  const [simulation, setSimulation] = useState(datetimeInput(iso()));
  const [testBefore, setTestBefore] = useState("");
  const editable = can(s, "workflows", "Edit");
  const columns: Col<Workflow>[] = [
    {
      key: "name",
      label: "Workflow",
      render: (w) => (
        <div className="subject-cell">
          <strong>{w.name}</strong>
          <span>{w.description}</span>
        </div>
      ),
    },
    {
      key: "trigger",
      label: "Trigger",
      render: (w) => (
        <span className="row">
          <Zap size={13} />
          {w.trigger}
        </span>
      ),
    },
    {
      key: "active",
      label: "Status",
      value: (w) => (w.active ? "Active" : "Inactive"),
      render: (w) => (
        <Badge tone={w.active ? "green" : "gray"}>
          {w.active ? "Active" : "Inactive"}
        </Badge>
      ),
    },
    {
      key: "executions",
      label: "Executions",
      value: (w) => s.executions.filter((e) => e.workflowId === w.id).length,
    },
    {
      key: "last",
      label: "Last execution",
      value: (w) => s.executions.find((e) => e.workflowId === w.id)?.at || "",
      render: (w) =>
        dateTime(s.executions.find((e) => e.workflowId === w.id)?.at),
    },
    {
      key: "createdBy",
      label: "Created by",
      value: (w) => employeeName(s, w.createdBy),
      hidden: true,
    },
    {
      key: "actions",
      label: "Actions",
      render: (w) =>
        editable ? (
          <div className="row">
            <Btn
              variant="ghost"
              onClick={() => setEditing(structuredClone(w))}
              aria-label={"Edit " + w.name}
            >
              <Settings2 size={14} />
            </Btn>
            <Btn
              variant="ghost"
              onClick={() =>
                commit({
                  type: "workflow.save",
                  record: {
                    ...w,
                    id: uid("workflow"),
                    name: w.name + " (copy)",
                    active: false,
                  },
                })
              }
              disabled={!can(s, "workflows", "Create")}
              aria-label={"Duplicate " + w.name}
            >
              <Copy size={14} />
            </Btn>
            <Btn
              variant="ghost"
              onClick={() =>
                commit({
                  type: "workflow.save",
                  record: { ...w, active: !w.active },
                })
              }
            >
              {w.active ? "Pause" : "Activate"}
            </Btn>
            <Btn
              variant="ghost"
              onClick={() => setDeleting(w.id)}
              disabled={!can(s, "workflows", "Delete")}
              aria-label={"Delete " + w.name}
            >
              <Trash2 size={14} />
            </Btn>
          </div>
        ) : null,
    },
  ];
  const logs = s.executions.map((e) => ({
    ...e,
    name:
      s.workflows.find((w) => w.id === e.workflowId)?.name ||
      s.schedules.find((w) => w.id === e.workflowId)?.name ||
      "Archived workflow",
  }));
  return (
    <>
      <Header
        title="Workflows"
        description="Connect case events to consistent actions with transparent, testable rules."
        actions={
          can(s, "workflows", "Create") && (
            <Btn
              variant="primary"
              onClick={() =>
                setEditing({
                  id: uid("workflow"),
                  name: "",
                  description: "",
                  trigger: "New case received",
                  field: "Case priority",
                  operator: "equals",
                  value: "High",
                  yes: [{ type: "Notify supervisor", value: "" }],
                  no: [],
                  active: false,
                  createdBy: s.currentUserId,
                  schedule: "Monday 08:00",
                })
              }
            >
              <Plus size={15} />
              Create workflow
            </Btn>
          )
        }
      />
      <div className="notice-strip blue">
        <CalendarClock size={16} />
        <span>
          Frontend prototype. Event rules run on local record changes. Scheduled
          runs and notifications are simulated; no emails are sent.
        </span>
      </div>
      <div className="metric-grid four">
        <Metric
          label="Total Workflows"
          value={s.workflows.length}
          icon={GitBranch}
        />
        <Metric
          label="Active Rules"
          value={s.workflows.filter((w) => w.active).length}
          tone="green"
        />
        <Metric
          label="Successful Executions"
          value={s.executions.filter((e) => e.result === "Success").length}
        />
        <Metric
          label="Failed Executions"
          value={s.executions.filter((e) => e.result === "Failed").length}
          tone="red"
        />
      </div>
      <Tabs
        items={[
          "Workflows",
          "Execution Logs",
          ...(editable ? ["Testing & Simulation"] : []),
        ]}
        value={tab}
        onChange={setTab}
      />
      {tab !== "Execution Logs" ? (
        <>
          <Panel className="table-panel">
            <DataTable
              data={s.workflows}
              columns={
                tab === "Testing & Simulation"
                  ? columns
                      .filter((column) =>
                        ["name", "trigger", "active"].includes(column.key),
                      )
                      .concat({
                        key: "actions",
                        label: "Test",
                        render: (w) => (
                          <Btn
                            onClick={() => {
                              setTesting(w.id);
                              setTestBefore("");
                            }}
                          >
                            Test
                          </Btn>
                        ),
                      })
                  : columns
              }
              onRow={(w) =>
                editable &&
                (tab === "Testing & Simulation"
                  ? setTesting(w.id)
                  : setEditing(structuredClone(w)))
              }
              searchPlaceholder="Search workflows and triggers…"
            />
          </Panel>
          {editable && tab === "Testing & Simulation" && (
            <Panel
              title="Simulate time-based workflows"
              subtitle="Changes fictional local records. No processing runs while the browser is closed."
            >
              <div className="row wrap">
                <input
                  className="input date-input"
                  aria-label="Simulation time"
                  type="datetime-local"
                  value={simulation}
                  onChange={(e) => setSimulation(e.target.value)}
                />
                <Btn
                  onClick={() => {
                    if (
                      commit({
                        type: "workflow.due",
                        at: fromInput(simulation),
                      }).ok
                    )
                      setTab("Execution Logs");
                  }}
                >
                  <Play size={14} />
                  Run due workflows
                </Btn>
              </div>
            </Panel>
          )}
        </>
      ) : (
        <Panel className="table-panel">
          <DataTable
            data={logs}
            columns={[
              { key: "name", label: "Workflow" },
              {
                key: "caseId",
                label: "Related case",
                render: (e) =>
                  e.caseId ? (
                    <button
                      className="case-id"
                      disabled={!can(s, "cases")}
                      onClick={() => openCase(e.caseId)}
                    >
                      {e.caseId}
                    </button>
                  ) : (
                    "Operational report"
                  ),
              },
              { key: "at", label: "Executed", render: (e) => dateTime(e.at) },
              { key: "trigger", label: "Trigger" },
              {
                key: "result",
                label: "Result",
                render: (e) => <Badge>{e.result}</Badge>,
              },
              {
                key: "details",
                label: "Details",
                render: (e) => (
                  <span className="log-details">
                    {e.details}
                    {e.simulated && <small>Simulated / manual execution</small>}
                  </span>
                ),
              },
            ]}
            searchPlaceholder="Search execution logs…"
          />
        </Panel>
      )}
      {editing && (
        <WorkflowBuilder value={editing} onClose={() => setEditing(null)} />
      )}
      <Confirm
        open={!!deleting}
        onClose={() => setDeleting("")}
        title="Delete workflow?"
        text="Execution history is retained. This removes the workflow definition."
        danger
        onConfirm={() => commit({ type: "workflow.delete", id: deleting })}
      />
      {testing && (
        <Modal
          open
          onClose={() => setTesting("")}
          title="Run a workflow test"
          description="This test changes real fictional records in the shared demo dataset."
          wide
        >
          <Field label="Sample case">
            <Select
              value={testCase}
              onChange={(v) => {
                setTestCase(v);
                setTestBefore("");
              }}
              options={visibleCases(s).map((c) => ({
                value: c.id,
                label: c.id + " · " + c.status + " · " + c.subject,
              }))}
              placeholder="Choose case"
            />
          </Field>
          <div className="workflow-test-preview">
            <h3>{s.workflows.find((w) => w.id === testing)?.name}</h3>
            <p>Trigger: {s.workflows.find((w) => w.id === testing)?.trigger}</p>
            {testBefore && (
              <div className="two-col">
                <div>
                  <h4>Before</h4>
                  <pre>{testBefore}</pre>
                </div>
                <div>
                  <h4>After</h4>
                  <pre>
                    {JSON.stringify(
                      {
                        case: s.cases.find((c) => c.id === testCase),
                        actions: s.actions.filter((a) => a.caseId === testCase)
                          .length,
                      },
                      null,
                      2,
                    )}
                  </pre>
                </div>
              </div>
            )}
            {s.executions.find((e) => e.workflowId === testing) && (
              <div className="record-card">
                <Badge>
                  {s.executions.find((e) => e.workflowId === testing)!.result}
                </Badge>
                <p>
                  {s.executions.find((e) => e.workflowId === testing)!.details}
                </p>
              </div>
            )}
          </div>
          <div className="modal-actions">
            <Btn onClick={() => setTesting("")}>Close</Btn>
            <Btn
              variant="primary"
              onClick={() => {
                setTestBefore(
                  JSON.stringify(
                    {
                      case: s.cases.find((c) => c.id === testCase),
                      actions: s.actions.filter((a) => a.caseId === testCase)
                        .length,
                    },
                    null,
                    2,
                  ),
                );
                commit({ type: "workflow.run", id: testing, caseId: testCase });
              }}
            >
              <Play size={14} />
              Run Test
            </Btn>
          </div>
        </Modal>
      )}
    </>
  );
}
function WorkflowBuilder({
  value,
  onClose,
}: {
  value: Workflow;
  onClose: () => void;
}) {
  const { state: s, commit } = useData();
  const [w, setW] = useState(value);
  const patch = (p: Partial<Workflow>) => setW({ ...w, ...p });
  const values =
    w.field === "Case category"
      ? s.categories
      : w.field === "Case priority"
        ? [...PRIORITIES]
        : w.field === "Case status"
          ? ["Unresolved", ...STATUSES]
          : ["Department", "Assigned department"].includes(w.field)
            ? ["Any", ...s.departments.map((d) => d.id)]
            : w.field === "Assigned agent"
              ? s.employees
                  .filter((u) => u.role === "CCR Agent")
                  .map((u) => u.id)
              : w.field === "SLA status"
                ? ["Overdue", "Within SLA", "No policy"]
                : w.field === "Endorsement status"
                  ? [
                      "Pending",
                      "Acknowledged",
                      "In Progress",
                      "Responded",
                      "Completed",
                    ]
                  : [];
  const actionPlaceholders: Record<string, string> = {
    "Create action item": "Describe the action to complete",
    "Create follow-up": "Describe the follow-up",
    "Notify assigned employee": "Enter the employee notification message",
    "Notify supervisor": "Enter the supervisor notification message",
    "Escalate case": "Describe the reason for escalation",
  };
  const actionFields = (branch: "yes" | "no") => (
    <div className={"workflow-branch " + branch}>
      <div className="branch-label">
        <span>{branch === "yes" ? "Condition met" : "Condition not met"}</span>
        <Badge tone={branch === "yes" ? "green" : "gray"}>
          {branch === "yes" ? "TRUE" : "FALSE"}
        </Badge>
      </div>
      {w[branch].map((a, index) => (
        <div className="workflow-node action-node" key={index}>
          <div className="row spread">
            <strong>Action {index + 1}</strong>
            <button
              className="text-link"
              type="button"
              onClick={() =>
                patch({ [branch]: w[branch].filter((_, i) => i !== index) })
              }
            >
              Remove
            </button>
          </div>
          <Select
            value={a.type}
            onChange={(v) =>
              patch({
                [branch]: w[branch].map((item, i) =>
                  i === index ? { type: v, value: "" } : item,
                ),
              })
            }
            options={ACTION_TYPES}
            placeholder=""
          />
          {a.type === "Change case priority" ? (
            <Select
              value={a.value}
              onChange={(v) => updateAction(branch, index, v)}
              options={[...PRIORITIES]}
              placeholder="Priority"
            />
          ) : a.type === "Update case status" ? (
            <Select
              value={a.value}
              onChange={(v) => updateAction(branch, index, v)}
              options={["In Progress", "Pending", "Closed", "Reopened"]}
              placeholder="Status"
            />
          ) : a.type === "Assign case to agent" ? (
            <Select
              value={a.value}
              onChange={(v) => updateAction(branch, index, v)}
              options={[
                { value: "Suggested agent", label: "Suggested eligible agent" },
                ...s.employees
                  .filter((u) => u.role === "CCR Agent")
                  .map((u) => ({ value: u.id, label: u.name })),
              ]}
              placeholder="Agent"
            />
          ) : a.type === "Generate operational report" &&
            w.trigger === "Scheduled time reached" ? (
            <>
              <Select
                label="Report schedule"
                value={a.reportScheduleId || ""}
                options={s.schedules.map((r) => ({
                  value: r.id,
                  label: r.name,
                }))}
                placeholder="Choose a report schedule"
                onChange={(id) =>
                  patch({
                    [branch]: w[branch].map((item, i) =>
                      i === index
                        ? {
                            ...item,
                            reportScheduleId: id,
                            value:
                              s.schedules.find((r) => r.id === id)?.type || "",
                          }
                        : item,
                    ),
                  })
                }
              />
              {can(s, "reports") && (
                <Link
                  className="text-link"
                  href={moduleLink(
                    "reports",
                    {},
                    {
                      tab: "Report Schedules",
                      schedule: a.reportScheduleId || "",
                    },
                  )}
                >
                  Configure timing and format in Reports
                </Link>
              )}
            </>
          ) : a.type === "Generate operational report" ? (
            <Select
              label="Report type"
              value={a.value}
              options={REPORT_TYPES}
              placeholder="Choose a report type"
              onChange={(v) => updateAction(branch, index, v)}
            />
          ) : (
            <input
              className="input"
              aria-label="Action text"
              value={a.value}
              onChange={(e) => updateAction(branch, index, e.target.value)}
              placeholder={
                actionPlaceholders[a.type] || "Describe the workflow action"
              }
            />
          )}
        </div>
      ))}
      <Btn
        onClick={() =>
          patch({
            [branch]: [
              ...w[branch],
              { type: "Notify assigned employee", value: "" },
            ],
          })
        }
      >
        <Plus size={13} />
        Add action
      </Btn>
    </div>
  );
  const updateAction = (branch: "yes" | "no", index: number, value: string) =>
    patch({
      [branch]: w[branch].map((a, i) => (i === index ? { ...a, value } : a)),
    });
  return (
    <Modal
      open
      onClose={onClose}
      title={value.name ? "Configure workflow" : "Create workflow"}
      description="A simple trigger, condition, and action flow. Resolution still requires documented case findings."
      wide
    >
      <form
        className="form-stack"
        onSubmit={(e) => {
          e.preventDefault();
          if (commit({ type: "workflow.save", record: w }).ok) onClose();
        }}
      >
        <div className="form-grid">
          <Field label="Workflow name" required>
            <input
              className="input"
              value={w.name}
              placeholder="Enter workflow name"
              onChange={(e) => patch({ name: e.target.value })}
              required
            />
          </Field>
          <Field label="Description">
            <input
              className="input"
              value={w.description}
              placeholder="Describe what this workflow does"
              onChange={(e) => patch({ description: e.target.value })}
            />
          </Field>
        </div>
        <div className="workflow-canvas">
          <div className="workflow-node trigger-node">
            <span className="row">
              <Zap size={16} />
              <strong>When this happens</strong>
            </span>
            <Select
              value={w.trigger}
              onChange={(v) => patch({ trigger: v })}
              options={TRIGGERS}
              placeholder=""
            />
            {w.trigger === "Scheduled time reached" &&
              ![...w.yes, ...w.no].some(
                (a) => a.type === "Generate operational report",
              ) && (
                <Field label="Weekly schedule (Manila)">
                  <div className="row">
                    <Select
                      value={w.schedule.split(" ")[0] || "Monday"}
                      onChange={(v) =>
                        patch({
                          schedule:
                            v + " " + (w.schedule.split(" ")[1] || "08:00"),
                        })
                      }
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
                    <input
                      className="input"
                      aria-label="Workflow time"
                      type="time"
                      value={w.schedule.split(" ")[1] || "08:00"}
                      onChange={(e) =>
                        patch({
                          schedule:
                            (w.schedule.split(" ")[0] || "Monday") +
                            " " +
                            e.target.value,
                        })
                      }
                    />
                  </div>
                </Field>
              )}
          </div>
          <ArrowDown className="connector" size={22} />
          <div className="workflow-node condition-node">
            <span className="row">
              <GitBranch size={16} />
              <strong>Check this condition</strong>
            </span>
            <div className="form-grid">
              <Select
                value={w.field}
                onChange={(v) =>
                  patch({ field: v, value: v === "Department" ? "Any" : "" })
                }
                options={[
                  "Case category",
                  "Case priority",
                  "Case status",
                  "Department",
                  "Assigned agent",
                  "Case age",
                  "SLA status",
                  "Employee workload",
                  "Endorsement status",
                ]}
                placeholder=""
              />
              <Select
                value={w.operator}
                onChange={(v) => patch({ operator: v as Workflow["operator"] })}
                options={["equals", "greater than", "is"]}
                placeholder=""
              />
            </div>
            {values.length ? (
              <Select
                value={w.value}
                onChange={(v) => patch({ value: v })}
                options={values.map((v) => ({
                  value: v,
                  label:
                    s.departments.find((d) => d.id === v)?.name ||
                    s.employees.find((u) => u.id === v)?.name ||
                    v,
                }))}
                placeholder="Choose condition value"
              />
            ) : (
              <input
                className="input"
                type="number"
                aria-label="Condition value"
                value={w.value}
                placeholder={
                  w.field === "Case age" ? "e.g. 7 days" : "e.g. 80%"
                }
                onChange={(e) => patch({ value: e.target.value })}
              />
            )}
          </div>
          <div className="branch-connector" />
          <div className="workflow-branches">
            {actionFields("yes")}
            {actionFields("no")}
          </div>
        </div>
        <label className="checkbox-label">
          <input
            type="checkbox"
            checked={w.active}
            onChange={(e) => patch({ active: e.target.checked })}
          />
          Activate this workflow
        </label>
        <div className="modal-actions">
          <Btn onClick={onClose}>Cancel</Btn>
          <Btn variant="primary" type="submit">
            <Check size={14} />
            Save workflow
          </Btn>
        </div>
      </form>
    </Modal>
  );
}

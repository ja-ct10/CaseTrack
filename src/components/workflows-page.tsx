"use client";
import { useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Button } from "./ui/button";
import {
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
import type { Workflow } from "@/lib/types";
import { validateCondition } from "@/lib/workflow-definition";
import {
  Badge,
  Btn,
  DataTable,
  Field,
  Header,
  Metric,
  Modal,
  Panel,
  Select,
  Tabs,
  useConfirmation,
  type Col,
} from "./shared";
import { workflowStateConfirmation } from "./confirmation-actions";
export function WorkflowsPage() {
  const { state: s, commit, openCase } = useData();
  const { requestConfirmation } = useConfirmation();
  const params = useSearchParams();
  const router = useRouter();
  const [selectedTab, setTab] = useState(params.get("tab") || "Workflows");
  const [testing, setTesting] = useState("");
  const [testCase, setTestCase] = useState(
    () => s.cases.find((c) => c.status === "New")?.id || s.cases[0]?.id || "",
  );
  const [simulation, setSimulation] = useState(datetimeInput(iso()));
  const [testBefore, setTestBefore] = useState("");
  const editable = can(s, "workflows", "Edit");
  const creatable = can(s, "workflows", "Create");
  const deletable = can(s, "workflows", "Delete");
  const tab =
    selectedTab === "Execution Logs" ||
    (editable && selectedTab === "Testing & Simulation")
      ? selectedTab
      : "Workflows";
  const editHref = (id: string) =>
    "/workflows/" + encodeURIComponent(id) + "/edit";
  const columns: Col<Workflow>[] = [
    {
      key: "name",
      label: "Workflow",
      render: (w) => {
        const issue = validateCondition(s, w)[0];
        return (
          <div className="subject-cell">
            <strong>{w.name}</strong>
            <span>{w.description}</span>
            {issue && (
              <span className="field-error">
                Condition needs correction. {issue.message}
              </span>
            )}
          </div>
        );
      },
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
      render: (w) => (
        <div className="row">
          {editable && (
            <Button variant="ghost" className="ct-btn" asChild>
              <Link href={editHref(w.id)} aria-label={"Edit " + w.name}>
                <Settings2 size={14} />
              </Link>
            </Button>
          )}
          {creatable && (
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
              aria-label={"Duplicate " + w.name}
            >
              <Copy size={14} />
            </Btn>
          )}
          {editable && (
            <Btn
              variant="ghost"
              onClick={() =>
                requestConfirmation(
                  workflowStateConfirmation(w.name, !w.active, () =>
                    commit({
                      type: "workflow.save",
                      intent: w.active ? "pause" : "edit",
                      record: { ...w, active: !w.active },
                    }),
                  ),
                )
              }
            >
              {w.active ? "Pause" : "Activate"}
            </Btn>
          )}
          {deletable && (
            <Btn
              variant="ghost"
              onClick={() =>
                requestConfirmation({
                  title: "Delete workflow?",
                  description: `“${w.name}” will be permanently deleted. Its existing execution history will be retained.`,
                  confirmLabel: "Delete workflow",
                  variant: "destructive",
                  icon: Trash2,
                  onConfirm: () =>
                    commit(
                      { type: "workflow.delete", id: w.id },
                      { requirePersistence: true },
                    ),
                })
              }
              aria-label={"Delete " + w.name}
            >
              <Trash2 size={14} />
            </Btn>
          )}
        </div>
      ),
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
          creatable && (
            <Button className="ct-btn" asChild>
              <Link href="/workflows/new">
                <Plus size={15} />
                Create workflow
              </Link>
            </Button>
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
              onRow={
                editable
                  ? (w) => {
                      if (tab === "Testing & Simulation") {
                        setTestBefore("");
                        setTesting(w.id);
                      } else router.push(editHref(w.id));
                    }
                  : undefined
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
                  onClick={() =>
                    requestConfirmation({
                      title: "Run due workflows?",
                      description: `This simulates due workflows and report schedules as of ${dateTime(fromInput(simulation))} Manila time. It can change demo records, generate reports, and add execution logs.`,
                      confirmLabel: "Run due workflows",
                      variant: "warning",
                      onConfirm: () => {
                        const result = commit(
                          { type: "workflow.due", at: fromInput(simulation) },
                          { requirePersistence: true },
                        );
                        if (result.ok) setTab("Execution Logs");
                        return result;
                      },
                    })
                  }
                  disabled={!simulation}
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
      {editable && testing && (
        <Modal
          open
          onClose={() => setTesting("")}
          title="Run a workflow test"
          description="Choose a demo case to test the workflow and compare the results."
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
              disabled={!testCase}
              onClick={() =>
                requestConfirmation({
                  title: "Run workflow test?",
                  description: `Testing “${s.workflows.find((w) => w.id === testing)?.name}” can change ${testCase} and add records to the shared demo dataset.`,
                  confirmLabel: "Run test",
                  variant: "warning",
                  onConfirm: () => {
                    const before = {
                      case: s.cases.find((c) => c.id === testCase),
                      actions: s.actions.filter((a) => a.caseId === testCase)
                        .length,
                    };
                    const result = commit(
                      { type: "workflow.run", id: testing, caseId: testCase },
                      { requirePersistence: true },
                    );
                    if (result.ok)
                      setTestBefore(JSON.stringify(before, null, 2));
                    return result;
                  },
                })
              }
            >
              <Play size={14} />
              Run test
            </Btn>
          </div>
        </Modal>
      )}
    </>
  );
}

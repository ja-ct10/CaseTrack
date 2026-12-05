"use client";
import { useState } from "react";
import { ArrowDown, BookOpen, Lightbulb, Plus, Save } from "lucide-react";
import { useData } from "@/lib/store";
import { uid } from "@/lib/engine";
import { can, departmentName, employeeName } from "@/lib/selectors";
import { addDays, dateLabel, dateTime, iso, localDay } from "@/lib/dates";
import type { ProcessDoc, Improvement } from "@/lib/types";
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
} from "./shared";
export function ProcessesPage() {
  const { state: s } = useData();
  const [selected, setSelected] = useState<ProcessDoc | null>(null);
  const improvements = s.processes.flatMap((p) =>
    p.improvements.map((i) => ({ ...i, process: p.name, processId: p.id })),
  );
  return (
    <>
      <Header
        title="Process Documentation"
        description="Document today’s process, identify the gaps, and track meaningful improvements."
        actions={
          can(s, "processes", "Create") && (
            <Btn
              variant="primary"
              onClick={() =>
                setSelected({
                  id: uid("process"),
                  name: "",
                  departmentId: "d1",
                  ownerId: "u2",
                  description: "",
                  status: "Under Review",
                  reviewedAt: iso(),
                  asIs: [
                    "Customer concern received",
                    "Manual recording",
                    "Manual assignment",
                    "Manual follow-up",
                    "Case resolution",
                  ],
                  toBe: [
                    "Customer concern received",
                    "Centralized case recording",
                    "Workload-based assignment",
                    "Automated follow-up",
                    "Case resolution",
                  ],
                  documents: "",
                  manual: "",
                  problems: "",
                  redundant: "",
                  improvements: [],
                  revisions: [],
                })
              }
            >
              <Plus size={15} />
              Document process
            </Btn>
          )
        }
      />
      <div className="metric-grid five">
        <Metric
          label="Documented Processes"
          value={s.processes.length}
          icon={BookOpen}
        />
        <Metric
          label="Under Review"
          value={s.processes.filter((p) => p.status === "Under Review").length}
          tone="amber"
        />
        <Metric label="Identified Process Gaps" value={improvements.length} />
        <Metric
          label="Automation Opportunities"
          value={improvements.filter((i) => i.status !== "Implemented").length}
          icon={Lightbulb}
        />
        <Metric
          label="Implemented Improvements"
          value={improvements.filter((i) => i.status === "Implemented").length}
          tone="green"
        />
      </div>
      <Panel
        title="Process library"
        subtitle="Select a process to review its current and proposed workflow"
      >
        <DataTable
          data={s.processes}
          searchPlaceholder="Search processes…"
          columns={[
            {
              key: "name",
              label: "Process",
              render: (p) => (
                <div className="subject-cell">
                  <strong>{p.name}</strong>
                  <span>{p.description}</span>
                </div>
              ),
            },
            {
              key: "department",
              label: "Department",
              value: (p) => departmentName(s, p.departmentId),
            },
            {
              key: "owner",
              label: "Owner",
              value: (p) => employeeName(s, p.ownerId),
            },
            {
              key: "status",
              label: "Status",
              render: (p) => <Badge>{p.status}</Badge>,
            },
            {
              key: "reviewedAt",
              label: "Last review",
              render: (p) => dateLabel(p.reviewedAt),
            },
            { key: "gaps", label: "Gaps", value: (p) => p.improvements.length },
            {
              key: "potential",
              label: "Automation potential",
              value: (p) =>
                p.improvements.some((i) => i.status !== "Implemented")
                  ? "High"
                  : "Implemented",
              render: (p) => (
                <Badge tone="blue">
                  {p.improvements.some((i) => i.status !== "Implemented")
                    ? "High"
                    : "Implemented"}
                </Badge>
              ),
            },
          ]}
          onRow={(p) => setSelected(structuredClone(p))}
        />
      </Panel>
      <Panel
        title="Process improvement tracker"
        subtitle="Every identified gap has an owner and a next step"
      >
        <DataTable
          data={improvements}
          searchPlaceholder="Search process improvements…"
          columns={[
            { key: "gap", label: "Identified gap" },
            { key: "solution", label: "Proposed solution" },
            {
              key: "owner",
              label: "Owner",
              value: (i) => employeeName(s, i.ownerId),
            },
            {
              key: "priority",
              label: "Priority",
              render: (i) => <Badge>{i.priority}</Badge>,
            },
            {
              key: "dueAt",
              label: "Target date",
              render: (i) => dateLabel(i.dueAt),
            },
            {
              key: "status",
              label: "Status",
              render: (i) => <Badge>{i.status}</Badge>,
            },
          ]}
          onRow={(i) =>
            setSelected(
              structuredClone(s.processes.find((p) => p.id === i.processId)!),
            )
          }
        />
      </Panel>
      {selected && (
        <ProcessEditor value={selected} onClose={() => setSelected(null)} />
      )}
    </>
  );
}
function Flow({
  steps,
  title,
  tone,
}: {
  steps: string[];
  title: string;
  tone: string;
}) {
  return (
    <div className={"process-flow " + tone}>
      <h3>{title}</h3>
      {steps.map((step, i) => (
        <div className="flow-step" key={i}>
          <div>
            <span>{i + 1}</span>
            {step}
          </div>
          {i < steps.length - 1 && <ArrowDown size={15} />}
        </div>
      ))}
    </div>
  );
}
function ProcessEditor({
  value,
  onClose,
}: {
  value: ProcessDoc;
  onClose: () => void;
}) {
  const { state: s, commit } = useData();
  const [v, setV] = useState(value);
  const [tab, setTab] = useState("Overview");
  const editable = can(
    s,
    "processes",
    s.processes.some((p) => p.id === value.id) ? "Edit" : "Create",
  );
  const patch = (p: Partial<ProcessDoc>) => setV({ ...v, ...p });
  const patchImprovement = (id: string, p: Partial<Improvement>) =>
    patch({
      improvements: v.improvements.map((i) =>
        i.id === id ? { ...i, ...p } : i,
      ),
    });
  return (
    <Modal
      open
      onClose={onClose}
      title={v.name || "Document a business process"}
      description="Process overview, current workflow, proposed improvements, and review history."
      wide
    >
      <Tabs
        items={[
          "Overview",
          "AS-IS / TO-BE",
          "Improvements",
          "Revision History",
        ]}
        value={tab}
        onChange={setTab}
      />
      <div className="form-stack">
        {tab === "Overview" && (
          <>
            <Field label="Process name" required>
              <input
                className="input"
                value={v.name}
                placeholder="Enter process name"
                disabled={!editable}
                onChange={(e) => patch({ name: e.target.value })}
              />
            </Field>
            <div className="form-grid">
              <Field label="Department">
                <Select
                  value={v.departmentId}
                  onChange={(departmentId) => patch({ departmentId })}
                  options={s.departments.map((d) => ({
                    value: d.id,
                    label: d.name,
                  }))}
                  disabled={!editable}
                  placeholder=""
                />
              </Field>
              <Field label="Process owner">
                <Select
                  value={v.ownerId}
                  onChange={(ownerId) => patch({ ownerId })}
                  options={s.employees.map((u) => ({
                    value: u.id,
                    label: u.name,
                  }))}
                  disabled={!editable}
                  placeholder=""
                />
              </Field>
              <Field label="Review status">
                <Select
                  value={v.status}
                  onChange={(status) =>
                    patch({ status: status as ProcessDoc["status"] })
                  }
                  options={["Documented", "Under Review", "Improved"]}
                  disabled={!editable}
                  placeholder=""
                />
              </Field>
              <Field label="Required documents">
                <input
                  className="input"
                  value={v.documents}
                  placeholder="e.g. Request form, account statement"
                  disabled={!editable}
                  onChange={(e) => patch({ documents: e.target.value })}
                />
              </Field>
            </div>
            {(
              [
                [
                  "description",
                  "Process description",
                  "Describe the process and its purpose",
                ],
                [
                  "manual",
                  "Existing manual activities",
                  "Describe activities currently performed manually",
                ],
                [
                  "problems",
                  "Identified problems",
                  "Describe the problems in the current process",
                ],
                [
                  "redundant",
                  "Redundant activities",
                  "Describe duplicated or unnecessary activities",
                ],
              ] as const
            ).map(([key, label, placeholder]) => (
              <Field key={key} label={label}>
                <textarea
                  className="input"
                  rows={2}
                  value={v[key]}
                  placeholder={placeholder}
                  disabled={!editable}
                  onChange={(e) => patch({ [key]: e.target.value })}
                />
              </Field>
            ))}
          </>
        )}
        {tab === "AS-IS / TO-BE" && (
          <>
            <div className="two-col">
              <Flow
                steps={v.asIs}
                title="AS-IS · Current process"
                tone="amber"
              />
              <Flow
                steps={v.toBe}
                title="TO-BE · Proposed process"
                tone="blue"
              />
            </div>
            {editable && (
              <div className="form-grid">
                <Field label="Current steps (one per line)">
                  <textarea
                    className="input"
                    rows={7}
                    value={v.asIs.join("\n")}
                    placeholder="List current steps, one per line"
                    onChange={(e) =>
                      patch({ asIs: e.target.value.split("\n") })
                    }
                  />
                </Field>
                <Field label="Proposed steps (one per line)">
                  <textarea
                    className="input"
                    rows={7}
                    value={v.toBe.join("\n")}
                    placeholder="List proposed steps, one per line"
                    onChange={(e) =>
                      patch({ toBe: e.target.value.split("\n") })
                    }
                  />
                </Field>
              </div>
            )}
          </>
        )}
        {tab === "Improvements" && (
          <>
            {v.improvements.map((i) => (
              <div className="record-card form-stack" key={i.id}>
                <Field label="Identified gap">
                  <input
                    className="input"
                    value={i.gap}
                    placeholder="Describe the process gap"
                    disabled={!editable}
                    onChange={(e) =>
                      patchImprovement(i.id, { gap: e.target.value })
                    }
                  />
                </Field>
                <Field label="Proposed solution / automation opportunity">
                  <textarea
                    className="input"
                    value={i.solution}
                    placeholder="Describe the proposed solution or automation"
                    disabled={!editable}
                    onChange={(e) =>
                      patchImprovement(i.id, { solution: e.target.value })
                    }
                  />
                </Field>
                <div className="form-grid">
                  <Field label="Responsible employee">
                    <Select
                      value={i.ownerId}
                      onChange={(ownerId) =>
                        patchImprovement(i.id, { ownerId })
                      }
                      options={s.employees.map((u) => ({
                        value: u.id,
                        label: u.name,
                      }))}
                      disabled={!editable}
                      placeholder=""
                    />
                  </Field>
                  <Field label="Target completion">
                    <input
                      type="date"
                      className="input"
                      value={localDay(i.dueAt)}
                      disabled={!editable}
                      onChange={(e) =>
                        patchImprovement(i.id, {
                          dueAt: iso(e.target.value + "T17:00:00+08:00"),
                        })
                      }
                    />
                  </Field>
                  <Field label="Priority">
                    <Select
                      value={i.priority}
                      onChange={(priority) =>
                        patchImprovement(i.id, {
                          priority: priority as Improvement["priority"],
                        })
                      }
                      options={["Low", "Medium", "High", "Critical"]}
                      disabled={!editable}
                      placeholder=""
                    />
                  </Field>
                  <Field label="Implementation status">
                    <Select
                      value={i.status}
                      onChange={(status) =>
                        patchImprovement(i.id, {
                          status: status as Improvement["status"],
                        })
                      }
                      options={["Planned", "In Progress", "Implemented"]}
                      disabled={!editable}
                      placeholder=""
                    />
                  </Field>
                </div>
              </div>
            ))}
            {editable && (
              <Btn
                onClick={() =>
                  patch({
                    improvements: [
                      ...v.improvements,
                      {
                        id: uid("improvement"),
                        gap: "",
                        solution: "",
                        ownerId: v.ownerId,
                        priority: "Medium",
                        dueAt: addDays(iso(), 30),
                        status: "Planned",
                      },
                    ],
                  })
                }
              >
                <Plus size={14} />
                Add improvement
              </Btn>
            )}
          </>
        )}
        {tab === "Revision History" &&
          v.revisions.map((r, i) => (
            <div className="timeline-item" key={i}>
              <BookOpen size={16} />
              <div>
                <strong>{r.text}</strong>
                <p>
                  {employeeName(s, r.by)} · {dateTime(r.at)}
                </p>
              </div>
            </div>
          ))}
        <div className="modal-actions">
          <Btn onClick={onClose}>{editable ? "Cancel" : "Close"}</Btn>
          {editable && (
            <Btn
              variant="primary"
              disabled={!v.name.trim()}
              onClick={() => {
                if (
                  commit({
                    type: "process.save",
                    record: {
                      ...v,
                      reviewedAt: iso(),
                      revisions: [
                        {
                          at: iso(),
                          by: s.currentUserId,
                          text: "Process documentation and improvement review updated.",
                        },
                        ...v.revisions,
                      ],
                    },
                  }).ok
                )
                  onClose();
              }}
            >
              <Save size={14} />
              Save revision
            </Btn>
          )}
        </div>
      </div>
    </Modal>
  );
}

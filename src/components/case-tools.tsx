"use client";
import Image from "next/image";
import { useState, type ChangeEvent } from "react";
import { useForm, type FieldPathValue } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import {
  CalendarClock,
  Download,
  FileText,
  Plus,
  Send,
  UserRound,
  CheckCircle2,
  Pencil,
  Upload,
  Clock3,
  ArrowRight,
  RotateCcw,
} from "lucide-react";
import { toast } from "sonner";
import { useData } from "@/lib/store";
import { uid, TRANSITIONS } from "@/lib/engine";
import {
  can,
  currentUser,
  departmentName,
  employeeName,
  isActive,
  suggestedAgent,
  visibleCases,
} from "@/lib/selectors";
import {
  addDays,
  dateTime,
  datetimeInput,
  daysOld,
  fromInput,
  iso,
  slaDeadline,
  timeLeft,
} from "@/lib/dates";
import {
  PRIORITIES,
  type ActionItem,
  type CaseRecord,
  type Endorsement,
  type Resolution,
  type Status,
} from "@/lib/types";
import {
  Avatar,
  Badge,
  Btn,
  Empty,
  Field,
  Modal,
  Panel,
  Select,
  Tabs,
  useConfirmation,
} from "./shared";
import {
  caseAssignmentConfirmation,
  caseStatusConfirmation,
} from "./confirmation-actions";
import {
  useDraftNavigation,
  useUnsavedDraft,
} from "./workflow-builder/workflow-navigation";
const caseSchema = z.object({
  subject: z.string().trim().min(5, "Use at least five characters."),
  description: z
    .string()
    .trim()
    .min(10, "Describe the concern in at least ten characters."),
  firstName: z.string().trim().min(1, "First name is required."),
  lastName: z.string().trim().min(1, "Last name is required."),
  email: z.email("Enter a valid email."),
  phone: z
    .string()
    .regex(/^[+0-9 Xx()\-]{7,25}$/, "Enter a valid phone number."),
  category: z.string().min(1),
  source: z.string().min(1),
  priority: z.enum(PRIORITIES),
  agentId: z.string(),
  departmentId: z.string().min(1),
  receivedAt: z.string().min(1),
  dueAt: z.string(),
  notes: z.string(),
});
type CaseFields = z.infer<typeof caseSchema>;
export function CaseForm({
  record,
  onClose,
  demo = false,
}: {
  record?: CaseRecord;
  onClose: () => void;
  demo?: boolean;
}) {
  const { state: s, commit, openCase } = useData();
  const { requestConfirmation } = useConfirmation();
  const user = currentUser(s);
  const agent = user.role === "CCR Agent";
  const form = useForm<CaseFields>({
    resolver: zodResolver(caseSchema),
    defaultValues: {
      subject: demo
        ? "Billing adjustment requires review"
        : record?.subject || "",
      description: demo
        ? "The customer reports an unexpected charge on the latest statement and requests an account review."
        : record?.description || "",
      firstName: demo ? "Mika" : record?.firstName || "",
      lastName: demo ? "Villanueva" : record?.lastName || "",
      email: demo ? "mika.demo@example.com" : record?.email || "",
      phone: demo ? "09170001234" : record?.phone || "",
      category: demo ? "Billing Concern" : record?.category || s.categories[0],
      source: record?.source || "Email",
      priority: record?.priority || "Medium",
      agentId: agent ? user.id : record?.agentId || "",
      departmentId: agent
        ? user.departmentId
        : demo
          ? "d2"
          : record?.departmentId || "d1",
      receivedAt: datetimeInput(record?.receivedAt || iso()),
      dueAt: record ? datetimeInput(record.dueAt) : "",
      notes: "",
    },
  });
  const { dismiss, clearDraft } = useUnsavedDraft(
    form.formState.isDirty,
    record ? `case ${record.id}` : "the new case",
    () => form.reset(),
    record ? "case" : undefined,
  );
  const close = () => dismiss(onClose);
  const setField = <K extends keyof CaseFields>(
    name: K,
    value: FieldPathValue<CaseFields, K>,
  ) => form.setValue(name, value, { shouldDirty: true });
  const values = form.watch();
  const policy = s.policies.find(
    (p) =>
      p.enabled &&
      p.category === values.category &&
      p.priority === values.priority,
  );
  const eligible = s.employees.filter(
    (u) =>
      u.active &&
      u.role === "CCR Agent" &&
      u.departmentId === values.departmentId,
  );
  const suggestion = suggestedAgent(s, values.departmentId);
  const submit = form.handleSubmit((v) => {
    const input = {
      ...v,
      receivedAt:
        record && v.receivedAt === datetimeInput(record.receivedAt)
          ? record.receivedAt
          : fromInput(v.receivedAt),
      dueAt:
        record && v.dueAt === datetimeInput(record.dueAt)
          ? record.dueAt
          : fromInput(v.dueAt),
    };
    const reassigning =
      !!record &&
      (input.agentId !== record.agentId ||
        input.departmentId !== record.departmentId);
    const persist = () => {
      const result = record
        ? commit(
            { type: "case.edit", id: record.id, patch: input },
            { requirePersistence: reassigning },
          )
        : commit({ type: "case.create", input });
      if (result.ok) {
        clearDraft();
        onClose();
        if (result.id) openCase(result.id);
      }
      return result;
    };
    if (record && reassigning) {
      const assignee = s.employees.find((u) => u.id === input.agentId);
      requestConfirmation(
        caseAssignmentConfirmation(
          record.id,
          input.agentId !== record.agentId ? assignee?.name || "" : "",
          departmentName(s, input.departmentId),
          persist,
        ),
      );
    } else persist();
  });
  const input = (
    name: keyof CaseFields,
    options: React.InputHTMLAttributes<HTMLInputElement> = {},
  ) => <input className="input" {...form.register(name)} {...options} />;
  return (
    <Modal
      open
      onClose={close}
      title={record ? "Edit case" : "Create a new case"}
      description="Capture the concern once. All related modules update from this record."
      wide
    >
      <form onSubmit={submit} className="form-stack">
        <div className="form-grid">
          <Field
            label="Case subject"
            required
            error={form.formState.errors.subject?.message}
            className="span-2"
          >
            {input("subject", {
              placeholder: "Briefly describe the customer concern",
            })}
          </Field>
          <Field
            label="Description"
            required
            error={form.formState.errors.description?.message}
            className="span-2"
          >
            <textarea
              className="input"
              rows={3}
              placeholder="Describe the customer concern in detail"
              {...form.register("description")}
            />
          </Field>
          <Field
            label="Customer first name"
            required
            error={form.formState.errors.firstName?.message}
          >
            {input("firstName", { placeholder: "Enter first name" })}
          </Field>
          <Field
            label="Customer last name"
            required
            error={form.formState.errors.lastName?.message}
          >
            {input("lastName", { placeholder: "Enter last name" })}
          </Field>
          <Field
            label="Customer email"
            required
            error={form.formState.errors.email?.message}
          >
            {input("email", { type: "email", placeholder: "name@example.com" })}
          </Field>
          <Field
            label="Customer phone"
            required
            error={form.formState.errors.phone?.message}
          >
            {input("phone", { placeholder: "09171234567" })}
          </Field>
          <Field label="Category" required>
            <Select
              value={values.category}
              onChange={(v) => setField("category", v)}
              options={s.categories}
              placeholder=""
            />
          </Field>
          <Field label="Source" required>
            <Select
              value={values.source}
              onChange={(v) => setField("source", v)}
              options={s.sources}
              placeholder=""
            />
          </Field>
          <Field label="Priority" required>
            <Select
              value={values.priority}
              onChange={(v) =>
                setField("priority", v as CaseFields["priority"])
              }
              options={[...PRIORITIES]}
              placeholder=""
            />
          </Field>
          <Field label="Department" required>
            <Select
              value={values.departmentId}
              onChange={(v) => {
                setField("departmentId", v);
                setField("agentId", "");
              }}
              disabled={agent}
              options={s.departments.map((d) => ({
                value: d.id,
                label: d.name,
              }))}
              placeholder=""
            />
          </Field>
          <Field label="Assigned agent">
            <Select
              value={values.agentId}
              onChange={(v) => setField("agentId", v)}
              disabled={agent}
              options={eligible.map((u) => ({ value: u.id, label: u.name }))}
              placeholder="Automatic assignment / unassigned"
            />
            {suggestion && !agent && (
              <button
                className="text-link"
                type="button"
                onClick={() => setField("agentId", suggestion.id)}
              >
                Suggested: {suggestion.name}
              </button>
            )}
          </Field>
          <Field
            label="Date received"
            required
            error={form.formState.errors.receivedAt?.message}
          >
            {input("receivedAt", {
              type: "datetime-local",
              max: datetimeInput(iso()),
            })}
          </Field>
          <Field
            label="Resolution deadline"
            help="Leave blank to calculate from the matching SLA policy."
          >
            {input("dueAt", { type: "datetime-local", min: values.receivedAt })}
          </Field>
          <div className="form-note">
            {policy ? (
              <>
                <CalendarClock size={16} />
                <span>
                  SLA: {policy.days} {policy.mode} days.{" "}
                  {values.receivedAt
                    ? "Calculated deadline: " +
                      dateTime(
                        slaDeadline(
                          fromInput(values.receivedAt),
                          policy,
                          s.settings.workingDays,
                        ),
                      )
                    : ""}
                </span>
              </>
            ) : (
              <span>
                No applicable SLA. A seven-day operational deadline will be
                used, excluded from SLA compliance.
              </span>
            )}
          </div>
          <Field label="Internal notes" className="span-2">
            <textarea
              className="input"
              rows={2}
              placeholder="Add context for your team"
              {...form.register("notes")}
            />
          </Field>
        </div>
        <p className="muted text-xs">
          Upload supporting attachments in the case’s Files tab after saving
          (512 KiB/file).
        </p>
        <div className="modal-actions">
          <Btn onClick={close}>Cancel</Btn>
          <Btn
            type="submit"
            variant="primary"
            disabled={form.formState.isSubmitting}
          >
            {record ? "Save changes" : "Create case"}
            <ArrowRight size={14} />
          </Btn>
        </div>
      </form>
    </Modal>
  );
}
export function ActionForm({
  caseId,
  record,
  onClose,
}: {
  caseId?: string;
  record?: ActionItem;
  onClose: () => void;
}) {
  const { state: s, commit } = useData();
  const user = currentUser(s);
  const [initial] = useState<ActionItem>(
    () =>
      record || {
        id: uid("action"),
        caseId: caseId || visibleCases(s)[0]?.id || "",
        title: "",
        type: "Follow-up",
        agentId:
          user.role === "CCR Agent"
            ? user.id
            : s.cases.find((c) => c.id === caseId)?.agentId || "u3",
        departmentId:
          s.cases.find((c) => c.id === caseId)?.departmentId ||
          user.departmentId,
        priority: "Medium",
        dueAt: addDays(iso(), 1),
        status: "Pending",
        notes: "",
      },
  );
  const [value, set] = useState(initial);
  const { dismiss, clearDraft } = useUnsavedDraft(
    JSON.stringify(value) !== JSON.stringify(initial),
    record ? "the action item" : "the new action item",
    () => set(initial),
    caseId ? "case" : undefined,
  );
  const close = () => dismiss(onClose);
  const patch = (v: Partial<ActionItem>) => set({ ...value, ...v });
  return (
    <Modal
      open
      onClose={close}
      title={record ? "Edit action item" : "Schedule an action"}
      description="This action will appear in the shared Action Center."
    >
      <form
        className="form-stack"
        onSubmit={(e) => {
          e.preventDefault();
          if (commit({ type: "action.save", record: value }).ok) {
            clearDraft();
            onClose();
          }
        }}
      >
        <Field label="Related case" required>
          <Select
            value={value.caseId}
            onChange={(id) => {
              const c = s.cases.find((c) => c.id === id)!;
              patch({
                caseId: id,
                agentId: c.agentId || user.id,
                departmentId: c.departmentId,
              });
            }}
            options={visibleCases(s).map((c) => ({
              value: c.id,
              label: c.id + " · " + c.subject,
            }))}
            placeholder="Choose case"
            disabled={!!caseId}
          />
        </Field>
        <Field label="Action description" required>
          <input
            className="input"
            value={value.title}
            placeholder="Describe the action to complete"
            onChange={(e) => patch({ title: e.target.value })}
            required
          />
        </Field>
        <div className="form-grid">
          <Field label="Type">
            <Select
              value={value.type}
              onChange={(v) => patch({ type: v as ActionItem["type"] })}
              options={["Task", "Follow-up", "Escalation"]}
              placeholder=""
            />
          </Field>
          <Field label="Priority">
            <Select
              value={value.priority}
              onChange={(v) => patch({ priority: v as ActionItem["priority"] })}
              options={[...PRIORITIES]}
              placeholder=""
            />
          </Field>
        </div>
        <Field label="Responsible employee">
          <Select
            value={value.agentId}
            onChange={(v) =>
              patch({
                agentId: v,
                departmentId: s.employees.find((u) => u.id === v)!.departmentId,
              })
            }
            options={s.employees
              .filter((u) => u.role === "CCR Agent" && u.active)
              .map((u) => ({ value: u.id, label: u.name }))}
            disabled={user.role === "CCR Agent"}
            placeholder="Choose employee"
          />
        </Field>
        <Field label="Due date and time" required>
          <input
            type="datetime-local"
            className="input"
            value={datetimeInput(value.dueAt)}
            onChange={(e) => patch({ dueAt: fromInput(e.target.value) })}
            required
          />
        </Field>
        <Field label="Internal notes">
          <textarea
            className="input"
            value={value.notes}
            placeholder="Add context for your team"
            onChange={(e) => patch({ notes: e.target.value })}
          />
        </Field>
        <div className="modal-actions">
          <Btn onClick={close}>Cancel</Btn>
          <Btn variant="primary" type="submit">
            Save action
          </Btn>
        </div>
      </form>
    </Modal>
  );
}
export function EndorsementForm({
  caseId,
  record,
  onClose,
}: {
  caseId?: string;
  record?: Endorsement;
  onClose: () => void;
}) {
  const { state: s, commit } = useData();
  const user = currentUser(s);
  const partner = user.role === "Partner Office Staff";
  const [initial] = useState<Endorsement>(
    () =>
      record || {
        id: uid("END"),
        caseId:
          caseId ||
          visibleCases(s).find((c) => isActive(c.status) && c.status !== "New")
            ?.id ||
          "",
        officeId: "o1",
        endorsedBy: user.id,
        reason: "",
        createdAt: iso(),
        dueAt: addDays(iso(), 3),
        status: "Pending",
        response: "",
      },
  );
  const [value, set] = useState(initial);
  const { dismiss, clearDraft } = useUnsavedDraft(
    JSON.stringify(value) !== JSON.stringify(initial),
    record ? `endorsement ${record.id}` : "the new endorsement",
    () => set(initial),
    caseId ? "case" : undefined,
  );
  const close = () => dismiss(onClose);
  const patch = (v: Partial<Endorsement>) => set({ ...value, ...v });
  return (
    <Modal
      open
      onClose={close}
      title={record ? "Update endorsement" : "Endorse a case"}
      description="Keep partner coordination linked to the original case."
    >
      <form
        className="form-stack"
        onSubmit={(e) => {
          e.preventDefault();
          if (commit({ type: "endorsement.save", record: value }).ok) {
            clearDraft();
            onClose();
          }
        }}
      >
        <Field label="Related case" required>
          <Select
            value={value.caseId}
            onChange={(v) => patch({ caseId: v })}
            options={visibleCases(s)
              .filter(
                (c) =>
                  (isActive(c.status) && c.status !== "New") ||
                  c.id === record?.caseId,
              )
              .map((c) => ({ value: c.id, label: c.id + " · " + c.subject }))}
            placeholder="Choose case"
            disabled={!!caseId || !!record}
          />
        </Field>
        <Field label="Partner office" required>
          <Select
            value={value.officeId}
            onChange={(v) => patch({ officeId: v })}
            options={s.offices.map((o) => ({ value: o.id, label: o.name }))}
            disabled={partner}
            placeholder=""
          />
        </Field>
        <Field label="Endorsement reason" required>
          <textarea
            className="input"
            value={value.reason}
            placeholder="Explain why this case needs endorsement"
            onChange={(e) => patch({ reason: e.target.value })}
            disabled={partner}
            required
          />
        </Field>
        <Field label="Expected response" required>
          <input
            type="datetime-local"
            className="input"
            value={datetimeInput(value.dueAt)}
            onChange={(e) => patch({ dueAt: fromInput(e.target.value) })}
            disabled={partner}
            required
          />
        </Field>
        <Field label="Status">
          <Select
            value={value.status}
            onChange={(v) => patch({ status: v as Endorsement["status"] })}
            options={[
              "Pending",
              "Acknowledged",
              "In Progress",
              "Responded",
              "Completed",
            ]}
            placeholder=""
          />
        </Field>
        <Field
          label="Office response"
          required={["Responded", "Completed"].includes(value.status)}
        >
          <textarea
            className="input"
            value={value.response}
            onChange={(e) => patch({ response: e.target.value })}
            required={["Responded", "Completed"].includes(value.status)}
            placeholder="Record findings and recommended action"
          />
        </Field>
        <div className="modal-actions">
          <Btn onClick={close}>Cancel</Btn>
          <Btn variant="primary" type="submit">
            {record ? "Save endorsement" : "Create endorsement"}
          </Btn>
        </div>
      </form>
    </Modal>
  );
}
export function CaseDetails() {
  const { state: s, selectedCase } = useData();
  if (!can(s, "cases")) return null;
  const record = visibleCases(s).find((c) => c.id === selectedCase);
  if (!record) return null;
  return <CaseDetailsContent key={record.id} record={record} />;
}
const EMPTY_RESOLUTION: Resolution = {
  summary: "",
  rootCause: "",
  finalAction: "",
  closingNotes: "",
};
function CaseDetailsContent({ record: c }: { record: CaseRecord }) {
  const { state: s, now, commit, openCase } = useData();
  const { requestConfirmation } = useConfirmation();
  const { leave } = useDraftNavigation();
  const user = currentUser(s);
  const partner = user.role === "Partner Office Staff";
  const editable = can(s, "cases", "Edit") && !partner;
  const [tab, setTab] = useState("Overview");
  const [editing, setEditing] = useState(false);
  const [action, setAction] = useState(false);
  const [endorse, setEndorse] = useState<Endorsement | boolean>(false);
  const [note, setNote] = useState("");
  const [status, setStatus] = useState<Status | "">("");
  const [assignment, setAssignment] = useState<{
    agent: string;
    dept: string;
  } | null>(null);
  const { agent, dept } = assignment ?? {
    agent: c.agentId,
    dept: c.departmentId,
  };
  const assignmentChanged = agent !== c.agentId || dept !== c.departmentId;
  const [resolution, setResolution] = useState<Resolution>(
    c.resolution || EMPTY_RESOLUTION,
  );
  useUnsavedDraft(!!note, `the note for ${c.id}`, () => setNote(""), "case");
  const assignmentDraft = useUnsavedDraft(
    assignmentChanged,
    `the assignment for ${c.id}`,
    () => setAssignment(null),
    "case",
  );
  const resolutionDraft = useUnsavedDraft(
    JSON.stringify(resolution) !==
      JSON.stringify(c.resolution || EMPTY_RESOLUTION),
    `the resolution for ${c.id}`,
    () => setResolution(c.resolution || EMPTY_RESOLUTION),
    "case",
  );
  const requestTransition = (next: Status) => {
    requestConfirmation(
      caseStatusConfirmation(c.id, next, () => {
        const result = commit(
          {
            type: "case.transition",
            id: c.id,
            status: next,
            resolution: next === "Resolved" ? resolution : undefined,
          },
          { requirePersistence: true },
        );
        if (result.ok) {
          setStatus("");
          if (next === "Resolved") {
            resolutionDraft.clearDraft();
            setTab("Overview");
          }
        }
        return result;
      }),
    );
  };
  const files = s.files.filter((f) => f.caseId === c.id);
  const endorsements = s.endorsements.filter(
    (e) => e.caseId === c.id && (!partner || e.officeId === user.officeId),
  );
  const actions = s.actions.filter((a) => a.caseId === c.id);
  const upload = (e: ChangeEvent<HTMLInputElement>) => {
    for (const file of Array.from(e.target.files || [])) {
      if (file.size > 512 * 1024) {
        toast.error("Maximum attachment size is 512 KiB.");
        continue;
      }
      const reader = new FileReader();
      reader.onload = () =>
        commit({
          type: "file.add",
          record: {
            id: uid("file"),
            caseId: c.id,
            name: file.name,
            type: file.type,
            size: file.size,
            dataUrl: String(reader.result),
            createdAt: iso(),
          },
        });
      reader.readAsDataURL(file);
    }
    e.target.value = "";
  };
  return (
    <>
      <Modal
        open
        onClose={() => leave(() => openCase(null), "case")}
        title={c.id}
        description="Case workspace"
        side
      >
        <div className="case-detail-head">
          <div className="row">
            <Badge>{c.status}</Badge>
            <Badge>{c.priority}</Badge>
            {isActive(c.status) && c.dueAt < iso(now) && <Badge>Overdue</Badge>}
          </div>
          <h2>{c.subject}</h2>
          <div className="row muted">
            <Avatar name={c.firstName + " " + c.lastName} />
            <span>
              {c.firstName} {c.lastName}
            </span>
            <span>·</span>
            <span>{c.category}</span>
          </div>
        </div>
        <Tabs
          items={
            partner
              ? ["Overview", "Endorsements"]
              : [
                  "Overview",
                  "Activity",
                  ...(can(s, "actions") ? ["Action Items"] : []),
                  "Endorsements",
                  "Files",
                  "Resolution",
                ]
          }
          value={tab}
          onChange={setTab}
        />
        <div className="detail-body">
          {tab === "Overview" && (
            <>
              <p className="detail-description">{c.description}</p>
              <div className="detail-grid">
                {[
                  ["Department", departmentName(s, c.departmentId)],
                  ["Assigned agent", employeeName(s, c.agentId)],
                  ["Date received", dateTime(c.receivedAt)],
                  ["Case age", daysOld(c.receivedAt, now) + " days"],
                  ["Resolution deadline", dateTime(c.dueAt)],
                  [
                    "SLA countdown",
                    isActive(c.status)
                      ? timeLeft(c.dueAt, now)
                      : "Resolution recorded",
                  ],
                  [
                    "SLA policy",
                    c.sla
                      ? c.sla.days + " " + c.sla.mode + " days"
                      : "No applicable policy",
                  ],
                  ["Source", c.source],
                  ["Customer email", c.email],
                  ["Customer phone", c.phone],
                ].map(([k, v]) => (
                  <div key={k}>
                    <span>{k}</span>
                    <strong>{v}</strong>
                  </div>
                ))}
              </div>
              {editable && (
                <div className="detail-actions">
                  <Btn onClick={() => setEditing(true)}>
                    <Pencil size={14} />
                    Edit case
                  </Btn>
                  <Btn
                    onClick={() => setAction(true)}
                    disabled={!can(s, "actions", "Create")}
                  >
                    <CalendarClock size={14} />
                    Add follow-up
                  </Btn>
                  <Btn
                    onClick={() => setEndorse(true)}
                    disabled={
                      !isActive(c.status) ||
                      c.status === "New" ||
                      !can(s, "endorsements", "Create")
                    }
                  >
                    <Send size={14} />
                    Endorse
                  </Btn>
                </div>
              )}
              {can(s, "cases", "Assign") && (
                <Panel title="Assignment">
                  <div className="form-grid">
                    <Field label="Department">
                      <Select
                        value={dept}
                        onChange={(v) => setAssignment({ dept: v, agent: "" })}
                        options={s.departments.map((d) => ({
                          value: d.id,
                          label: d.name,
                        }))}
                        placeholder=""
                      />
                    </Field>
                    <Field label="Agent">
                      <Select
                        value={agent}
                        onChange={(agent) => setAssignment({ dept, agent })}
                        options={s.employees
                          .filter(
                            (u) =>
                              u.active &&
                              u.role === "CCR Agent" &&
                              u.departmentId === dept,
                          )
                          .map((u) => ({ value: u.id, label: u.name }))}
                        placeholder="Select agent"
                      />
                    </Field>
                  </div>
                  <div className="row mt">
                    <Btn
                      variant="primary"
                      disabled={
                        !agent || (!assignmentChanged && c.status !== "New")
                      }
                      onClick={() =>
                        requestConfirmation(
                          caseAssignmentConfirmation(
                            c.id,
                            employeeName(s, agent),
                            departmentName(s, dept),
                            () => {
                              const result = commit(
                                {
                                  type: "case.assign",
                                  id: c.id,
                                  agentId: agent,
                                  departmentId: dept,
                                },
                                { requirePersistence: true },
                              );
                              if (result.ok) {
                                assignmentDraft.clearDraft();
                                setAssignment(null);
                              }
                              return result;
                            },
                          ),
                        )
                      }
                    >
                      <UserRound size={14} />
                      Assign case
                    </Btn>
                    {suggestedAgent(s, dept) && (
                      <Btn
                        variant="ghost"
                        onClick={() =>
                          setAssignment({
                            dept,
                            agent: suggestedAgent(s, dept)!.id,
                          })
                        }
                      >
                        Use suggested agent
                      </Btn>
                    )}
                  </div>
                </Panel>
              )}
              {editable && (
                <Panel title="Move case forward">
                  <div className="row">
                    <Select
                      value={status}
                      onChange={(v) => setStatus(v as Status)}
                      options={TRANSITIONS[c.status]}
                      placeholder="Choose next status"
                    />
                    <Btn
                      variant="primary"
                      disabled={!status}
                      onClick={() => {
                        if (status === "Resolved") {
                          setTab("Resolution");
                        } else if (status === "Endorsed") {
                          setEndorse(true);
                        } else if (status) requestTransition(status);
                      }}
                    >
                      Update status
                    </Btn>
                  </div>
                  <p className="muted text-xs mt">
                    Closing a case completes its pending action items.
                  </p>
                </Panel>
              )}
            </>
          )}
          {tab === "Activity" && (
            <>
              <div className="timeline">
                {s.events
                  .filter((e) => e.caseId === c.id)
                  .sort((a, b) => b.at.localeCompare(a.at))
                  .map((e) => (
                    <div className="timeline-item" key={e.id}>
                      <span className="timeline-marker">
                        <Clock3 size={13} />
                      </span>
                      <div>
                        <strong>{e.text}</strong>
                        <p>
                          {employeeName(s, e.actorId)}{" "}
                          <span>· {dateTime(e.at)}</span>
                        </p>
                      </div>
                    </div>
                  ))}
              </div>
              {editable && (
                <form
                  className="form-stack sticky-note"
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (
                      commit({ type: "note.add", caseId: c.id, text: note }).ok
                    )
                      setNote("");
                  }}
                >
                  <Field label="Internal note">
                    <textarea
                      className="input"
                      value={note}
                      onChange={(e) => setNote(e.target.value)}
                      required
                      placeholder="Add context for your team"
                    />
                  </Field>
                  <Btn variant="primary" type="submit">
                    Add note
                  </Btn>
                </form>
              )}
            </>
          )}
          {tab === "Action Items" && (
            <>
              <div className="section-actions">
                <h3>Case actions ({actions.length})</h3>
                {can(s, "actions", "Create") && (
                  <Btn onClick={() => setAction(true)}>
                    <Plus size={14} />
                    Add action
                  </Btn>
                )}
              </div>
              {!actions.length ? (
                <Empty title="No actions scheduled" />
              ) : (
                actions.map((a) => (
                  <div className="record-card" key={a.id}>
                    <div className="row spread">
                      <strong>{a.title}</strong>
                      <Badge>{a.status}</Badge>
                    </div>
                    <p>
                      {employeeName(s, a.agentId)} · {dateTime(a.dueAt)}
                    </p>
                    <div className="row spread">
                      <Badge>{a.type}</Badge>
                      {a.status !== "Completed" &&
                        can(s, "actions", "Edit") && (
                          <Btn
                            onClick={() =>
                              commit({ type: "action.complete", id: a.id })
                            }
                          >
                            <CheckCircle2 size={14} />
                            Complete
                          </Btn>
                        )}
                    </div>
                  </div>
                ))
              )}
            </>
          )}
          {tab === "Endorsements" && (
            <>
              <div className="section-actions">
                <h3>Partner coordination</h3>
                {can(s, "endorsements", "Create") && isActive(c.status) && (
                  <Btn onClick={() => setEndorse(true)}>
                    <Plus size={14} />
                    Endorse case
                  </Btn>
                )}
              </div>
              {!endorsements.length ? (
                <Empty title="No endorsements" />
              ) : (
                endorsements.map((e) => (
                  <div className="record-card" key={e.id}>
                    <div className="row spread">
                      <strong>
                        {s.offices.find((o) => o.id === e.officeId)?.name}
                      </strong>
                      <Badge>{e.status}</Badge>
                    </div>
                    <p>{e.reason}</p>
                    <p className="muted">
                      Response expected {dateTime(e.dueAt)}
                    </p>
                    {e.response && <blockquote>{e.response}</blockquote>}
                    {can(s, "endorsements", "Edit") && (
                      <Btn onClick={() => setEndorse(e)}>
                        Record response / update
                      </Btn>
                    )}
                  </div>
                ))
              )}
            </>
          )}
          {tab === "Files" && (
            <>
              <div className="section-actions">
                <h3>Supporting files</h3>
                {editable && (
                  <label className="ct-btn upload-btn">
                    <Upload size={14} />
                    Upload
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/gif,image/webp,application/pdf,text/plain"
                      multiple
                      hidden
                      onChange={upload}
                    />
                  </label>
                )}
              </div>
              <p className="muted text-xs">
                512 KiB per file; 2 MiB total. Stored only in this browser.
              </p>
              {!files.length ? (
                <Empty
                  title="No attachments"
                  text="Upload supporting documents or images."
                />
              ) : (
                files.map((f) => (
                  <div className="record-card" key={f.id}>
                    <div className="row spread">
                      <span className="row">
                        <FileText size={18} />
                        <strong>{f.name}</strong>
                      </span>
                      <a
                        className="text-link row"
                        href={f.dataUrl}
                        download={f.name}
                      >
                        <Download size={14} />
                        Download
                      </a>
                    </div>
                    <p>
                      {(f.size / 1024).toFixed(1)} KiB · {dateTime(f.createdAt)}
                    </p>
                    {f.type.startsWith("image/") ? (
                      <Image
                        src={f.dataUrl}
                        alt={f.name}
                        width={600}
                        height={300}
                        unoptimized
                        className="attachment-preview"
                      />
                    ) : f.type === "application/pdf" ? (
                      <iframe
                        title={f.name}
                        src={f.dataUrl}
                        className="attachment-pdf"
                      />
                    ) : null}
                  </div>
                ))
              )}
            </>
          )}
          {tab === "Resolution" && (
            <form
              className="form-stack"
              onSubmit={(e) => {
                e.preventDefault();
                requestTransition("Resolved");
              }}
            >
              {c.resolvedAt && (
                <div className="notice-strip green">
                  <CheckCircle2 size={16} />
                  Resolution recorded {dateTime(c.resolvedAt)}
                </div>
              )}
              {(
                [
                  [
                    "summary",
                    "Resolution summary",
                    "Summarize how the case was resolved",
                  ],
                  ["rootCause", "Root cause", "Describe the root cause"],
                  [
                    "finalAction",
                    "Final action taken",
                    "Describe the final action taken",
                  ],
                  ["closingNotes", "Closing notes", "Add closing notes"],
                ] as const
              ).map(([key, label, placeholder]) => (
                <Field
                  key={key}
                  label={label}
                  required={key !== "closingNotes"}
                >
                  <textarea
                    className="input"
                    rows={key === "summary" ? 3 : 2}
                    value={resolution[key]}
                    placeholder={placeholder}
                    onChange={(e) =>
                      setResolution({ ...resolution, [key]: e.target.value })
                    }
                    disabled={
                      !editable || !TRANSITIONS[c.status].includes("Resolved")
                    }
                    required={key !== "closingNotes"}
                  />
                </Field>
              ))}
              {editable && TRANSITIONS[c.status].includes("Resolved") && (
                <Btn type="submit" variant="primary">
                  <CheckCircle2 size={15} />
                  Record resolution
                </Btn>
              )}
              {editable && ["Resolved", "Closed"].includes(c.status) && (
                <div className="row">
                  {c.status === "Resolved" && (
                    <Btn
                      variant="primary"
                      onClick={() => requestTransition("Closed")}
                    >
                      Close case
                    </Btn>
                  )}
                  <Btn onClick={() => requestTransition("Reopened")}>
                    <RotateCcw size={14} />
                    Reopen case
                  </Btn>
                </div>
              )}
            </form>
          )}
        </div>
      </Modal>
      {editing && <CaseForm record={c} onClose={() => setEditing(false)} />}
      {action && <ActionForm caseId={c.id} onClose={() => setAction(false)} />}
      {endorse && (
        <EndorsementForm
          caseId={c.id}
          record={typeof endorse === "object" ? endorse : undefined}
          onClose={() => setEndorse(false)}
        />
      )}
    </>
  );
}

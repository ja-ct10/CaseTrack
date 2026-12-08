import {
  conditionField,
  parseConditionNumber,
  resolvedConditionOperator,
  validateCondition,
  validateWorkflow,
} from "./workflow-definition";
import type {
  AppState,
  CaseRecord,
  CaseInput,
  Status,
  Module,
  Permission,
  ActionItem,
  Endorsement,
  Resolution,
  Workflow,
  Employee,
  ProcessDoc,
  ReportSchedule,
  Scenario,
  Settings,
  SlaPolicy,
  Office,
  Attachment,
  ReportConfig,
  Report,
} from "./types";
import { STATUSES, PERMISSIONS, ROLES, MODULES } from "./types";
import { normalizeReportSchedules, scheduleOccurrence } from "./scheduling";
import {
  DAY,
  addDays,
  daysOld,
  iso,
  localDay,
  slaDeadline,
  validRange,
} from "./dates";
import {
  can,
  currentUser,
  isActive,
  isCaseStatusEvent,
  reportData,
  suggestedAgent,
  visibleCases,
  workload,
} from "./selectors";
export const uid = (prefix = "id") => prefix + "-" + crypto.randomUUID();
export const TRANSITIONS: Record<Status, Status[]> = {
  New: ["Assigned"],
  Assigned: ["In Progress"],
  "In Progress": ["Pending", "Endorsed", "Resolved"],
  Pending: ["In Progress", "Endorsed", "Resolved"],
  Endorsed: ["In Progress", "Pending", "Resolved"],
  Resolved: ["Closed", "Reopened"],
  Closed: ["Reopened"],
  Reopened: ["In Progress", "Pending", "Endorsed", "Resolved"],
};
export type Command =
  | { type: "case.create"; input: CaseInput }
  | { type: "case.edit"; id: string; patch: Partial<CaseInput> }
  | {
      type: "case.transition";
      id: string;
      status: Status;
      resolution?: Resolution;
    }
  | { type: "case.assign"; id: string; agentId: string; departmentId: string }
  | {
      type: "case.bulk";
      ids: string[];
      status?: Status;
      agentId?: string;
      departmentId?: string;
    }
  | { type: "note.add"; caseId: string; text: string }
  | { type: "action.save"; record: ActionItem }
  | { type: "action.complete"; id: string }
  | {
      type: "action.escalate";
      source: "case" | "endorsement";
      sourceId: string;
    }
  | { type: "endorsement.save"; record: Endorsement }
  | { type: "file.add"; record: Attachment }
  | { type: "workflow.save"; record: Workflow; intent?: "edit" | "pause" }
  | { type: "workflow.delete"; id: string }
  | { type: "workflow.run"; id: string; caseId: string; at?: string }
  | { type: "workflow.due"; at: string }
  | {
      type: "employee.update";
      id: string;
      patch: Pick<Employee, "availability" | "capacity" | "schedule">;
    }
  | { type: "user.save"; record: Employee }
  | { type: "profile.update"; name: string; email: string }
  | { type: "process.save"; record: ProcessDoc }
  | { type: "schedule.save"; record: ReportSchedule }
  | { type: "scenario.save"; record: Scenario }
  | { type: "settings.save"; record: Settings }
  | { type: "policy.save"; record: SlaPolicy }
  | { type: "office.save"; record: Office }
  | { type: "department.save"; record: AppState["departments"][number] }
  | { type: "catalog.save"; key: "categories" | "sources"; values: string[] }
  | { type: "permissions.save"; permissions: AppState["permissions"] }
  | { type: "report.generate"; config: ReportConfig; format: Report["format"] }
  | { type: "notice.read"; id?: string }
  | { type: "user.switch"; id: string }
  | { type: "theme"; theme: "light" | "dark" };
function requirePermission(
  s: AppState,
  module: Module,
  permission: Permission = "Edit",
) {
  if (!can(s, module) || !can(s, module, permission))
    throw new Error("Your demo role does not have permission for this action.");
}
function accessible(s: AppState, id: string) {
  const c = visibleCases(s).find((c) => c.id === id);
  if (!c) throw new Error("This case is not available to your demo role.");
  return c;
}
function event(
  s: AppState,
  c: CaseRecord,
  kind: string,
  text: string,
  at: string,
  previousStatus?: Status,
) {
  s.events.push({
    id: uid("event"),
    caseId: c.id,
    at,
    actorId: s.currentUserId,
    kind,
    text,
    previousStatus,
    snapshot: {
      status: c.status,
      agentId: c.agentId,
      departmentId: c.departmentId,
      priority: c.priority,
    },
  });
}
function notice(
  s: AppState,
  title: string,
  text: string,
  at: string,
  caseId?: string,
  userId?: string,
  category = "Workflows",
  module?: Module,
  sourceKey?: string,
) {
  if (s.settings.notifications[category] === false) return;
  if (sourceKey && s.notices.some((n) => n.sourceKey === sourceKey)) return;
  s.notices.unshift({
    id: uid("notice"),
    userId: userId || s.currentUserId,
    title,
    text,
    at,
    caseId,
    module,
    read: false,
    category,
    sourceKey,
  });
}
function validateCase(s: AppState, input: CaseInput, now: string) {
  if (
    !input.subject.trim() ||
    !input.firstName.trim() ||
    !input.lastName.trim() ||
    !input.description.trim()
  )
    throw new Error("Complete the required case information.");
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.email))
    throw new Error("Enter a valid customer email.");
  if (
    !["Low", "Medium", "High", "Critical"].includes(input.priority) ||
    !s.sources.includes(input.source)
  )
    throw new Error("Choose a valid priority and source.");
  if (
    !s.departments.some((d) => d.id === input.departmentId) ||
    !s.categories.includes(input.category)
  )
    throw new Error("Select a valid department and category.");
  if (
    !input.receivedAt ||
    !Number.isFinite(Date.parse(input.receivedAt)) ||
    input.receivedAt > now
  )
    throw new Error("Date received must not be in the future.");
  if (
    input.dueAt &&
    (!Number.isFinite(Date.parse(input.dueAt)) ||
      input.dueAt < input.receivedAt)
  )
    throw new Error("Deadline must be after the date received.");
  if (input.agentId) {
    const u = s.employees.find(
      (u) => u.id === input.agentId && u.active && u.role === "CCR Agent",
    );
    if (!u || u.departmentId !== input.departmentId)
      throw new Error("Choose an active agent in the assigned department.");
  }
}
function assign(
  s: AppState,
  c: CaseRecord,
  agentId: string,
  departmentId: string,
  at: string,
) {
  const u = s.employees.find(
    (u) =>
      u.id === agentId &&
      u.active &&
      u.role === "CCR Agent" &&
      u.departmentId === departmentId,
  );
  if (!u)
    throw new Error("Select an active agent in the responsible department.");
  const previousStatus = c.status;
  c.agentId = agentId;
  c.departmentId = departmentId;
  if (c.status === "New") c.status = "Assigned";
  s.actions
    .filter((a) => a.caseId === c.id && a.status === "Pending")
    .forEach((a) => {
      a.agentId = agentId;
      a.departmentId = departmentId;
    });
  event(s, c, "assigned", "Assigned to " + u.name, at, previousStatus);
  notice(s, "Case assigned", c.subject, at, c.id, u.id, "Assignments");
}
function transition(
  s: AppState,
  c: CaseRecord,
  status: Status,
  resolution: Resolution | undefined,
  at: string,
) {
  if (!TRANSITIONS[c.status].includes(status))
    throw new Error(`Cannot move ${c.status} to ${status}.`);
  if (status === "Assigned" && !c.agentId)
    throw new Error("Assign an agent first.");
  if (
    status === "Endorsed" &&
    !s.endorsements.some(
      (e) => e.caseId === c.id && !["Completed"].includes(e.status),
    )
  )
    throw new Error("Create a linked endorsement first.");
  if (status === "Resolved") {
    if (
      !resolution?.summary.trim() ||
      !resolution.rootCause.trim() ||
      !resolution.finalAction.trim()
    )
      throw new Error(
        "Enter a resolution summary, root cause, and final action.",
      );
    c.resolution = resolution;
    c.resolvedAt = at;
  }
  if (status === "Closed") {
    c.closedAt = at;
    s.actions
      .filter((a) => a.caseId === c.id && a.status === "Pending")
      .forEach((a) => {
        a.status = "Completed";
        a.completedAt = at;
      });
  }
  if (status === "Reopened") {
    c.closedAt = undefined;
  }
  c.status = status;
  event(
    s,
    c,
    status === "Resolved"
      ? "resolved"
      : status === "Closed"
        ? "closed"
        : status === "Reopened"
          ? "reopened"
          : "status",
    "Status changed to " + status,
    at,
  );
}
function save<T extends { id: string }>(list: T[], record: T) {
  const index = list.findIndex((x) => x.id === record.id);
  if (index < 0) list.unshift(record);
  else list[index] = record;
}
function generateReport(
  s: AppState,
  config: ReportConfig,
  format: Report["format"],
  at: string,
) {
  if (!config.name.trim() || !validRange(config.from, config.to))
    throw new Error("Choose a report name and valid date range.");
  const data = reportData(s, config, Date.parse(at));
  const report: Report = {
    id: uid("report"),
    config,
    format,
    at,
    by: s.currentUserId,
    status: "Ready",
    ...data,
  };
  s.reports.unshift(report);
  notice(
    s,
    "Report generated",
    config.name,
    at,
    undefined,
    undefined,
    "Reports",
    "reports",
  );
  return report.id;
}
function runScheduledReport(
  s: AppState,
  schedule: ReportSchedule,
  time: string,
) {
  if (!schedule.active) return;
  const occurrence = scheduleOccurrence(schedule, time);
  if (
    s.executions.some(
      (e) =>
        e.key === occurrence.key ||
        e.key === schedule.id + "-" + occurrence.day,
    )
  )
    return;
  const legacyRun = s.executions.some(
    (e) =>
      e.result === "Success" &&
      s.workflows.some(
        (w) =>
          [...w.yes, ...w.no].some((a) => a.reportScheduleId === schedule.id) &&
          e.key === w.id + "-" + occurrence.day,
      ),
  );
  if (!legacyRun)
    generateReport(
      s,
      {
        name: schedule.name,
        type: schedule.type,
        from: occurrence.from,
        to: occurrence.to,
        departmentId: "",
        agentId: "",
        category: "",
        status: "",
        priority: "",
        columns: [],
        charts: true,
      },
      schedule.format,
      occurrence.at,
    );
  s.executions.unshift({
    id: uid("execution"),
    workflowId: schedule.id,
    caseId: "",
    at: time,
    trigger: "Report schedule",
    result: legacyRun ? "Skipped" : "Success",
    details: legacyRun
      ? "This occurrence was already generated by its legacy workflow."
      : "Report generated locally; no email was sent.",
    key: occurrence.key,
    simulated: true,
  });
}
function condition(
  s: AppState,
  w: Workflow,
  c: CaseRecord,
  at: string,
  endorsementId?: string,
) {
  const operator = resolvedConditionOperator(w);
  const config = conditionField(w.field);
  if (config?.kind === "number") {
    const target = parseConditionNumber(config, w.value);
    if (target === undefined) return false;

    let actual = daysOld(c.receivedAt, new Date(at).getTime());
    if (w.field === "Employee workload") {
      const employee = s.employees.find((u) => u.id === c.agentId);
      actual = 0;
      if (employee?.capacity) {
        const { load, active } = workload(s, employee);
        // Keep the original arithmetic for stored operators. Multiplying first
        // makes exact thresholds such as 29 active cases per 100 compare as 29%.
        const legacy =
          w.operator === "greater than" ||
          w.operator === "equals" ||
          w.operator === "is";
        actual = legacy ? load : (active * 100) / employee.capacity;
      }
    }

    switch (operator) {
      case "num_eq":
        return actual === target;
      case "gt":
        return actual > target;
      case "lt":
        return actual < target;
      case "gte":
        return actual >= target;
      case "lte":
        return actual <= target;
      default:
        return false;
    }
  }

  const values: Record<string, string> = {
    "Case category": c.category,
    "Case priority": c.priority,
    "Case status": c.status,
    Department: c.departmentId,
    "Assigned department": c.departmentId,
    "Assigned agent": c.agentId,
    "SLA status": !c.sla
      ? "No policy"
      : isActive(c.status) && c.dueAt < at
        ? "Overdue"
        : "Within SLA",
    "Endorsement status":
      s.endorsements.find(
        (e) => e.caseId === c.id && (!endorsementId || e.id === endorsementId),
      )?.status || "None",
  };
  let matches = values[w.field] === w.value;
  if (
    w.value === "Any" &&
    ["Department", "Assigned department"].includes(w.field)
  )
    matches = true;
  if (w.value === "Unresolved" && w.field === "Case status")
    matches = isActive(c.status);
  return operator === "neq" ? !matches : matches;
}
function executeWorkflow(
  s: AppState,
  w: Workflow,
  c: CaseRecord | undefined,
  at: string,
  trigger: string,
  key: string,
  simulated: boolean,
  effectKey = key,
  endorsementId?: string,
) {
  if (s.executions.some((e) => e.key === key)) return;
  let result: "Success" | "Failed" | "Skipped" = "Success",
    details = "";
  const backup = structuredClone(s);
  try {
    const conditionIssue = c && validateCondition(s, w)[0];
    const actions = conditionIssue
      ? []
      : c && !condition(s, w, c, at, endorsementId)
        ? w.no
        : w.yes;
    if (!actions.length) {
      result = "Skipped";
      details = conditionIssue
        ? "Condition needs correction. " + conditionIssue.message
        : "The selected branch has no actions.";
    }
    for (const a of actions) {
      if (a.type === "Generate operational report") {
        if (a.reportScheduleId) {
          const schedule = s.schedules.find((r) => r.id === a.reportScheduleId);
          if (!schedule)
            throw new Error("Choose an existing report schedule in Reports.");
          runScheduledReport(s, schedule, at);
          details +=
            (details ? " · " : "") + "Report schedule: " + schedule.name;
          continue;
        }
        const monday = localDay(
          new Date(at).getTime() -
            ((new Date(localDay(at) + "T12:00:00+08:00").getUTCDay() + 6) % 7) *
              DAY,
        );
        generateReport(
          s,
          {
            name: w.name + " · " + localDay(at),
            type: a.value || "Weekly Performance Report",
            from: localDay(
              new Date(monday + "T12:00:00+08:00").getTime() - 7 * DAY,
            ),
            to: localDay(new Date(monday + "T12:00:00+08:00").getTime() - DAY),
            departmentId: "",
            agentId: "",
            category: "",
            status: "",
            priority: "",
            columns: [],
            charts: true,
          },
          "CSV",
          at,
        );
      } else {
        if (!c) throw new Error("Select a case for this action.");
        if (a.type === "Assign case to agent") {
          if (!c.agentId || a.value !== "Suggested agent") {
            const u =
              a.value === "Suggested agent"
                ? suggestedAgent(s, c.departmentId)
                : s.employees.find((u) => u.id === a.value);
            if (!u)
              throw new Error("No eligible employee has available capacity.");
            assign(s, c, u.id, u.departmentId, at);
          }
        }
        if (a.type === "Change case priority") {
          if (!["Low", "Medium", "High", "Critical"].includes(a.value))
            throw new Error("Configure a valid priority.");
          c.priority = a.value as CaseRecord["priority"];
          event(
            s,
            c,
            "priority",
            "Workflow changed priority to " + a.value,
            at,
          );
        }
        if (a.type === "Update case status") {
          if (!STATUSES.includes(a.value as Status))
            throw new Error("Configure a valid status.");
          transition(s, c, a.value as Status, undefined, at);
        }
        if (
          ["Create action item", "Create follow-up", "Escalate case"].includes(
            a.type,
          )
        ) {
          const sourceKey =
            "workflow:" + effectKey + ":" + a.type + ":" + a.value;
          if (!s.actions.some((item) => item.sourceKey === sourceKey))
            s.actions.unshift({
              id: uid("action"),
              caseId: c.id,
              title: a.value || a.type,
              type:
                a.type === "Create follow-up"
                  ? "Follow-up"
                  : a.type === "Escalate case"
                    ? "Escalation"
                    : "Task",
              agentId: c.agentId,
              departmentId: c.departmentId,
              priority: c.priority,
              dueAt: addDays(at, 1),
              status: "Pending",
              notes: "Created by " + w.name,
              sourceKey,
            });
        }
        if (a.type.startsWith("Notify") || a.type === "Escalate case") {
          const recipient =
            a.type === "Notify assigned employee"
              ? c.agentId
              : s.employees.find((u) => u.role === "CCR Supervisor")?.id;
          notice(
            s,
            a.type,
            a.value || c.subject,
            at,
            c.id,
            recipient,
            "Workflows",
            undefined,
            "workflow:" +
              effectKey +
              ":" +
              a.type +
              ":" +
              recipient +
              ":" +
              a.value,
          );
        }
      }
      details += (details ? " · " : "") + a.type;
    }
  } catch (error) {
    Object.assign(s, backup);
    result = "Failed";
    details =
      error instanceof Error ? error.message : "Workflow execution failed";
  }
  s.executions.unshift({
    id: uid("execution"),
    workflowId: w.id,
    caseId: c?.id || "",
    at,
    trigger,
    result,
    details,
    key,
    simulated,
  });
  notice(
    s,
    "Workflow " + result.toLowerCase(),
    w.name + ": " + details,
    at,
    c?.id,
  );
}
function runEvent(
  s: AppState,
  trigger: string,
  caseId: string,
  at: string,
  eventStart = s.events.length,
  endorsementId?: string,
) {
  const triggerFor = (kind: string) =>
    kind === "assigned"
      ? "Case assigned"
      : kind === "priority"
        ? "Case priority changed"
        : isCaseStatusEvent(kind)
          ? "Case status changed"
          : "";
  const queue = [
    trigger,
    ...s.events
      .slice(eventStart)
      .filter((e) => e.caseId === caseId)
      .map((e) => triggerFor(e.kind))
      .filter(Boolean),
  ];
  const visited = new Set<string>();
  while (queue.length) {
    const next = queue.shift()!;
    for (const w of s.workflows.filter((w) => w.active && w.trigger === next)) {
      const key = w.id + "-" + caseId + "-" + next;
      if (visited.has(key)) continue;
      visited.add(key);
      const before = s.events.length;
      executeWorkflow(
        s,
        w,
        s.cases.find((c) => c.id === caseId),
        at,
        next,
        "event:" +
          w.id +
          ":" +
          next +
          ":" +
          (s.events.slice(eventStart).find((e) => e.caseId === caseId)?.id ||
            at),
        false,
        "case-event:" +
          next +
          ":" +
          (s.events.slice(eventStart).find((e) => e.caseId === caseId)?.id ||
            at),
        endorsementId,
      );
      queue.push(
        ...s.events
          .slice(before)
          .filter((e) => e.caseId === caseId)
          .map((e) => triggerFor(e.kind))
          .filter(Boolean),
      );
    }
  }
}
export function applyCommand(
  original: AppState,
  command: Command,
  now = Date.now(),
): { state: AppState; id?: string } {
  const s = normalizeReportSchedules(structuredClone(original));
  const at = iso(now);
  let id: string | undefined;
  let trigger = "";
  let caseId = "";
  let endorsementId: string | undefined;
  const actor = currentUser(s);
  switch (command.type) {
    case "theme":
      s.theme = command.theme;
      break;
    case "user.switch":
      if (!s.employees.some((u) => u.id === command.id && u.active))
        throw new Error("Choose an active demo identity.");
      s.currentUserId = command.id;
      break;
    case "notice.read":
      s.notices
        .filter(
          (n) => n.userId === actor.id && (!command.id || n.id === command.id),
        )
        .forEach((n) => (n.read = true));
      break;
    case "case.create": {
      requirePermission(s, "cases", "Create");
      const input = { ...command.input };
      if (actor.role === "CCR Agent") {
        input.agentId = actor.id;
        input.departmentId = actor.departmentId;
      } else if (input.agentId) requirePermission(s, "cases", "Assign");
      validateCase(s, input, at);
      const year = localDay(at).slice(0, 4);
      const seq =
        Math.max(
          0,
          ...s.cases
            .filter((c) => c.id.startsWith("CCR-" + year + "-"))
            .map((c) => Number(c.id.split("-").at(-1))),
        ) + 1;
      id = `CCR-${year}-${String(seq).padStart(4, "0")}`;
      const sla =
        s.policies.find(
          (p) =>
            p.enabled &&
            p.category === input.category &&
            p.priority === input.priority,
        ) || null;
      const c: CaseRecord = {
        ...input,
        id,
        status: "New",
        agentId: "",
        sla: sla ? { ...sla } : null,
        dueAt:
          input.dueAt ||
          (sla
            ? slaDeadline(input.receivedAt, sla, s.settings.workingDays)
            : addDays(input.receivedAt, 7)),
        createdBy: actor.id,
      };
      s.cases.unshift(c);
      event(s, c, "created", "Case received via " + c.source, at);
      if (input.agentId) assign(s, c, input.agentId, input.departmentId, at);
      if (input.notes) event(s, c, "note", input.notes, at);
      trigger = "New case received";
      caseId = id;
      break;
    }
    case "case.edit": {
      requirePermission(s, "cases");
      const c = accessible(s, command.id);
      if (actor.role === "Partner Office Staff")
        throw new Error("Partner staff can update endorsements only.");
      const patch = { ...command.patch };
      if (
        (patch.agentId !== undefined && patch.agentId !== c.agentId) ||
        (patch.departmentId !== undefined &&
          patch.departmentId !== c.departmentId)
      )
        requirePermission(s, "cases", "Assign");
      if (c.agentId && patch.agentId === "")
        throw new Error(
          "Reassign an owner instead of clearing an assigned case.",
        );
      if (
        actor.role === "CCR Agent" &&
        ((patch.agentId && patch.agentId !== actor.id) ||
          (patch.departmentId && patch.departmentId !== actor.departmentId))
      )
        throw new Error("Only supervisors can reassign cases.");
      validateCase(s, { ...c, ...patch }, at);
      const priorityChanged = patch.priority && patch.priority !== c.priority;
      const assignChanged = patch.agentId && patch.agentId !== c.agentId;
      if (patch.dueAt === "")
        patch.dueAt = c.sla
          ? slaDeadline(
              patch.receivedAt || c.receivedAt,
              c.sla,
              s.settings.workingDays,
            )
          : addDays(patch.receivedAt || c.receivedAt, 7);
      Object.assign(c, patch);
      if (assignChanged) assign(s, c, c.agentId, c.departmentId, at);
      event(s, c, "edited", "Case information updated", at);
      if (patch.notes?.trim()) event(s, c, "note", patch.notes.trim(), at);
      if (priorityChanged) trigger = "Case priority changed";
      caseId = c.id;
      break;
    }
    case "case.assign": {
      requirePermission(s, "cases", "Assign");
      const c = accessible(s, command.id);
      if (
        c.agentId === command.agentId &&
        c.departmentId === command.departmentId &&
        c.status !== "New"
      )
        break;
      assign(s, c, command.agentId, command.departmentId, at);
      trigger = "Case assigned";
      caseId = c.id;
      break;
    }
    case "case.transition": {
      requirePermission(s, "cases");
      if (actor.role === "Partner Office Staff")
        throw new Error("Partner staff can update endorsements only.");
      const c = accessible(s, command.id);
      transition(s, c, command.status, command.resolution, at);
      trigger = "Case status changed";
      caseId = c.id;
      break;
    }
    case "case.bulk": {
      if (!command.ids.length) throw new Error("Select at least one case.");
      for (const cid of command.ids) {
        const c = accessible(s, cid);
        if (command.agentId) {
          requirePermission(s, "cases", "Assign");
          assign(
            s,
            c,
            command.agentId,
            command.departmentId || c.departmentId,
            at,
          );
        }
        if (command.status) {
          requirePermission(s, "cases");
          if (actor.role === "Partner Office Staff")
            throw new Error("Case updates are unavailable.");
          transition(s, c, command.status, undefined, at);
        }
      }
      for (const cid of command.ids)
        runEvent(
          s,
          command.agentId ? "Case assigned" : "Case status changed",
          cid,
          at,
          original.events.length,
        );
      break;
    }
    case "note.add": {
      requirePermission(s, "cases");
      if (actor.role === "Partner Office Staff")
        throw new Error("Use the partner response field.");
      const c = accessible(s, command.caseId);
      if (!command.text.trim()) throw new Error("Enter a note.");
      event(s, c, "note", command.text.trim(), at);
      break;
    }
    case "action.save": {
      const existing = s.actions.find((a) => a.id === command.record.id);
      if (existing) {
        accessible(s, existing.caseId);
        if (existing.caseId !== command.record.caseId)
          throw new Error("An action cannot be moved to another case.");
        if (actor.role === "CCR Agent" && existing.agentId !== actor.id)
          throw new Error("Agents can edit their own actions only.");
      }
      requirePermission(
        s,
        "actions",
        s.actions.some((a) => a.id === command.record.id) ? "Edit" : "Create",
      );
      const c = accessible(s, command.record.caseId);
      if (!command.record.title.trim() || !command.record.dueAt)
        throw new Error("Enter an action and due date.");
      if (actor.role === "CCR Agent" && command.record.agentId !== actor.id)
        throw new Error("Agents can create their own actions only.");
      if (
        !s.departments.some((d) => d.id === command.record.departmentId) ||
        (command.record.agentId &&
          !s.employees.some(
            (u) => u.id === command.record.agentId && u.active,
          )) ||
        !Number.isFinite(Date.parse(command.record.dueAt))
      )
        throw new Error("Choose a valid owner, department, and deadline.");
      save(s.actions, { ...command.record, sourceKey: existing?.sourceKey });
      event(
        s,
        c,
        "action",
        command.record.type + ": " + command.record.title,
        at,
      );
      if (command.record.type === "Follow-up") {
        const e = s.endorsements.find(
          (e) => e.caseId === c.id && e.status !== "Completed",
        );
        if (e) e.lastFollowUp = at;
      }
      notice(
        s,
        "Action scheduled",
        command.record.title,
        at,
        c.id,
        command.record.agentId,
        "Deadlines",
      );
      break;
    }
    case "action.complete": {
      requirePermission(s, "actions");
      const a = s.actions.find((a) => a.id === command.id);
      if (!a) throw new Error("Action not found.");
      const c = accessible(s, a.caseId);
      if (actor.role === "CCR Agent" && a.agentId !== actor.id)
        throw new Error("Agents can complete their own actions only.");
      if (a.status === "Completed") break;
      a.status = "Completed";
      a.completedAt = at;
      event(s, c, "action", "Completed: " + a.title, at);
      break;
    }
    case "action.escalate": {
      requirePermission(s, "actions", "Create");
      const endorsement =
        command.source === "endorsement"
          ? s.endorsements.find((e) => e.id === command.sourceId)
          : undefined;
      if (
        command.source === "endorsement" &&
        (!endorsement ||
          ["Responded", "Completed"].includes(endorsement.status))
      )
        throw new Error("This endorsement no longer needs escalation.");
      const c = accessible(s, endorsement?.caseId || command.sourceId);
      if (!endorsement && !isActive(c.status))
        throw new Error("This case no longer needs escalation.");
      const deadline = endorsement?.dueAt || c.dueAt;
      if (deadline >= at)
        throw new Error("Only overdue obligations can be escalated.");
      const sourceKey =
        (endorsement ? "endorsement:" + endorsement.id : "deadline:" + c.id) +
        ":" +
        deadline;
      const existing = s.actions.find(
        (a) =>
          a.sourceKey === sourceKey &&
          a.type === "Escalation" &&
          a.status === "Pending",
      );
      if (existing) {
        id = existing.id;
        break;
      }
      id = uid("action");
      s.actions.unshift({
        id,
        caseId: c.id,
        title: endorsement
          ? "Escalate partner response: " + endorsement.id
          : "Escalate overdue case: " + c.id,
        type: "Escalation",
        agentId: c.agentId || actor.id,
        departmentId: c.departmentId,
        priority: "High",
        dueAt: addDays(at, 1),
        status: "Pending",
        notes: "Escalated from the Action Center",
        sourceKey,
      });
      event(s, c, "action", "Escalation scheduled", at);
      break;
    }
    case "endorsement.save": {
      const exists = s.endorsements.find((e) => e.id === command.record.id);
      requirePermission(s, "endorsements", exists ? "Edit" : "Create");
      const c = accessible(s, command.record.caseId);
      if (!s.offices.some((o) => o.id === command.record.officeId))
        throw new Error("Choose an existing partner office.");
      if (exists && exists.caseId !== command.record.caseId)
        throw new Error("An endorsement cannot be moved to another case.");
      if (!command.record.reason.trim() || !command.record.dueAt)
        throw new Error("Enter a reason and expected response date.");
      if (
        actor.role === "Partner Office Staff" &&
        (command.record.officeId !== actor.officeId ||
          !exists ||
          exists.officeId !== actor.officeId)
      )
        throw new Error("This endorsement belongs to another office.");
      if (
        ["Responded", "Completed"].includes(command.record.status) &&
        !command.record.response.trim()
      )
        throw new Error("Record the office response first.");
      if (!exists && !isActive(c.status))
        throw new Error("Reopen this case before creating an endorsement.");
      const record =
        actor.role === "Partner Office Staff" && exists
          ? {
              ...exists,
              status: command.record.status,
              response: command.record.response,
            }
          : { ...command.record };
      if (!Number.isFinite(Date.parse(record.dueAt)))
        throw new Error("Choose a valid response deadline.");
      if (
        ["Responded", "Completed"].includes(record.status) &&
        !record.respondedAt
      )
        record.respondedAt = at;
      save(s.endorsements, record);
      if (!exists) {
        if (c.status === "New")
          throw new Error("Assign and investigate the case first.");
        const previousStatus = c.status;
        c.status = "Endorsed";
        event(
          s,
          c,
          "status",
          "Case endorsed to " +
            s.offices.find((o) => o.id === record.officeId)?.name,
          at,
          previousStatus,
        );
      } else
        event(
          s,
          c,
          "endorsement",
          "Endorsement " + record.status.toLowerCase() + ": " + record.response,
          at,
        );
      if (record.response && record.response !== exists?.response) {
        trigger = "Endorsement response received";
        endorsementId = record.id;
        caseId = c.id;
        notice(
          s,
          "Partner response received",
          c.subject,
          at,
          c.id,
          c.agentId,
          "Endorsements",
        );
      }
      break;
    }
    case "file.add": {
      requirePermission(s, "cases");
      accessible(s, command.record.caseId);
      if (actor.role === "Partner Office Staff")
        throw new Error("Partner uploads are not available.");
      if (
        command.record.size > 512 * 1024 ||
        s.files.reduce((a, f) => a + f.size, 0) + command.record.size >
          2 * 1024 * 1024
      )
        throw new Error(
          "Files must be at most 512 KiB each and 2 MiB in total.",
        );
      if (
        !/^(data:(image\/(png|jpeg|gif|webp)|application\/pdf|text\/plain);base64,)/.test(
          command.record.dataUrl,
        )
      )
        throw new Error("Upload PNG, JPEG, GIF, WebP, PDF, or plain text.");
      s.files.push(command.record);
      break;
    }
    case "workflow.save": {
      const existing = s.workflows.find((w) => w.id === command.record.id);
      requirePermission(
        s,
        "workflows",
        existing || command.intent ? "Edit" : "Create",
      );
      if (command.intent && !existing) throw new Error("Workflow not found.");
      if (command.intent === "pause" && existing) {
        existing.active = false;
        break;
      }
      const [issue] = validateWorkflow(s, command.record);
      if (issue) throw new Error(issue.message);
      save(s.workflows, command.record);
      normalizeReportSchedules(s);
      break;
    }
    case "workflow.delete":
      requirePermission(s, "workflows", "Delete");
      s.workflows = s.workflows.filter((w) => w.id !== command.id);
      break;
    case "workflow.run": {
      requirePermission(s, "workflows");
      const w = s.workflows.find((w) => w.id === command.id);
      if (!w) throw new Error("Workflow not found.");
      const sample = s.cases.find((c) => c.id === command.caseId);
      if (!sample) throw new Error("Choose an existing sample case.");
      executeWorkflow(
        s,
        w,
        sample,
        command.at || at,
        "Manual test",
        uid("manual"),
        true,
      );
      break;
    }
    case "workflow.due": {
      requirePermission(s, "workflows");
      const time = command.at;
      if (!time) throw new Error("Choose a simulation time.");
      for (const w of s.workflows.filter((w) => w.active)) {
        if (w.trigger === "Scheduled time reached") {
          const linked = [...w.yes, ...w.no].find((a) => a.reportScheduleId);
          const schedule = linked
            ? s.schedules.find((r) => r.id === linked.reportScheduleId)
            : undefined;
          const [day = "Monday", clock = "08:00"] = w.schedule.split(" ");
          const occurrence = scheduleOccurrence(
            schedule || {
              id: w.id,
              name: w.name,
              type: "",
              frequency: "Weekly",
              day,
              time: clock,
              recipients: "",
              format: "CSV",
              active: true,
            },
            time,
          );
          if (!schedule || schedule.active)
            executeWorkflow(
              s,
              w,
              undefined,
              time,
              w.trigger,
              w.id + "-" + occurrence.day,
              true,
            );
        }
        for (const c of visibleCases(s).filter((c) => isActive(c.status))) {
          let due = false;
          const occurrence = c.dueAt;
          if (w.trigger === "Case becomes overdue") due = c.dueAt < time;
          if (w.trigger === "Resolution deadline approaching")
            due =
              c.dueAt >= time &&
              new Date(c.dueAt).getTime() - new Date(time).getTime() <=
                s.settings.approachingHours * 3600000;
          if (w.trigger === "Follow-up date reached") {
            for (const action of s.actions.filter(
              (a) =>
                a.caseId === c.id &&
                a.type === "Follow-up" &&
                a.status === "Pending" &&
                a.dueAt <= time,
            )) {
              executeWorkflow(
                s,
                w,
                c,
                time,
                w.trigger,
                w.id + "-" + c.id + "-" + action.id + ":" + action.dueAt,
                true,
                "follow-up:" + action.id + ":" + action.dueAt,
              );
            }
            continue;
          }
          if (due)
            executeWorkflow(
              s,
              w,
              s.cases.find((record) => record.id === c.id),
              time,
              w.trigger,
              w.id + "-" + c.id + "-" + occurrence,
              true,
              w.trigger + ":" + c.id + ":" + occurrence,
            );
        }
      }
      for (const schedule of s.schedules.filter((x) => x.active))
        runScheduledReport(s, schedule, time);
      break;
    }
    case "employee.update": {
      requirePermission(s, "team");
      const u = s.employees.find((u) => u.id === command.id);
      if (
        !u ||
        !Number.isFinite(command.patch.capacity) ||
        command.patch.capacity <= 0 ||
        !["Available", "Busy", "On Leave"].includes(command.patch.availability)
      )
        throw new Error("Select an employee and positive daily capacity.");
      Object.assign(u, {
        availability: command.patch.availability,
        capacity: command.patch.capacity,
        schedule: command.patch.schedule,
      });
      break;
    }
    case "profile.update": {
      const name = command.name.trim(),
        email = command.email.trim();
      if (!name || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
        throw new Error("Enter a name and valid email.");
      if (
        s.employees.some(
          (u) =>
            u.id !== actor.id && u.email.toLowerCase() === email.toLowerCase(),
        )
      )
        throw new Error("This demo email is already in use.");
      actor.name = name;
      actor.email = email;
      break;
    }
    case "user.save": {
      const existing = s.employees.find((u) => u.id === command.record.id);
      requirePermission(s, "users", existing ? "Edit" : "Create");
      if (
        s.employees.some(
          (u) =>
            u.id !== command.record.id &&
            u.email.toLowerCase() === command.record.email.toLowerCase(),
        )
      )
        throw new Error("This demo email is already in use.");
      if (
        !command.record.name.trim() ||
        !command.record.email.includes("@") ||
        command.record.capacity <= 0
      )
        throw new Error("Enter a name, email, and positive capacity.");
      if (
        command.record.id === actor.id &&
        actor.role === "Administrator" &&
        command.record.role !== "Administrator"
      )
        throw new Error(
          "Keep the current administrator role to preserve demo access.",
        );
      if (command.record.id === actor.id && !command.record.active)
        throw new Error(
          "Switch identities before disabling your current account.",
        );
      if (
        !ROLES.includes(command.record.role) ||
        !s.departments.some((d) => d.id === command.record.departmentId) ||
        (command.record.role === "Partner Office Staff" &&
          !s.offices.some((o) => o.id === command.record.officeId))
      )
        throw new Error("Choose a valid role, department, and partner office.");
      save(s.employees, {
        ...command.record,
        ...(existing
          ? {
              availability: existing.availability,
              capacity: existing.capacity,
              schedule: existing.schedule,
            }
          : {}),
      });
      break;
    }
    case "process.save":
      requirePermission(
        s,
        "processes",
        s.processes.some((p) => p.id === command.record.id) ? "Edit" : "Create",
      );
      if (!command.record.name.trim()) throw new Error("Name the process.");
      save(s.processes, command.record);
      break;
    case "schedule.save":
      requirePermission(s, "reports", "Manage");
      if (
        !command.record.name.trim() ||
        !command.record.recipients
          .split(",")
          .every((x) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(x.trim()))
      )
        throw new Error(
          "Enter a schedule name and valid comma-separated recipient emails.",
        );
      if (
        !/^([01]\d|2[0-3]):[0-5]\d$/.test(command.record.time) ||
        !["Daily", "Weekly", "Monthly"].includes(command.record.frequency) ||
        (command.record.frequency === "Monthly" &&
          (!Number.isInteger(Number(command.record.day)) ||
            Number(command.record.day) < 1 ||
            Number(command.record.day) > 28)) ||
        (command.record.frequency === "Weekly" &&
          ![
            "Monday",
            "Tuesday",
            "Wednesday",
            "Thursday",
            "Friday",
            "Saturday",
            "Sunday",
          ].includes(command.record.day))
      )
        throw new Error("Choose a valid report frequency, day, and time.");
      save(s.schedules, command.record);
      break;
    case "scenario.save":
      requirePermission(s, "forecasting", "Manage");
      save(s.scenarios, command.record);
      break;
    case "settings.save":
      requirePermission(s, "settings", "Manage");
      if (
        !command.record.workingDays.length ||
        command.record.hours <= 0 ||
        command.record.productive <= 0 ||
        command.record.productive > 100
      )
        throw new Error("Choose working days and valid working-time settings.");
      if (
        command.record.thresholds.some(
          (n, i, a) => n <= 0 || (i > 0 && n <= a[i - 1]),
        ) ||
        command.record.approachingHours <= 0
      )
        throw new Error("Workload thresholds must be positive and increasing.");
      s.settings = command.record;
      break;
    case "policy.save":
      requirePermission(s, "settings", "Manage");
      if (
        s.policies.some(
          (p) =>
            p.id !== command.record.id &&
            p.category === command.record.category &&
            p.priority === command.record.priority,
        )
      )
        throw new Error(
          "Edit the existing policy for this category and priority.",
        );
      if (command.record.days < 1 || !Number.isInteger(command.record.days))
        throw new Error(
          "SLA duration must be a positive whole number of days.",
        );
      save(s.policies, command.record);
      break;
    case "department.save":
      requirePermission(s, "settings", "Manage");
      if (!command.record.name.trim()) throw new Error("Name the department.");
      save(s.departments, command.record);
      break;
    case "office.save":
      requirePermission(s, "settings", "Manage");
      save(s.offices, command.record);
      break;
    case "catalog.save":
      requirePermission(s, "settings", "Manage");
      s[command.key] = Array.from(
        new Set(command.values.map((x) => x.trim()).filter(Boolean)),
      );
      break;
    case "permissions.save":
      requirePermission(s, "users", "Manage");
      if (
        !ROLES.every((role) =>
          MODULES.every(
            (module) =>
              Array.isArray(command.permissions[role]?.[module]) &&
              command.permissions[role][module].every((p) =>
                PERMISSIONS.includes(p),
              ),
          ),
        )
      )
        throw new Error("Provide a valid permission matrix.");
      s.permissions = structuredClone(command.permissions);
      MODULES.forEach((module) => {
        s.permissions.Administrator[module] = [...PERMISSIONS];
      });
      break;
    case "report.generate":
      requirePermission(s, "reports", "Create");
      id = generateReport(s, command.config, command.format, at);
      break;
  }
  if (trigger)
    runEvent(s, trigger, caseId, at, original.events.length, endorsementId);
  if (command.type === "workflow.due" || command.type === "workflow.run") {
    // A simulation's event time belongs to its scenario. The live board uses commit time.
    for (const event of s.events.slice(original.events.length)) {
      if (
        event.at !== at &&
        event.previousStatus !== event.snapshot.status &&
        (isCaseStatusEvent(event.kind) || event.kind === "assigned")
      ) {
        event.appliedAt = at;
      }
    }
  }
  if (!["theme", "notice.read", "user.switch"].includes(command.type))
    s.audit.unshift({
      id: uid("audit"),
      at,
      by: actor.id,
      text:
        command.type.replaceAll(".", " · ") + (caseId ? " · " + caseId : ""),
    });
  return { state: s, id };
}

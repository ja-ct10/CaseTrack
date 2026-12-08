import type {
  AppState,
  CaseEvent,
  CaseRecord,
  Employee,
  Filters,
  CaseFilterCriteria,
  DateRange,
  Module,
  Permission,
  CapacityInputs,
  ReportConfig,
  Status,
  ActionItem,
  Report,
} from "./types";
import { CASE_FILTER_FIELDS } from "./types";
import {
  DAY,
  daysOld,
  endOfDay,
  inRange,
  iso,
  localDay,
  number,
  startOfDay,
  validRange,
} from "./dates";
export const isActive = (status: Status | string) =>
  !["Resolved", "Closed"].includes(status);
export const currentUser = (s: AppState) =>
  s.employees.find((u) => u.id === s.currentUserId)!;
export const can = (
  s: AppState,
  module: Module,
  permission: Permission = "View",
) => !!s.permissions[currentUser(s).role]?.[module]?.includes(permission);
export function visibleCases(s: AppState) {
  const u = currentUser(s);
  if (u.role === "CCR Agent") return s.cases.filter((c) => c.agentId === u.id);
  if (u.role === "Partner Office Staff")
    return s.cases.filter((c) =>
      s.endorsements.some(
        (e) => e.caseId === c.id && e.officeId === u.officeId,
      ),
    );
  return s.cases;
}
export function visibleEndorsements(s: AppState) {
  const ids = new Set(visibleCases(s).map((c) => c.id));
  const user = currentUser(s);
  return s.endorsements.filter(
    (e) =>
      ids.has(e.caseId) &&
      (user.role !== "Partner Office Staff" || e.officeId === user.officeId),
  );
}

export const UPCOMING_DAYS = 7;
export interface ActionQueueRow {
  id: string;
  source: "case" | "action" | "endorsement";
  sourceId: string;
  sourceKey: string;
  caseId: string;
  title: string;
  subject: string;
  agentId: string;
  departmentId: string;
  priority: string;
  dueAt: string;
  status: string;
  type: string;
  unassigned?: boolean;
  record?: ActionItem;
}

export function actionQueue(
  s: AppState,
  filters: Partial<Filters> = {},
  now = Date.now(),
) {
  const cases = visibleCases(s);
  const byId = new Map(cases.map((c) => [c.id, c]));
  const rows: ActionQueueRow[] = [
    ...cases
      .filter((c) => isActive(c.status))
      .map((c) => ({
        id: "case-" + c.id,
        source: "case" as const,
        sourceId: c.id,
        sourceKey: "deadline:" + c.id + ":" + c.dueAt,
        caseId: c.id,
        subject: c.subject,
        title: !c.agentId
          ? "Assign an owner to this case"
          : c.dueAt < iso(now)
            ? "Resolve or escalate overdue case"
            : "Review case before resolution deadline",
        agentId: c.agentId,
        departmentId: c.departmentId,
        priority: c.priority,
        dueAt: c.dueAt,
        status: "Pending",
        type: "Case reminder",
        unassigned: !c.agentId,
      })),
    ...s.actions
      .filter((a) => byId.has(a.caseId))
      .map((a) => ({
        ...a,
        id: "action-" + a.id,
        source: "action" as const,
        sourceId: a.id,
        sourceKey: a.sourceKey || "action:" + a.id,
        record: a,
        subject: byId.get(a.caseId)!.subject,
      })),
    ...visibleEndorsements(s)
      .filter((e) => !["Responded", "Completed"].includes(e.status))
      .map((e) => {
        const c = byId.get(e.caseId)!;
        return {
          id: "endorsement-" + e.id,
          source: "endorsement" as const,
          sourceId: e.id,
          sourceKey: "endorsement:" + e.id + ":" + e.dueAt,
          caseId: c.id,
          subject: c.subject,
          title:
            "Await response: " +
            s.offices.find((o) => o.id === e.officeId)?.name,
          agentId: c.agentId,
          departmentId: c.departmentId,
          priority: c.priority,
          dueAt: e.dueAt,
          status: "Pending",
          type: "Endorsement reminder",
        };
      }),
  ];
  return rows
    .filter(
      (r) =>
        (!filters.departmentId || r.departmentId === filters.departmentId) &&
        (!filters.agentId || r.agentId === filters.agentId),
    )
    .sort((a, b) => a.dueAt.localeCompare(b.dueAt));
}

export function queueMatches(
  row: ActionQueueRow,
  bucket: string,
  now: number,
  approachingHours: number,
) {
  if (bucket === "Completed")
    return row.source === "action" && row.status === "Completed";
  if (row.status === "Completed") return false;
  const overdue = row.dueAt < iso(now);
  const upcoming =
    row.dueAt > iso(now) && Date.parse(row.dueAt) <= now + UPCOMING_DAYS * DAY;
  switch (bucket) {
    case "Overdue":
      return overdue;
    case "Due Today":
      return localDay(row.dueAt) === localDay(now);
    case "Upcoming":
      return upcoming;
    case "Approaching":
      return (
        row.source === "case" &&
        row.dueAt >= iso(now) &&
        Date.parse(row.dueAt) <= now + approachingHours * 3600000
      );
    case "Overdue Cases":
      return row.source === "case" && overdue;
    case "Cases Due Today":
      return row.source === "case" && localDay(row.dueAt) === localDay(now);
    case "Upcoming Case Deadlines":
      return row.source === "case" && upcoming;
    case "Follow-ups":
      return row.source === "action" && row.type === "Follow-up";
    case "Escalations":
      return row.source === "action" && row.type === "Escalation";
    case "Endorsements":
      return row.source === "endorsement";
    case "Unassigned":
      return row.source === "case" && !!row.unassigned;
    default:
      return true;
  }
}
export const employeeName = (s: AppState, id: string) =>
  s.employees.find((u) => u.id === id)?.name || "Unassigned";
export const departmentName = (s: AppState, id: string) =>
  s.departments.find((d) => d.id === id)?.name || "No department";
export function snapshotAt(s: AppState, c: CaseRecord, cutoff: string) {
  if (c.receivedAt > cutoff) return null;
  const history = s.events
    .filter((e) => e.caseId === c.id && e.at <= cutoff)
    .sort((a, b) => a.at.localeCompare(b.at));
  return {
    ...c,
    ...history.at(-1)?.snapshot,
    resolvedAt: history.filter((e) => e.kind === "resolved").at(-1)?.at,
    closedAt: history.filter((e) => e.kind === "closed").at(-1)?.at,
  };
}
export const isCaseStatusEvent = (kind: string) =>
  ["status", "resolved", "closed", "reopened"].includes(kind);

export function sortKanbanCases(
  { cases, events }: Pick<AppState, "cases" | "events">,
  rows: readonly CaseRecord[],
  cutoff?: string,
) {
  const ids = new Set(rows.map((record) => record.id));
  const history: { event: CaseEvent; index: number }[] = [];
  events.forEach((event, index) => {
    if (ids.has(event.caseId) && (!cutoff || event.at <= cutoff)) {
      history.push({ event, index });
    }
  });
  // Live history follows committed changes. Reporting snapshots follow event time.
  if (cutoff) history.sort((a, b) => a.event.at.localeCompare(b.event.at));

  const latest = new Map<
    string,
    { status: Status; entry?: { time: number; index: number } }
  >();
  for (const { event, index } of history) {
    const previous = latest.get(event.caseId);
    const previousStatus = event.previousStatus ?? previous?.status;
    const { status } = event.snapshot;
    const changed =
      previousStatus !== status &&
      (isCaseStatusEvent(event.kind) ||
        (event.kind === "assigned" && previousStatus === "New"));
    const entry = changed
      ? {
          time: Date.parse(cutoff ? event.at : (event.appliedAt ?? event.at)),
          index,
        }
      : previous?.status === status
        ? previous.entry
        : undefined;
    latest.set(event.caseId, { status, entry });
  }

  const caseOrder = new Map(cases.map((record, index) => [record.id, index]));
  return rows
    .map((record) => {
      const last = latest.get(record.id);
      const entry = last?.status === record.status ? last.entry : undefined;
      return {
        record,
        time: entry?.time ?? Date.parse(record.receivedAt),
        eventIndex: entry?.index ?? -1,
        caseIndex: caseOrder.get(record.id) ?? cases.length,
      };
    })
    .sort(
      (a, b) =>
        b.time - a.time ||
        b.eventIndex - a.eventIndex ||
        a.caseIndex - b.caseIndex,
    )
    .map(({ record }) => record);
}
export function filterCases(
  s: AppState,
  f: CaseFilterCriteria,
  snapshot = false,
  now = Date.now(),
) {
  const cutoff = f.to
    ? iso(Math.min(now, new Date(endOfDay(f.to)).getTime()))
    : iso(now);
  const received =
    f.receivedRange && validRange(f.receivedRange.from, f.receivedRange.to)
      ? f.receivedRange
      : undefined;
  return visibleCases(s)
    .map((c) => (snapshot ? snapshotAt(s, c, cutoff) : c))
    .filter((c): c is CaseRecord => !!c)
    .filter(
      (c) =>
        (!received || inRange(c.receivedAt, received.from, received.to)) &&
        CASE_FILTER_FIELDS.every((field) => {
          const selected = f[field];
          return typeof selected === "string"
            ? !selected || c[field] === selected
            : !selected?.length || selected.includes(c[field]);
        }),
    );
}
export function metrics(
  s: AppState,
  f: CaseFilterCriteria & DateRange,
  now = Date.now(),
) {
  const cutoff = iso(Math.min(now, new Date(endOfDay(f.to)).getTime()));
  const cases = filterCases(s, f, true, now);
  const ids = new Set(cases.map((c) => c.id));
  const incoming = cases.filter((c) => inRange(c.receivedAt, f.from, f.to));
  const resolvedMap = new Map<string, string>();
  s.events
    .filter(
      (e) =>
        e.kind === "resolved" &&
        ids.has(e.caseId) &&
        inRange(e.at, f.from, f.to) &&
        e.at <= cutoff,
    )
    .sort((a, b) => a.at.localeCompare(b.at))
    .forEach((e) => resolvedMap.set(e.caseId, e.at));
  const resolved = cases.filter((c) => resolvedMap.has(c.id));
  const active = cases.filter((c) => isActive(c.status));
  const overdue = active.filter((c) => c.dueAt < cutoff);
  const sla = resolved.filter((c) => c.sla);
  const compliant = sla.filter((c) => resolvedMap.get(c.id)! <= c.dueAt);
  const duration = resolved.reduce(
    (sum, c) =>
      sum +
      (new Date(resolvedMap.get(c.id)!).getTime() -
        new Date(c.receivedAt).getTime()) /
        DAY,
    0,
  );
  const rate = incoming.length
    ? (incoming.filter((c) => !isActive(c.status)).length / incoming.length) *
      100
    : null;
  return {
    incoming: incoming.length,
    resolved: resolved.length,
    pending: active.length,
    overdue: overdue.length,
    resolutionRate: rate,
    averageDays: resolved.length ? duration / resolved.length : null,
    slaRate: sla.length ? (compliant.length / sla.length) * 100 : null,
    slaEligible: sla.length,
    withinSla: compliant.length,
    beyondSla: sla.length - compliant.length,
    active,
    cases,
    cutoff,
    incomingCases: incoming,
    resolvedCases: resolved,
    resolutionDates: resolvedMap,
    slaCases: sla,
    cohortCases: incoming.filter((c) => !isActive(c.status)),
  };
}

export function selectCaseBucket(
  s: AppState,
  f: CaseFilterCriteria,
  bucket = "",
  now = Date.now(),
) {
  if (f.from && f.to) {
    const m = metrics(s, { ...f, from: f.from, to: f.to }, now);
    switch (bucket) {
      case "incoming":
        return m.incomingCases;
      case "resolved":
        return m.resolvedCases;
      case "sla":
        return m.slaCases;
      case "cohort":
        return m.cohortCases;
      case "active":
        return m.active;
      case "overdue":
        return m.active.filter((c) => c.dueAt < m.cutoff);
      case "unassigned":
        return m.active.filter((c) => !c.agentId);
      default:
        return m.cases;
    }
  }
  const cases = filterCases(s, f, false, now);
  return cases.filter((c) =>
    bucket === "active"
      ? isActive(c.status)
      : bucket === "overdue"
        ? isActive(c.status) && c.dueAt < iso(now)
        : bucket === "unassigned"
          ? isActive(c.status) && !c.agentId
          : true,
  );
}

export function visibleReports(s: AppState) {
  if (!can(s, "reports")) return [];
  const user = currentUser(s);
  if (!["CCR Agent", "Partner Office Staff"].includes(user.role))
    return s.reports;
  const cases = new Set(visibleCases(s).map((c) => c.id));
  const endorsements = new Set(visibleEndorsements(s).map((e) => e.id));
  return s.reports.filter(
    (r: Report) =>
      r.sourceCaseIds &&
      r.sourceCaseIds.every((id) => cases.has(id)) &&
      (user.role !== "Partner Office Staff" ||
        (r.sourceEndorsementIds &&
          r.sourceEndorsementIds.every((id) => endorsements.has(id)))),
  );
}
export const METRIC_HELP: Record<string, string> = {
  "Incoming Cases": "Cases received during the selected period.",
  "Resolved Cases":
    "Distinct cases with a resolution recorded during the period, including cases later reopened.",
  "Pending Cases":
    "All unresolved cases at the reporting cutoff, including New, Assigned, In Progress, Pending, Endorsed, and Reopened.",
  "Overdue Cases":
    "Unresolved cases whose resolution deadline has passed at the cutoff.",
  "Resolution Rate":
    "Cases received during the period that are resolved or closed at the cutoff, divided by incoming cases.",
  "Average Resolution Time":
    "Average elapsed calendar time from receipt to the latest resolution recorded during the period.",
  "SLA Compliance":
    "Resolved cases completed by their deadline divided by resolved cases with an applicable SLA policy.",
  "Case Aging":
    "Elapsed calendar days since receipt for cases still unresolved at the cutoff.",
  "Case Backlog":
    "All received cases that remain unresolved at the reporting cutoff.",
  "Workload Utilization":
    "Active assigned cases divided by the configured daily case capacity.",
  "Manpower Capacity":
    "Estimated case-handling capacity based on productive time and average handling time.",
};
export function series(s: AppState, f: Filters, now = Date.now()) {
  const m = metrics(s, f, now);
  const days = Math.round(
    (new Date(endOfDay(f.to)).getTime() -
      new Date(startOfDay(f.from)).getTime()) /
      DAY,
  );
  const step = days > 100 ? 30 : days > 40 ? 7 : 1;
  const result = [];
  for (let offset = 0; offset < days; offset += step) {
    const from = localDay(
      new Date(startOfDay(f.from)).getTime() + offset * DAY,
    );
    const to = localDay(
      Math.min(
        new Date(endOfDay(f.to)).getTime(),
        new Date(startOfDay(from)).getTime() + (step - 1) * DAY,
      ),
    );
    result.push({
      date: from,
      label: new Intl.DateTimeFormat("en-PH", {
        timeZone: "Asia/Manila",
        month: "short",
        day: "numeric",
      }).format(new Date(startOfDay(from))),
      Incoming: m.cases.filter((c) => inRange(c.receivedAt, from, to)).length,
      Resolved: m.resolvedCases.filter((c) =>
        inRange(m.resolutionDates.get(c.id)!, from, to),
      ).length,
    });
  }
  return result;
}
export function workload(s: AppState, u: Employee, now = Date.now()) {
  const cases = visibleCases(s).filter((c) => c.agentId === u.id);
  const active = cases.filter((c) => isActive(c.status));
  const report = metrics(
    s,
    {
      from: localDay(
        Math.min(now, ...cases.map((c) => Date.parse(c.receivedAt))),
      ),
      to: localDay(now),
      agentId: u.id,
    },
    now,
  );
  return {
    employee: u,
    active: active.length,
    pending: active.filter((c) => ["Pending", "Endorsed"].includes(c.status))
      .length,
    resolved: report.resolved,
    overdue: active.filter((c) => new Date(c.dueAt).getTime() < now).length,
    load: u.capacity ? (active.length / u.capacity) * 100 : 0,
    average: report.averageDays ?? 0,
    sla: report.slaRate,
  };
}
export function suggestedAgent(s: AppState, departmentId: string) {
  return s.employees
    .filter(
      (u) =>
        u.active &&
        u.role === "CCR Agent" &&
        u.departmentId === departmentId &&
        u.availability === "Available",
    )
    .map((u) => workload(s, u))
    .filter((w) => w.load < 100)
    .sort(
      (a, b) =>
        a.load - b.load || a.employee.name.localeCompare(b.employee.name),
    )[0]?.employee;
}
export const CAPACITY_DEFAULTS: CapacityInputs = {
  volume: 145,
  backlog: 0,
  clearance: 20,
  handling: 20,
  hours: 6,
  productive: 80,
  employees: 5,
  utilization: 100,
};
export function availableStaff(s: AppState, departmentId = "") {
  return s.employees.filter(
    (u) =>
      u.active &&
      u.role === "CCR Agent" &&
      u.availability === "Available" &&
      (!departmentId || u.departmentId === departmentId),
  );
}
export function staffingInputs(
  s: AppState,
  now = Date.now(),
  departmentId = "",
  category = "",
): CapacityInputs {
  const fc = forecast(s, 30, 30, departmentId, category, now);
  return {
    ...CAPACITY_DEFAULTS,
    volume: Number(fc.average.toFixed(2)),
    backlog: fc.backlog,
    hours: s.settings.hours,
    productive: s.settings.productive,
    employees: availableStaff(s, departmentId).length,
  };
}
export function capacity(i: CapacityInputs) {
  if (
    i.handling <= 0 ||
    i.clearance <= 0 ||
    i.hours <= 0 ||
    i.productive <= 0 ||
    i.utilization <= 0 ||
    i.employees < 0 ||
    i.volume < 0 ||
    i.backlog < 0 ||
    i.productive > 100 ||
    i.utilization > 100
  )
    throw new Error(
      "Use positive time and percentage inputs, and nonnegative workload and employee values.",
    );
  const perEmployee = (i.hours * 60 * (i.productive / 100)) / i.handling;
  const total = perEmployee * i.employees;
  const workload = i.volume + i.backlog / i.clearance;
  const targetCapacity = (total * i.utilization) / 100;
  const required = Math.ceil(workload / ((perEmployee * i.utilization) / 100));
  return {
    perEmployee,
    total,
    workload,
    targetCapacity,
    required,
    shortage: required - i.employees,
    coverage: workload ? (targetCapacity / workload) * 100 : 100,
    utilization: total ? (workload / total) * 100 : null,
  };
}
export function forecast(
  s: AppState,
  days = 30,
  window = 30,
  departmentId = "",
  category = "",
  now = Date.now(),
  historyDays = 90,
  agentId = "",
) {
  const today = localDay(now);
  const cases = visibleCases(s).filter(
    (c) =>
      (!departmentId || c.departmentId === departmentId) &&
      (!agentId || c.agentId === agentId) &&
      (!category || c.category === category),
  );
  const counts = new Map<string, number>();
  for (const c of cases) {
    const day = localDay(c.receivedAt);
    counts.set(day, (counts.get(day) || 0) + 1);
  }
  const daily = (day: string) => counts.get(day) || 0;
  const history = Array.from(
    { length: Math.max(historyDays, window + 30) },
    (_, i) => {
      const date = localDay(
        now - (Math.max(historyDays, window + 30) - i) * DAY,
      );
      return { date, actual: daily(date), predicted: null as number | null };
    },
  );
  const average =
    history.slice(-window).reduce((a, d) => a + d.actual, 0) / window;
  const future = Array.from({ length: days }, (_, i) => ({
    date: localDay(now + i * DAY),
    actual: null as number | null,
    predicted: average,
  }));
  const errors = history
    .slice(-30)
    .filter((_, i) => i + history.length - 30 >= window)
    .map((row) => {
      const index = history.indexOf(row);
      const estimate =
        history.slice(index - window, index).reduce((a, d) => a + d.actual, 0) /
        window;
      return Math.abs(row.actual - estimate);
    });
  return {
    average,
    total: average * days,
    backlog: cases.filter((c) => isActive(c.status)).length,
    mae: errors.length
      ? errors.reduce((a, b) => a + b, 0) / errors.length
      : null,
    history,
    future,
    today,
  };
}
export function caseRows(s: AppState, cases: CaseRecord[], now = Date.now()) {
  return cases.map((c) => ({
    "Case ID": c.id,
    Subject: c.subject,
    Customer: c.firstName + " " + c.lastName,
    Category: c.category,
    Priority: c.priority,
    Status: c.status,
    "Assigned Agent": employeeName(s, c.agentId),
    Department: departmentName(s, c.departmentId),
    "Date Received": localDay(c.receivedAt),
    "Case Age": daysOld(c.receivedAt, now),
    "Resolution Deadline": localDay(c.dueAt),
    "SLA Status": !c.sla
      ? "No policy"
      : isActive(c.status)
        ? c.dueAt < iso(now)
          ? "Overdue"
          : "Within SLA"
        : (c.resolvedAt || "") <= c.dueAt
          ? "Within SLA"
          : "Beyond SLA",
  }));
}
export function reportData(
  s: AppState,
  config: ReportConfig,
  now = Date.now(),
) {
  const f = { ...config };
  const m = metrics(s, f, now);
  const resolvedIds = new Set(m.resolvedCases.map((c) => c.id));
  let rows: Record<string, string | number>[] = caseRows(
    s,
    m.cases.filter(
      (c) =>
        inRange(c.receivedAt, config.from, config.to) ||
        resolvedIds.has(c.id) ||
        isActive(c.status),
    ),
    new Date(m.cutoff).getTime(),
  );
  if (config.bucket)
    rows = caseRows(
      s,
      selectCaseBucket(s, config, config.bucket, now),
      Date.parse(m.cutoff),
    );
  if (config.type === "Case Aging Report")
    rows = caseRows(s, m.active, new Date(m.cutoff).getTime()).map((r) => ({
      ...r,
      "Age at cutoff": daysOld(
        s.cases.find((c) => c.id === r["Case ID"])!.receivedAt,
        new Date(m.cutoff).getTime(),
      ),
    }));
  if (config.type === "SLA Compliance Report")
    rows = caseRows(s, m.slaCases, new Date(m.cutoff).getTime());
  if (config.type === "Individual Productivity Report")
    rows = s.employees
      .filter(
        (u) =>
          u.role === "CCR Agent" &&
          (currentUser(s).role !== "CCR Agent" || u.id === s.currentUserId) &&
          (!config.departmentId || u.departmentId === config.departmentId) &&
          (!config.agentId || u.id === config.agentId),
      )
      .map((u) => {
        const uf = { ...f, agentId: u.id };
        const um = metrics(s, uf, now);
        return {
          Agent: u.name,
          Department: departmentName(s, u.departmentId),
          Assigned: um.cases.length,
          Resolved: um.resolved,
          Pending: um.pending,
          "Average days": number(um.averageDays || 0, 1),
        };
      });
  if (config.type === "Team Productivity Report")
    rows = s.departments
      .filter((d) => !config.departmentId || d.id === config.departmentId)
      .map((d) => {
        const dm = metrics(s, { ...f, departmentId: d.id }, now);
        return {
          Department: d.name,
          Incoming: dm.incoming,
          Resolved: dm.resolved,
          Pending: dm.pending,
          Overdue: dm.overdue,
        };
      });
  if (config.type === "Endorsement Monitoring Report") {
    const ids = new Set(m.cases.map((c) => c.id));
    rows = visibleEndorsements(s)
      .filter(
        (e) =>
          ids.has(e.caseId) && inRange(e.createdAt, config.from, config.to),
      )
      .map((e) => ({
        "Endorsement ID": e.id,
        "Case ID": e.caseId,
        "Partner Office": s.offices.find((o) => o.id === e.officeId)!.name,
        Status: e.status,
        "Expected Response": localDay(e.dueAt),
        Response: e.response,
      }));
  }
  if (config.type === "Case Volume Forecast Report") {
    const fc = forecast(
      s,
      30,
      30,
      config.departmentId,
      config.category,
      new Date(endOfDay(config.to)).getTime(),
      90,
      config.agentId,
    );
    rows = fc.future.map((d) => ({
      Date: d.date,
      "Expected incoming": Number(d.predicted!.toFixed(2)),
    }));
  }
  if (config.type === "Manpower Capacity Planning Report") {
    const i =
      s.scenarios.at(-1)?.inputs ||
      staffingInputs(s, now, config.departmentId, config.category);
    const result = capacity(i);
    rows = Object.entries({ ...i, ...result }).map(([Metric, Value]) => ({
      Metric,
      Value: Value === null ? "N/A" : number(Value, 2),
    }));
  }
  const selected = rows.map((r) => {
    if (
      !config.columns.length ||
      !("Case ID" in r) ||
      config.type === "Endorsement Monitoring Report"
    )
      return r;
    return Object.fromEntries(
      Object.entries(r).filter(([key]) => config.columns.includes(key)),
    );
  });
  return {
    rows: selected,
    sourceCaseIds: m.cases.map((c) => c.id),
    sourceEndorsementIds: visibleEndorsements(s)
      .filter((e) => m.cases.some((c) => c.id === e.caseId))
      .map((e) => e.id),
    metrics: {
      "Incoming cases": m.incoming,
      "Resolved cases": m.resolved,
      "Pending at cutoff": m.pending,
      "Overdue at cutoff": m.overdue,
      "SLA compliance": m.slaRate === null ? "N/A" : number(m.slaRate, 1) + "%",
    },
  };
}

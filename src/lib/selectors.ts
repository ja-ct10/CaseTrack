import type {
  AppState,
  CaseRecord,
  Employee,
  Filters,
  Module,
  Permission,
  CapacityInputs,
  ReportConfig,
  Status,
} from "./types";
import {
  DAY,
  daysOld,
  endOfDay,
  inRange,
  iso,
  localDay,
  number,
  startOfDay,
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
export function filterCases(
  s: AppState,
  f: Partial<Filters>,
  snapshot = false,
  now = Date.now(),
) {
  const cutoff = f.to
    ? iso(Math.min(now, new Date(endOfDay(f.to)).getTime()))
    : iso(now);
  return visibleCases(s)
    .map((c) => (snapshot ? snapshotAt(s, c, cutoff) : c))
    .filter((c): c is CaseRecord => !!c)
    .filter(
      (c) =>
        (!f.departmentId || c.departmentId === f.departmentId) &&
        (!f.agentId || c.agentId === f.agentId) &&
        (!f.category || c.category === f.category) &&
        (!f.status || c.status === f.status) &&
        (!f.priority || c.priority === f.priority),
    );
}
export function metrics(s: AppState, f: Filters, now = Date.now()) {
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
  };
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
  const ids = new Set(m.cases.map((c) => c.id));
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
      Resolved: new Set(
        s.events
          .filter(
            (e) =>
              ids.has(e.caseId) &&
              e.kind === "resolved" &&
              inRange(e.at, from, to) &&
              e.at <= m.cutoff,
          )
          .map((e) => e.caseId),
      ).size,
    });
  }
  return result;
}
export function workload(s: AppState, u: Employee, now = Date.now()) {
  const cases = visibleCases(s).filter((c) => c.agentId === u.id);
  const active = cases.filter((c) => isActive(c.status));
  const resolved = cases.filter((c) => !isActive(c.status));
  const withSla = resolved.filter((c) => c.sla && c.resolvedAt);
  return {
    employee: u,
    active: active.length,
    pending: active.filter((c) => ["Pending", "Endorsed"].includes(c.status))
      .length,
    resolved: resolved.length,
    overdue: active.filter((c) => new Date(c.dueAt).getTime() < now).length,
    load: u.capacity ? (active.length / u.capacity) * 100 : 0,
    average: resolved.length
      ? resolved.reduce(
          (a, c) =>
            a +
            (new Date(c.resolvedAt || c.receivedAt).getTime() -
              new Date(c.receivedAt).getTime()) /
              DAY,
          0,
        ) / resolved.length
      : 0,
    sla: withSla.length
      ? (withSla.filter((c) => c.resolvedAt! <= c.dueAt).length /
          withSla.length) *
        100
      : null,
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
) {
  const today = localDay(now);
  const cases = visibleCases(s).filter(
    (c) =>
      (!departmentId || c.departmentId === departmentId) &&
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
export function reportData(s: AppState, config: ReportConfig) {
  const f = { ...config };
  const m = metrics(s, f);
  const resolvedIds = new Set(
    s.events
      .filter(
        (e) =>
          e.kind === "resolved" &&
          inRange(e.at, config.from, config.to) &&
          e.at <= m.cutoff,
      )
      .map((e) => e.caseId),
  );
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
  if (config.type === "Case Aging Report")
    rows = caseRows(s, m.active, new Date(m.cutoff).getTime()).map((r) => ({
      ...r,
      "Age at cutoff": daysOld(
        s.cases.find((c) => c.id === r["Case ID"])!.receivedAt,
        new Date(m.cutoff).getTime(),
      ),
    }));
  if (config.type === "SLA Compliance Report")
    rows = caseRows(
      s,
      m.cases.filter((c) => c.sla),
      new Date(m.cutoff).getTime(),
    );
  if (config.type === "Individual Productivity Report")
    rows = s.employees
      .filter(
        (u) =>
          u.role === "CCR Agent" &&
          (!config.departmentId || u.departmentId === config.departmentId) &&
          (!config.agentId || u.id === config.agentId),
      )
      .map((u) => {
        const uf = { ...f, agentId: u.id };
        const um = metrics(s, uf);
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
        const dm = metrics(s, { ...f, departmentId: d.id });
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
    rows = s.endorsements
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
    );
    rows = fc.future.map((d) => ({
      Date: d.date,
      "Expected incoming": Number(d.predicted!.toFixed(2)),
    }));
  }
  if (config.type === "Manpower Capacity Planning Report") {
    const i = s.scenarios.at(-1)?.inputs || CAPACITY_DEFAULTS;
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
    metrics: {
      "Incoming cases": m.incoming,
      "Resolved cases": m.resolved,
      "Pending at cutoff": m.pending,
      "Overdue at cutoff": m.overdue,
      "SLA compliance": m.slaRate === null ? "N/A" : number(m.slaRate, 1) + "%",
    },
  };
}

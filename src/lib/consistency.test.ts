import { describe, expect, it } from "vitest";
import { makeSeed } from "./seed";
import { applyCommand } from "./engine";
import {
  actionQueue,
  queueMatches,
  metrics,
  reportData,
  selectCaseBucket,
  staffingInputs,
  visibleEndorsements,
  visibleReports,
  series,
  workload,
} from "./selectors";
import { normalizeReportSchedules, scheduleOccurrence } from "./scheduling";
import { moduleLink, readCasesQuery, readFilters } from "./navigation";
import { DAY, iso, periodRange, receivedDateRange } from "./dates";
import { validateStored } from "./store";
import type { ActionItem, ReportConfig } from "./types";

const now = Date.parse("2026-12-05T02:00:00Z");
const config: ReportConfig = {
  name: "Consistency",
  type: "Monthly Operations Report",
  ...periodRange("Monthly", now),
  departmentId: "",
  agentId: "",
  category: "",
  status: "",
  priority: "",
  columns: [],
  charts: false,
};

describe("Cases panel filtering", () => {
  it("matches any value per field, intersects fields and respects role visibility", () => {
    const s = makeSeed(now);
    const [assigned, pending, low, otherDepartment, unowned] = s.cases;
    s.cases = [assigned, pending, low, otherDepartment, unowned];
    for (const record of s.cases) {
      Object.assign(record, {
        status: "Assigned",
        priority: "High",
        category: s.categories[0],
        departmentId: "d3",
        agentId: "u3",
      });
    }
    pending.status = "Pending";
    low.priority = "Low";
    otherDepartment.departmentId = "d2";
    unowned.agentId = "";
    const criteria = {
      status: ["Assigned", "Pending"],
      priority: ["High"],
      category: [s.categories[0]],
      departmentId: ["d3"],
    };
    const cases = () =>
      selectCaseBucket(s, criteria, "", now).map(({ id }) => id);
    expect(cases()).toEqual([assigned.id, pending.id, unowned.id]);
    expect(
      selectCaseBucket(s, { ...criteria, agentId: ["u3"] }, "", now).map(
        ({ id }) => id,
      ),
    ).toEqual([assigned.id, pending.id]);
    s.currentUserId = "u3";
    expect(cases()).toEqual([assigned.id, pending.id]);
    s.currentUserId = "u11";
    s.endorsements = [
      { ...s.endorsements[0], caseId: pending.id, officeId: "o1" },
    ];
    expect(cases()).toEqual([pending.id]);
  });

  it("applies inclusive Manila dates at the local day boundary", () => {
    const monday = Date.parse("2026-12-06T16:00:00Z");
    const empty = { from: "", to: "" };
    const sameDay = { from: "2026-12-07", to: "2026-12-07" };
    expect(receivedDateRange("today", empty, monday)).toEqual(sameDay);
    expect(receivedDateRange("week", empty, monday)).toEqual(sameDay);
    expect(receivedDateRange("yesterday", empty, monday)).toEqual({
      from: "2026-12-06",
      to: "2026-12-06",
    });
    expect(receivedDateRange("month", empty, monday)?.from).toBe("2026-12-01");
    expect(receivedDateRange("year", empty, monday)?.from).toBe("2026-01-01");
    expect(receivedDateRange("custom", empty, monday)).toBeUndefined();
    expect(
      receivedDateRange("custom", { ...sameDay, to: "2026-12-06" }, monday),
    ).toBeUndefined();

    const s = makeSeed(monday);
    s.cases = s.cases.slice(0, 4);
    const times = [
      "2026-12-06T15:59:59.999Z",
      "2026-12-06T16:00:00.000Z",
      "2026-12-07T15:59:59.999Z",
      "2026-12-07T16:00:00.000Z",
    ];
    s.cases.forEach((record, index) => {
      record.receivedAt = times[index];
    });
    expect(
      selectCaseBucket(
        s,
        {
          receivedRange: receivedDateRange("custom", sameDay, monday),
        },
        "",
        monday,
      ),
    ).toEqual(s.cases.slice(1, 3));
  });

  it("keeps a reporting cutoff independent of when a resolved case arrived", () => {
    const s = makeSeed(now);
    const [record] = s.cases;
    s.cases = [record];
    record.receivedAt = "2026-11-29T03:00:00.000Z";
    record.departmentId = "d3";
    record.status = "Closed";
    const details = {
      ...s.events[0],
      caseId: record.id,
      snapshot: {
        agentId: record.agentId,
        departmentId: record.departmentId,
        priority: record.priority,
        status: "Resolved" as const,
      },
    };
    s.events = [
      { ...details, kind: "resolved", at: "2026-12-04T01:00:00.000Z" },
      {
        ...details,
        kind: "closed",
        at: "2026-12-06T01:00:00.000Z",
        snapshot: { ...details.snapshot, status: "Closed" },
      },
    ];
    const context = readCasesQuery(
      new URLSearchParams(
        "from=2026-12-01&to=2026-12-05&department=d3&bucket=resolved",
      ),
    );
    expect(context).toEqual({
      from: "2026-12-01",
      to: "2026-12-05",
      bucket: "resolved",
      selections: { departmentId: ["d3"] },
    });
    const snapshot = {
      ...context.selections,
      from: context.from,
      to: context.to,
      status: ["Resolved", "Pending"],
    };
    expect(selectCaseBucket(s, snapshot, context.bucket, now)).toMatchObject([
      { id: record.id, status: "Resolved" },
    ]);
    expect(
      selectCaseBucket(
        s,
        {
          ...snapshot,
          receivedRange: { from: "2026-11-29", to: "2026-11-29" },
        },
        context.bucket,
        now,
      ),
    ).toMatchObject([{ id: record.id, status: "Resolved" }]);
    expect(
      selectCaseBucket(
        s,
        {
          ...snapshot,
          receivedRange: { from: context.from, to: context.to },
        },
        context.bucket,
        now,
      ),
    ).toEqual([]);
  });
});

describe("one operational queue", () => {
  it("includes the entire seven-day window, separately from configured approaching deadlines", () => {
    const s = makeSeed(now);
    const actionIds = s.actions.map((a) => a.id);
    const c = s.cases.find((c) => c.status === "In Progress")!;
    c.dueAt = iso(now + 6 * DAY);
    const rows = actionQueue(s, {}, now);
    const row = rows.find((r) => r.source === "case" && r.caseId === c.id)!;
    expect(queueMatches(row, "Upcoming Case Deadlines", now, 24)).toBe(true);
    expect(queueMatches(row, "Approaching", now, 24)).toBe(false);
    expect(
      queueMatches({ ...row, dueAt: iso(now + DAY) }, "Approaching", now, 24),
    ).toBe(true);
    expect(
      queueMatches(
        { ...row, dueAt: iso(now + 7 * DAY) },
        "Upcoming Case Deadlines",
        now,
        24,
      ),
    ).toBe(true);
    expect(
      queueMatches(
        { ...row, dueAt: iso(now + 7 * DAY + 1) },
        "Upcoming Case Deadlines",
        now,
        24,
      ),
    ).toBe(false);
    expect(
      queueMatches(
        { ...row, dueAt: "2026-12-04T16:01:00.000Z" },
        "Cases Due Today",
        now,
        24,
      ),
    ).toBe(true);
    expect(rows.filter((r) => r.source === "case")).toHaveLength(
      metrics(s, config, now).pending,
    );
    expect(new Set(rows.map((r) => r.id)).size).toBe(rows.length);
    expect(s.actions.map((a) => a.id)).toEqual(actionIds);
  });

  it("keeps completion, owner scopes, and endorsement responses synchronized", () => {
    const s = makeSeed(now);
    const action = s.actions.find((a) => a.type === "Follow-up")!;
    const completed = applyCommand(
      s,
      { type: "action.complete", id: action.id },
      now,
    ).state;
    const rows = actionQueue(completed, {}, now);
    const row = rows.find((r) => r.sourceId === action.id)!;
    expect(queueMatches(row, "Follow-ups", now, 24)).toBe(false);
    expect(queueMatches(row, "Completed", now, 24)).toBe(true);
    expect(
      actionQueue(s, { departmentId: "d3", agentId: "u3" }, now).every(
        (r) => r.departmentId === "d3" && r.agentId === "u3",
      ),
    ).toBe(true);
    const e = s.endorsements.find((e) => e.status === "Pending")!;
    const responded = applyCommand(
      s,
      {
        type: "endorsement.save",
        record: { ...e, status: "Responded", response: "Confirmed outcome" },
      },
      now,
    ).state;
    expect(
      actionQueue(responded, {}, now).some(
        (r) => r.source === "endorsement" && r.sourceId === e.id,
      ),
    ).toBe(false);
    expect(
      visibleEndorsements(responded).find((r) => r.id === e.id)?.response,
    ).toBe("Confirmed outcome");
  });

  it("reuses an outstanding escalation without creating duplicate actions", () => {
    const s = makeSeed(now);
    const row = actionQueue(s, {}, now).find(
      (r) => r.source === "case" && r.dueAt < iso(now),
    )!;
    const command = {
      type: "action.escalate" as const,
      source: "case" as const,
      sourceId: row.sourceId,
    };
    const first = applyCommand(s, command, now);
    const second = applyCommand(first.state, command, now + 1000);
    expect(second.id).toBe(first.id);
    expect(second.state.actions).toHaveLength(s.actions.length + 1);
    expect(second.state.actions.find((a) => a.id === first.id)?.sourceKey).toBe(
      row.sourceKey,
    );
  });
});

describe("reporting populations and navigation", () => {
  it("counts a repeatedly resolved case once in its latest period bucket", () => {
    const s = makeSeed(now);
    const c = s.cases.find((c) => c.status === "In Progress")!;
    const resolution = {
      summary: "Done",
      rootCause: "Verified",
      finalAction: "Corrected",
      closingNotes: "",
    };
    let next = applyCommand(
      s,
      { type: "case.transition", id: c.id, status: "Resolved", resolution },
      now - DAY,
    ).state;
    next = applyCommand(
      next,
      { type: "case.transition", id: c.id, status: "Reopened" },
      now - DAY + 1000,
    ).state;
    next = applyCommand(
      next,
      { type: "case.transition", id: c.id, status: "Resolved", resolution },
      now,
    ).state;
    const m = metrics(next, config, now);
    expect(
      series(next, config, now).reduce((sum, row) => sum + row.Resolved, 0),
    ).toBe(m.resolved);
    const employee = next.employees.find((u) => u.id === c.agentId)!;
    const allTime = metrics(
      next,
      { ...config, from: "2026-01-01", agentId: employee.id },
      now,
    );
    expect(workload(next, employee, now).resolved).toBe(allTime.resolved);
    expect(workload(next, employee, now).sla).toBe(allTime.slaRate);
  });
  it("uses identical populations for KPIs, filtered records, and reports", () => {
    const s = makeSeed(now);
    const f = { ...config, departmentId: "d3", agentId: "u3" };
    const m = metrics(s, f, now);
    for (const [bucket, count] of [
      ["incoming", m.incoming],
      ["resolved", m.resolved],
      ["active", m.pending],
      ["overdue", m.overdue],
      ["sla", m.slaEligible],
    ] as const) {
      expect(selectCaseBucket(s, f, bucket, now)).toHaveLength(count);
      expect(reportData(s, { ...f, bucket }, now).rows).toHaveLength(count);
    }
    expect(reportData(s, f, now).metrics["Incoming cases"]).toBe(m.incoming);
    expect(
      reportData(s, { ...f, type: "SLA Compliance Report" }, now).rows,
    ).toHaveLength(m.slaEligible);
    const link = moduleLink("reports", f, { bucket: "resolved" });
    const query = new URL("http://localhost" + link).searchParams;
    expect(readFilters(query)).toMatchObject({
      from: f.from,
      to: f.to,
      departmentId: "d3",
      agentId: "u3",
    });
    expect(query.get("bucket")).toBe("resolved");
    expect(
      readFilters(new URLSearchParams("from=invalid&to=2026-12-05")),
    ).toMatchObject({ from: "", to: "" });
    expect(() =>
      applyCommand(
        s,
        {
          type: "report.generate",
          config: { ...config, from: "invalid" },
          format: "CSV",
        },
        now,
      ),
    ).toThrow(/valid date range/);
  });

  it("does not let a later resolution enter a historical drill-down", () => {
    const s = makeSeed(now);
    const c = s.cases.find((c) => c.status === "In Progress")!;
    const after = applyCommand(
      s,
      {
        type: "case.transition",
        id: c.id,
        status: "Resolved",
        resolution: {
          summary: "Done",
          rootCause: "Verified",
          finalAction: "Corrected",
          closingNotes: "",
        },
      },
      now + DAY,
    ).state;
    expect(
      selectCaseBucket(after, config, "resolved", now).some(
        (row) => row.id === c.id,
      ),
    ).toBe(false);
    expect(metrics(after, config, now).pending).toBe(
      metrics(s, config, now).pending,
    );
  });
});

describe("shared report scheduling and automation", () => {
  it("evaluates the responding endorsement when a case has multiple offices", () => {
    const s = makeSeed(now);
    const endorsement = s.endorsements.find((e) => e.status === "Pending")!;
    s.endorsements.unshift({
      ...endorsement,
      id: "other-office",
      officeId: "o2",
    });
    const workflow = s.workflows.find((w) => w.id === "w6")!;
    workflow.field = "Endorsement status";
    workflow.value = "Responded";
    const result = applyCommand(
      s,
      {
        type: "endorsement.save",
        record: {
          ...endorsement,
          status: "Responded",
          response: "Verified response",
        },
      },
      now,
    ).state;
    expect(
      result.executions.find((e) => e.workflowId === workflow.id)?.result,
    ).toBe("Success");
    expect(
      result.actions.filter(
        (a) =>
          a.caseId === endorsement.caseId &&
          a.title === "Review partner response and record resolution",
      ),
    ).toHaveLength(1);
  });
  it("links old rules without resetting data and generates once across both scheduling paths", () => {
    const s = makeSeed(now);
    const originalCases = structuredClone(s.cases);
    normalizeReportSchedules(s);
    expect(
      s.workflows.find((w) => w.id === "w4")!.yes[0].reportScheduleId,
    ).toBe("sch1");
    expect(s.schedules).toHaveLength(1);
    expect(s.cases).toEqual(originalCases);
    expect(validateStored(s)).toBe(true);
    const monday = Date.parse("2026-12-07T09:00:00+08:00");
    const first = applyCommand(
      s,
      { type: "workflow.due", at: iso(monday) },
      monday,
    ).state;
    expect(first.reports).toHaveLength(s.reports.length + 1);
    expect(first.reports[0].config).toMatchObject({
      from: "2026-11-30",
      to: "2026-12-06",
    });
    const second = applyCommand(
      first,
      { type: "workflow.due", at: iso(monday + DAY) },
      monday + DAY,
    ).state;
    expect(second.reports).toHaveLength(first.reports.length);
    const pause = makeSeed(now);
    pause.schedules[0].active = false;
    expect(
      applyCommand(pause, { type: "workflow.due", at: iso(monday) }, monday)
        .state.reports,
    ).toHaveLength(pause.reports.length);
  });

  it("preserves unmatched legacy schedules and completed calendar periods", () => {
    const s = makeSeed(now);
    s.workflows.find((w) => w.id === "w4")!.schedule = "Friday 14:30";
    normalizeReportSchedules(s);
    normalizeReportSchedules(s);
    expect(s.schedules).toHaveLength(2);
    const occurrence = scheduleOccurrence(
      { ...s.schedules[0], frequency: "Monthly", day: "5" },
      "2026-12-05T02:00:00.000Z",
    );
    expect(occurrence).toMatchObject({ from: "2026-11-01", to: "2026-11-30" });
  });

  it("processes each follow-up once and deduplicates effects from overlapping rules", () => {
    const s = makeSeed(now);
    s.workflows = s.workflows.filter((w) => w.id === "w3");
    s.workflows.push({
      ...structuredClone(s.workflows[0]),
      id: "duplicate-rule",
    });
    const c = s.cases.find((c) => c.status === "In Progress")!;
    const action = (id: string): ActionItem => ({
      id,
      caseId: c.id,
      title: id,
      type: "Follow-up",
      agentId: c.agentId,
      departmentId: c.departmentId,
      priority: "Medium",
      dueAt: iso(now - 1000),
      status: "Pending",
      notes: "",
    });
    s.actions = [action("one"), action("two")];
    const first = applyCommand(
      s,
      { type: "workflow.due", at: iso(now) },
      now,
    ).state;
    expect(
      first.executions.filter(
        (e) => e.result === "Success" && e.trigger === "Follow-up date reached",
      ),
    ).toHaveLength(4);
    expect(
      first.notices.filter((n) => n.title === "Notify assigned employee"),
    ).toHaveLength(2);
    const second = applyCommand(
      first,
      { type: "workflow.due", at: iso(now + 1000) },
      now + 1000,
    ).state;
    expect(second.notices).toHaveLength(first.notices.length);
  });
});

describe("account and office boundaries", () => {
  it("allows self-profile edits for every role without administrative changes", () => {
    for (const id of ["u1", "u2", "u3", "u11", "u12"]) {
      const s = makeSeed(now);
      s.currentUserId = id;
      const original = s.employees.find((u) => u.id === id)!;
      const result = applyCommand(
        s,
        {
          type: "profile.update",
          name: "Updated identity",
          email: "profile@example.com",
        },
        now,
      ).state;
      expect(result.employees.find((u) => u.id === id)).toEqual({
        ...original,
        name: "Updated identity",
        email: "profile@example.com",
      });
      expect(result.permissions).toEqual(s.permissions);
    }
  });

  it("blocks a partner from retargeting another office's endorsement on a shared case", () => {
    const s = makeSeed(now);
    s.currentUserId = "u11";
    const foreign = s.endorsements.find((e) => e.officeId !== "o1")!;
    s.endorsements.push({ ...foreign, id: "own-office", officeId: "o1" });
    expect(() =>
      applyCommand(
        s,
        {
          type: "endorsement.save",
          record: {
            ...foreign,
            officeId: "o1",
            response: "Attempt",
            status: "Responded",
          },
        },
        now,
      ),
    ).toThrow(/another office/);
    expect(visibleEndorsements(s).every((e) => e.officeId === "o1")).toBe(true);
  });

  it("keeps administrative account saves from overwriting operational changes", () => {
    const s = makeSeed(now);
    const user = structuredClone(s.employees.find((u) => u.id === "u3")!);
    const updated = applyCommand(
      s,
      {
        type: "employee.update",
        id: user.id,
        patch: { availability: "On Leave", capacity: 19, schedule: "Tuesday" },
      },
      now,
    ).state;
    const saved = applyCommand(
      updated,
      { type: "user.save", record: { ...user, name: "Updated name" } },
      now,
    ).state;
    expect(saved.employees.find((u) => u.id === user.id)).toMatchObject({
      name: "Updated name",
      availability: "On Leave",
      capacity: 19,
      schedule: "Tuesday",
    });
    expect(staffingInputs(saved, now).employees).toBe(5);
    expect(s.employees.find((u) => u.id === user.id)?.capacity).toBe(
      user.capacity,
    );
  });

  it("restricts saved snapshots for scoped roles without deleting history", () => {
    let s = makeSeed(now);
    s.currentUserId = "u3";
    s.permissions["CCR Agent"].reports = ["View", "Create", "Export"];
    const result = applyCommand(
      s,
      { type: "report.generate", config, format: "CSV" },
      now,
    );
    s = result.state;
    expect(visibleReports(s).map((r) => r.id)).toEqual([result.id]);
    expect(s.reports).toHaveLength(11);
    expect(
      reportData(s, { ...config, type: "Individual Productivity Report" }, now)
        .rows,
    ).toHaveLength(1);
    s.currentUserId = "u4";
    expect(visibleReports(s)).toHaveLength(0);
  });
});

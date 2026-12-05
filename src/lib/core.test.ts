import { describe, expect, it } from "vitest";
import { makeSeed } from "./seed";
import { applyCommand, type Command } from "./engine";
import {
  capacity,
  CAPACITY_DEFAULTS,
  forecast,
  metrics,
  reportData,
  suggestedAgent,
  visibleCases,
} from "./selectors";
import { DAY, iso, localDay, periodRange, slaDeadline } from "./dates";
import { validateStored } from "./store";
import type { CaseInput, Resolution } from "./types";
const now = Date.parse("2026-12-05T02:00:00Z");
const input: CaseInput = {
  subject: "Review an unexpected billing charge",
  description:
    "Customer requests review of a duplicate adjustment in the latest statement.",
  firstName: "Mika",
  lastName: "Villanueva",
  email: "mika@example.com",
  phone: "09170001234",
  category: "Billing Concern",
  source: "Email",
  priority: "Medium",
  agentId: "",
  departmentId: "d2",
  receivedAt: iso(now),
  dueAt: "",
};
const resolution: Resolution = {
  summary: "Duplicate charge reversed.",
  rootCause: "Duplicate account posting.",
  finalAction: "Adjustment posted and customer informed.",
  closingNotes: "Confirmed.",
};
describe("connected demo data", () => {
  it("provides every required sample entity and unique, linked records", () => {
    const s = makeSeed(now);
    expect(s.cases).toHaveLength(360);
    expect(s.employees).toHaveLength(12);
    expect(s.departments).toHaveLength(4);
    expect(s.offices).toHaveLength(5);
    expect(s.endorsements).toHaveLength(30);
    expect(s.actions.filter((a) => a.type === "Follow-up")).toHaveLength(25);
    expect(
      s.actions.filter((a) => a.type === "Task" && a.status === "Pending"),
    ).toHaveLength(20);
    expect(s.workflows).toHaveLength(6);
    expect(s.reports).toHaveLength(10);
    expect(s.processes).toHaveLength(5);
    expect(new Set(s.cases.map((c) => c.id)).size).toBe(360);
    expect(
      Math.min(...s.cases.map((c) => Date.parse(c.receivedAt))),
    ).toBeLessThan(now - 180 * DAY);
    expect(validateStored(JSON.parse(JSON.stringify(s)))).toBe(true);
  });
  it("rejects invalid persisted versions and broken case links", () => {
    const s = makeSeed(now);
    expect(validateStored({ ...s, version: 99 })).toBe(false);
    s.actions[0].caseId = "missing";
    expect(validateStored(s)).toBe(false);
  });
});
describe("Manila calendar rules", () => {
  it("uses Monday as the weekly boundary in Manila", () => {
    expect(
      periodRange("Weekly", Date.parse("2026-11-30T00:01:00+08:00")),
    ).toEqual({ from: "2026-11-30", to: "2026-11-30" });
    expect(localDay("2026-12-04T17:00:00Z")).toBe("2026-12-05");
  });
  it("excludes weekends for business-day deadlines", () => {
    const policy = {
      id: "test",
      category: "Billing Concern",
      priority: "Medium" as const,
      days: 1,
      mode: "business" as const,
      enabled: true,
    };
    expect(slaDeadline("2026-12-04T08:00:00.000Z", policy)).toBe(
      "2026-12-07T08:00:00.000Z",
    );
    expect(
      slaDeadline("2026-12-04T08:00:00.000Z", { ...policy, mode: "calendar" }),
    ).toBe("2026-12-05T08:00:00.000Z");
  });
});
describe("case lifecycle and shared effects", () => {
  it("completes the billing endorsement-to-report journey without losing history", () => {
    let s = makeSeed(now);
    expect(suggestedAgent(s, "d2")).toBeDefined();
    const result = applyCommand(s, { type: "case.create", input }, now);
    s = result.state;
    const id = result.id!;
    expect(s.cases.find((c) => c.id === id)?.status).toBe("Assigned");
    expect(s.cases.find((c) => c.id === id)?.agentId).toBeTruthy();
    const run = (command: Command, offset = 1) => {
      s = applyCommand(s, command, now + offset * 60000).state;
    };
    run({ type: "case.transition", id, status: "In Progress" });
    run(
      {
        type: "endorsement.save",
        record: {
          id: "demo-end",
          caseId: id,
          officeId: "o1",
          endorsedBy: s.currentUserId,
          reason: "Verify billing charge",
          createdAt: iso(now),
          dueAt: iso(now + 3 * DAY),
          status: "Pending",
          response: "",
        },
      },
      2,
    );
    expect(s.cases.find((c) => c.id === id)?.status).toBe("Endorsed");
    run(
      {
        type: "action.save",
        record: {
          id: "demo-follow",
          caseId: id,
          title: "Follow up with Billing",
          type: "Follow-up",
          agentId: s.cases.find((c) => c.id === id)!.agentId,
          departmentId: "d2",
          priority: "Medium",
          dueAt: iso(now + DAY),
          status: "Pending",
          notes: "",
        },
      },
      3,
    );
    run(
      {
        type: "endorsement.save",
        record: {
          ...s.endorsements.find((e) => e.id === "demo-end")!,
          status: "Responded",
          response: "Duplicate charge confirmed and reversed.",
        },
      },
      4,
    );
    expect(
      s.actions.some(
        (a) =>
          a.caseId === id &&
          a.title === "Review partner response and record resolution",
      ),
    ).toBe(true);
    run({ type: "case.transition", id, status: "Resolved", resolution }, 5);
    run({ type: "case.transition", id, status: "Closed" }, 6);
    expect(
      s.actions
        .filter((a) => a.caseId === id)
        .every((a) => a.status === "Completed"),
    ).toBe(true);
    const config = {
      name: "Demo report",
      type: "Monthly Operations Report",
      ...periodRange("Monthly", now),
      departmentId: "",
      agentId: "",
      category: "",
      status: "",
      priority: "",
      columns: [],
      charts: true,
    };
    const report = reportData(s, config);
    expect(
      report.rows.some((r) => r["Case ID"] === id && r.Status === "Closed"),
    ).toBe(true);
    const historic = metrics(
      s,
      { ...periodRange("Monthly", now) },
      now + 6 * 60000,
    );
    run({ type: "case.transition", id, status: "Reopened" }, 7);
    expect(
      metrics(s, { ...periodRange("Monthly", now) }, now + 6 * 60000).pending,
    ).toBe(historic.pending);
    expect(
      metrics(s, { ...periodRange("Monthly", now) }, now + 7 * 60000).pending,
    ).toBe(historic.pending + 1);
    expect(s.events.filter((e) => e.caseId === id).length).toBeGreaterThan(7);
  });
  it("rejects invalid transitions and leaves bulk updates atomic", () => {
    const s = makeSeed(now);
    const assigned = s.cases.find((c) => c.status === "Assigned")!;
    const closed = s.cases.find((c) => c.status === "Closed")!;
    expect(() =>
      applyCommand(
        s,
        {
          type: "case.bulk",
          ids: [assigned.id, closed.id],
          status: "In Progress",
        },
        now,
      ),
    ).toThrow();
    expect(s.cases.find((c) => c.id === assigned.id)?.status).toBe("Assigned");
    expect(() =>
      applyCommand(
        s,
        {
          type: "case.transition",
          id: assigned.id,
          status: "Resolved",
          resolution,
        },
        now,
      ),
    ).toThrow();
  });
  it("keeps agents scoped and management read-only", () => {
    const s = makeSeed(now);
    s.currentUserId = "u3";
    expect(visibleCases(s).every((c) => c.agentId === "u3")).toBe(true);
    const other = s.cases.find((c) => c.agentId && c.agentId !== "u3")!;
    expect(() =>
      applyCommand(
        s,
        { type: "note.add", caseId: other.id, text: "Unauthorized" },
        now,
      ),
    ).toThrow();
    s.currentUserId = "u12";
    expect(() =>
      applyCommand(s, { type: "case.create", input }, now),
    ).toThrow();
    s.currentUserId = "u11";
    expect(
      visibleCases(s).every((c) =>
        s.endorsements.some((e) => e.caseId === c.id && e.officeId === "o1"),
      ),
    ).toBe(true);
  });
  it("validates imports and excludes records with no SLA from compliance", () => {
    const s = makeSeed(now);
    expect(() =>
      applyCommand(
        s,
        { type: "case.create", input: { ...input, email: "not an email" } },
        now,
      ),
    ).toThrow();
    expect(() =>
      applyCommand(
        s,
        { type: "case.create", input: { ...input, receivedAt: "invalid" } },
        now,
      ),
    ).toThrow();
    s.cases.forEach((c) => (c.sla = null));
    expect(metrics(s, periodRange("Yearly", now), now).slaRate).toBeNull();
  });
  it("deduplicates time-based simulations", () => {
    const s = makeSeed(now);
    const first = applyCommand(
      s,
      { type: "workflow.due", at: iso(now) },
      now,
    ).state;
    const second = applyCommand(
      first,
      { type: "workflow.due", at: iso(now) },
      now,
    ).state;
    expect(second.executions.length).toBe(first.executions.length);
    expect(second.reports.length).toBe(first.reports.length);
  });
});
describe("capacity and forecasting", () => {
  it("matches the specified staffing example and rejects invalid assumptions", () => {
    const r = capacity(CAPACITY_DEFAULTS);
    expect(r.perEmployee).toBeCloseTo(14.4);
    expect(r.total).toBe(72);
    expect(r.required).toBe(11);
    expect(r.shortage).toBe(6);
    expect(() => capacity({ ...CAPACITY_DEFAULTS, handling: 0 })).toThrow();
    expect(
      capacity({ ...CAPACITY_DEFAULTS, backlog: 100, clearance: 20 }).workload,
    ).toBe(150);
  });
  it("uses zero-volume days and updates forecasts from shared case data", () => {
    const s = makeSeed(now);
    s.cases = [];
    s.events = [];
    const zero = forecast(s, 7, 7, "", "", now);
    expect(zero.average).toBe(0);
    s.cases = [
      {
        ...input,
        id: "test",
        status: "New",
        agentId: "",
        sla: null,
        createdBy: "u1",
        dueAt: iso(now + DAY),
        receivedAt: iso(now - DAY),
      },
    ];
    const fc = forecast(s, 7, 7, "", "", now);
    expect(fc.average).toBeCloseTo(1 / 7);
    expect(fc.total).toBeCloseTo(1);
    expect(fc.future).toHaveLength(7);
  });
});

describe("workflow event propagation and SLA history", () => {
  it("runs assignment rules after automatic assignment, once per transaction", () => {
    const s = makeSeed(now);
    s.workflows.push({
      id: "assignment-check",
      name: "Assignment follow-through",
      description: "Create a follow-up after assignment",
      trigger: "Case assigned",
      field: "Department",
      operator: "is",
      value: "Any",
      yes: [
        { type: "Create action item", value: "Investigate new assignment" },
      ],
      no: [],
      active: true,
      createdBy: "u1",
      schedule: "",
    });
    const result = applyCommand(s, { type: "case.create", input }, now);
    expect(
      result.state.actions.filter(
        (a) =>
          a.caseId === result.id && a.title === "Investigate new assignment",
      ),
    ).toHaveLength(1);
  });
  it("preserves existing policy snapshots when a future SLA policy changes", () => {
    const s = makeSeed(now);
    const policy = s.policies.find(
      (p) => p.category === "Billing Concern" && p.priority === "Medium",
    )!;
    const existing = s.cases.find((c) => c.sla?.id === policy.id)!;
    const original = existing.sla!.days;
    const updated = applyCommand(
      s,
      { type: "policy.save", record: { ...policy, days: 9 } },
      now,
    ).state;
    expect(updated.cases.find((c) => c.id === existing.id)?.sla?.days).toBe(
      original,
    );
    const created = applyCommand(updated, { type: "case.create", input }, now);
    expect(
      created.state.cases.find((c) => c.id === created.id)?.sla?.days,
    ).toBe(9);
  });
});

describe("persistence recovery", () => {
  it("rejects malformed nested records and settings", () => {
    const s = makeSeed(now);
    expect(validateStored({ ...s, notices: [{ id: "broken" }] })).toBe(false);
    expect(
      validateStored({
        ...s,
        settings: { timezone: "Asia/Manila", workingDays: [1] },
      }),
    ).toBe(false);
    expect(s.events.every((e) => e.at <= iso(now))).toBe(true);
  });
});

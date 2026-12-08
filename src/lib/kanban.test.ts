import { expect, it } from "vitest";
import { DAY, iso } from "./dates";
import { applyCommand } from "./engine";
import { makeSeed } from "./seed";
import { snapshotAt, sortKanbanCases } from "./selectors";
import { validateStored } from "./store";
import type { AppState, CaseRecord, Status } from "./types";

const now = Date.parse("2026-12-07T01:00:00Z");

function fixture(...statuses: Status[]) {
  const state = makeSeed(now);
  state.cases = state.cases.slice(0, statuses.length).map((record, index) => ({
    ...record,
    status: statuses[index],
    receivedAt: iso(now - (8 - index) * DAY),
    dueAt: iso(now + DAY),
  }));
  state.events = [];
  state.actions = [];
  state.endorsements = [];
  state.workflows = [];
  state.schedules = [];
  return state;
}

function column(state: AppState, status: Status, cutoff?: string) {
  const rows = state.cases
    .map((record) => (cutoff ? snapshotAt(state, record, cutoff) : record))
    .filter((record): record is CaseRecord => record?.status === status);
  return sortKanbanCases(state, rows, cutoff).map((record) => record.id);
}

it("uses received dates for legacy cases and keeps equal dates independent of the Table order", () => {
  const state = fixture("New", "New", "New");
  const [first, second, third] = state.cases;
  second.receivedAt = third.receivedAt;
  state.events.push({
    id: "created",
    caseId: first.id,
    at: iso(now),
    kind: "created",
    actorId: state.currentUserId,
    text: "Case received",
    snapshot: first,
  });
  expect(
    sortKanbanCases(state, [...state.cases].reverse()).map((c) => c.id),
  ).toEqual([second.id, third.id, first.id]);
});

it("ranks successive moves and re-entry ahead of earlier entries without moving edited cards", () => {
  let state = fixture("In Progress", "In Progress", "Pending", "Pending");
  const [first, second, older, newer] = state.cases;
  const move = (id: string, status: Status, offset: number) => {
    state = applyCommand(
      state,
      { type: "case.transition", id, status },
      now + offset,
    ).state;
  };
  move(first.id, "Pending", 1);
  expect(column(state, "Pending")).toEqual([first.id, newer.id, older.id]);
  move(second.id, "Pending", 2);
  expect(column(state, "Pending")).toEqual([
    second.id,
    first.id,
    newer.id,
    older.id,
  ]);
  move(first.id, "In Progress", 3);
  move(first.id, "Pending", 4);
  state = applyCommand(
    state,
    { type: "case.edit", id: second.id, patch: { subject: "Edited case" } },
    now + 5,
  ).state;
  expect(column(state, "Pending")).toEqual([
    first.id,
    second.id,
    newer.id,
    older.id,
  ]);
});

it("orders same-time bulk changes by event order and preserves order on a rejected batch", () => {
  const state = fixture("In Progress", "In Progress", "Pending");
  const [first, second, existing] = state.cases;
  expect(() =>
    applyCommand(
      state,
      { type: "case.bulk", ids: [first.id, existing.id], status: "Pending" },
      now,
    ),
  ).toThrow("Cannot move Pending to Pending.");
  expect(state.events).toHaveLength(0);
  expect(column(state, "Pending")).toEqual([existing.id]);

  const moved = applyCommand(
    state,
    { type: "case.bulk", ids: [second.id, first.id], status: "Pending" },
    now,
  ).state;
  expect(column(moved, "Pending")).toEqual([first.id, second.id, existing.id]);
});

it("distinguishes initial assignment and endorsement from same-status updates with incomplete history", () => {
  let state = fixture("New", "Assigned", "Endorsed", "Endorsed", "In Progress");
  const [incoming, assigned, endorsed, laterEndorsed, investigating] =
    state.cases;
  const [agent, anotherAgent] = state.employees.filter(
    (user) => user.role === "CCR Agent" && user.active,
  );
  state = applyCommand(
    state,
    {
      type: "case.assign",
      id: incoming.id,
      agentId: agent.id,
      departmentId: agent.departmentId,
    },
    now,
  ).state;
  state = applyCommand(
    state,
    {
      type: "case.assign",
      id: assigned.id,
      agentId: anotherAgent.id,
      departmentId: anotherAgent.departmentId,
    },
    now + 1,
  ).state;
  const endorse = (id: string, time: number) =>
    applyCommand(
      state,
      {
        type: "endorsement.save",
        record: {
          id: "endorsement-" + id,
          caseId: id,
          officeId: state.offices[0].id,
          endorsedBy: state.currentUserId,
          reason: "Partner review",
          response: "",
          status: "Pending",
          createdAt: iso(time),
          dueAt: iso(time + DAY),
        },
      },
      time,
    ).state;
  state = endorse(endorsed.id, now + 2);
  expect(column(state, "Assigned")).toEqual([incoming.id, assigned.id]);
  expect(column(state, "Endorsed")).toEqual([laterEndorsed.id, endorsed.id]);
  state = endorse(investigating.id, now + 3);
  expect(column(state, "Endorsed")).toEqual([
    investigating.id,
    laterEndorsed.id,
    endorsed.id,
  ]);
});

it("separates simulation time from applied time, preserves both after reload and ignores rolled-back moves", () => {
  let state = fixture("In Progress", "In Progress", "In Progress");
  const [manual, backdated, future] = state.cases;
  const [template] = makeSeed(now).workflows;
  state.workflows = [
    {
      ...template,
      trigger: "Case becomes overdue",
      field: "Case status",
      operator: "eq",
      value: "In Progress",
      yes: [{ type: "Update case status", value: "Pending" }],
    },
  ];
  const rule = state.workflows[0];
  backdated.dueAt = iso(now - 2 * DAY);
  state.events = state.cases.map((record) => ({
    id: "baseline-" + record.id,
    caseId: record.id,
    at: record.receivedAt,
    actorId: state.currentUserId,
    kind: "note",
    text: "Existing case",
    snapshot: {
      status: record.status,
      agentId: record.agentId,
      departmentId: record.departmentId,
      priority: record.priority,
    },
  }));
  state = applyCommand(
    state,
    { type: "case.transition", id: manual.id, status: "Pending" },
    now,
  ).state;
  const pastTime = iso(now - DAY);
  state = applyCommand(
    state,
    { type: "workflow.due", at: pastTime },
    now + 1,
  ).state;
  expect(column(state, "Pending")).toEqual([backdated.id, manual.id]);
  expect(state.events.at(-1)).toMatchObject({
    at: pastTime,
    appliedAt: iso(now + 1),
  });

  const futureTime = iso(now + DAY);
  state = applyCommand(
    state,
    { type: "workflow.run", id: rule.id, caseId: future.id, at: futureTime },
    now + 2,
  ).state;
  expect(column(state, "Pending")).toEqual([
    future.id,
    backdated.id,
    manual.id,
  ]);
  expect(column(state, "Pending", iso(now + 3))).toEqual([
    manual.id,
    backdated.id,
  ]);
  state = applyCommand(
    state,
    { type: "case.bulk", ids: [manual.id], status: "In Progress" },
    now + 3,
  ).state;
  state.workflows[0].yes.push({ type: "Update case status", value: "Closed" });
  const failed = applyCommand(
    state,
    { type: "workflow.run", id: rule.id, caseId: manual.id, at: futureTime },
    now + 4,
  ).state;
  expect(failed.executions[0].result).toBe("Failed");
  expect(failed.events).toEqual(state.events);
  expect(column(failed, "Pending")).toEqual([future.id, backdated.id]);
  state = applyCommand(
    failed,
    { type: "case.transition", id: manual.id, status: "Pending" },
    now + 5,
  ).state;
  const restored: unknown = JSON.parse(JSON.stringify(state));
  expect(validateStored(restored)).toBe(true);
  expect(column(restored as AppState, "Pending")).toEqual([
    manual.id,
    future.id,
    backdated.id,
  ]);
});

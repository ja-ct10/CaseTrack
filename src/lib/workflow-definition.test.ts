import { describe, expect, it } from "vitest";
import { applyCommand } from "./engine";
import { makeSeed } from "./seed";
import { normalizeReportSchedules } from "./scheduling";
import type { AppState, WorkflowCondition } from "./types";
import {
  conditionOperatorOptions,
  formatCondition,
  validateCondition,
  validateWorkflow,
} from "./workflow-definition";

const at = "2026-12-05T02:00:00.000Z";
const now = Date.parse(at);

function branchFixture() {
  const state = makeSeed(now);
  const sample = state.cases[0];
  const miguel = state.employees.find(
    (employee) => employee.name === "Miguel Santos",
  )!;
  Object.assign(sample, {
    status: "Assigned",
    priority: "Critical",
    category: "Billing Concern",
    agentId: miguel.id,
    departmentId: miguel.departmentId,
    receivedAt: "2026-11-28T02:00:00.000Z",
    dueAt: "2026-12-04T02:00:00.000Z",
  });
  state.cases = [sample];
  state.endorsements = [
    { ...state.endorsements[0], caseId: sample.id, status: "Pending" },
  ];
  state.actions = [];
  return { state, sample, miguel };
}

function installRule(
  state: AppState,
  condition: WorkflowCondition,
  trigger = "Case priority changed",
) {
  const workflow = {
    ...state.workflows[0],
    ...condition,
    trigger,
    yes: [{ type: "Create action item", value: "TRUE branch ran" }],
    no: [{ type: "Create action item", value: "FALSE branch ran" }],
  };
  state.workflows = [workflow];
  return workflow;
}

function runRule(state: AppState, condition: WorkflowCondition) {
  const workflow = installRule(state, condition);
  return applyCommand(
    state,
    {
      type: "workflow.run",
      id: workflow.id,
      caseId: state.cases[0].id,
      at,
    },
    now,
  ).state;
}

describe("workflow definition validation", () => {
  it("accepts existing records and preserves the active state and branch order", () => {
    const state = normalizeReportSchedules(makeSeed());
    for (const workflow of state.workflows)
      expect(validateWorkflow(state, workflow)).toEqual([]);
    const workflow = state.workflows[0];
    const record = {
      ...workflow,
      no: [
        { type: "Notify supervisor", value: "" },
        { type: "Escalate case", value: "" },
      ],
    };
    const result = applyCommand(state, {
      type: "workflow.save",
      record,
      intent: "edit",
    });
    expect(result.state.workflows[0]).toEqual(record);
    expect(result.state.executions).toEqual(state.executions);
  });

  it("returns field and branch issues for unsupported and incomplete configurations", () => {
    const state = makeSeed();
    const record = {
      ...state.workflows[0],
      name: "",
      field: "Case age",
      value: "",
      yes: [{ type: "Unsupported action", value: "" }],
      no: [{ type: "Change case priority", value: "" }],
    };
    expect(validateWorkflow(state, record)).toEqual([
      expect.objectContaining({ step: "details", field: "name" }),
      expect.objectContaining({ step: "condition", field: "value" }),
      expect.objectContaining({ step: "yes", index: 0, field: "type" }),
      expect.objectContaining({ step: "no", index: 0, field: "value" }),
    ]);
    expect(() =>
      applyCommand(state, { type: "workflow.save", record }),
    ).toThrow("Name the workflow.");
  });

  it("blocks scheduled case actions on TRUE and retains FALSE for manual testing", () => {
    const state = normalizeReportSchedules(makeSeed());
    const record = { ...state.workflows.find(({ id }) => id === "w4")! };
    const action = { type: "Notify supervisor", value: "" };
    expect(validateWorkflow(state, { ...record, no: [action] })).toEqual([]);
    expect(
      validateWorkflow(state, { ...record, yes: [...record.yes, action] }),
    ).toEqual([
      expect.objectContaining({ step: "yes", index: 1, field: "type" }),
    ]);
    expect(
      validateWorkflow(state, {
        ...record,
        yes: [{ ...record.yes[0], reportScheduleId: "deleted" }],
      }),
    ).toEqual([
      expect.objectContaining({ step: "yes", field: "reportScheduleId" }),
    ]);
  });

  it("permits pausing a legacy rule and rejects saving a deleted edit", () => {
    const state = makeSeed();
    const workflow = state.workflows[0];
    workflow.yes = [];
    const paused = applyCommand(state, {
      type: "workflow.save",
      record: workflow,
      intent: "pause",
    });
    expect(paused.state.workflows[0]).toEqual({ ...workflow, active: false });
    const deleted = applyCommand(state, {
      type: "workflow.delete",
      id: workflow.id,
    });
    expect(() =>
      applyCommand(deleted.state, {
        type: "workflow.save",
        record: workflow,
        intent: "edit",
      }),
    ).toThrow("Workflow not found.");
  });
});

describe("workflow conditions", () => {
  it("uses equality and inequality for each categorical and reference field", () => {
    const { state, sample } = branchFixture();
    const choices = [
      ["Case category", sample.category],
      ["Case priority", sample.priority],
      ["Case status", sample.status],
      ["Department", sample.departmentId],
      ["Assigned department", sample.departmentId],
      ["Assigned agent", sample.agentId],
      [
        "SLA status",
        sample.sla
          ? sample.dueAt < at
            ? "Overdue"
            : "Within SLA"
          : "No policy",
      ],
      ["Endorsement status", "Pending"],
    ];
    for (const [field, value] of choices) {
      expect(
        conditionOperatorOptions(field).map((option) => option.label),
      ).toEqual(["is", "is not"]);
      expect(
        validateCondition(state, { field, value, operator: "gte" }),
      ).toMatchObject([{ field: "operator" }]);
      for (const [operator, expected] of [
        ["eq", "TRUE"],
        ["neq", "FALSE"],
      ] as const) {
        const config = { field, operator, value };
        expect(validateCondition(state, config)).toEqual([]);
        expect(
          runRule(state, config).actions.map((action) => action.title),
        ).toEqual([expected + " branch ran"]);
      }
    }
  });

  it("compares numbers, including equality at strict and inclusive boundaries", () => {
    const { state, miguel } = branchFixture();
    miguel.capacity = 0.8;
    for (const [field, value, lower, higher] of [
      ["Case age", "7.0", "2", "10"],
      ["Employee workload", "125.0", "90.5", "130.25"],
    ]) {
      expect(
        conditionOperatorOptions(field).map((option) => option.label),
      ).toEqual([
        "is equal to",
        "is greater than",
        "is less than",
        "is at least",
        "is at most",
      ]);
      for (const [operator, target, expected] of [
        ["num_eq", value, "TRUE"],
        ["gt", lower, "TRUE"],
        ["gt", value, "FALSE"],
        ["lt", higher, "TRUE"],
        ["lt", value, "FALSE"],
        ["gte", value, "TRUE"],
        ["gte", higher, "FALSE"],
        ["lte", value, "TRUE"],
        ["lte", lower, "FALSE"],
      ] as const) {
        expect(
          runRule(state, { field, operator, value: target }).actions[0]?.title,
        ).toBe(expected + " branch ran");
      }
    }
    miguel.capacity = 8;
    expect(
      runRule(state, {
        field: "Employee workload",
        operator: "num_eq",
        value: "12.5",
      }).actions[0]?.title,
    ).toBe("TRUE branch ran");
    miguel.capacity = 100;
    state.cases = Array.from({ length: 29 }, (_, index) => ({
      ...state.cases[0],
      id: "workload-" + index,
    }));
    expect(
      runRule(state, {
        field: "Employee workload",
        operator: "num_eq",
        value: "29",
      }).actions[0]?.title,
    ).toBe("TRUE branch ran");
    expect(
      runRule(state, {
        field: "Employee workload",
        operator: "equals",
        value: "29",
      }).actions[0]?.title,
    ).toBe("FALSE branch ran");
  });

  it("validates units and formats numbers and names without exposing IDs", () => {
    const { state, sample } = branchFixture();
    for (const [field, value] of [
      ["Case age", "-1"],
      ["Case age", "1.5"],
      ["Case age", "7 days"],
      ["Employee workload", ""],
      ["Employee workload", "-0.1"],
      ["Employee workload", "80%"],
      ["Employee workload", "Infinity"],
    ]) {
      expect(
        validateCondition(state, { field, operator: "num_eq", value }),
      ).toMatchObject([{ field: "value" }]);
    }
    for (const [config, summary] of [
      [
        { field: "Case age", operator: "gt", value: "7" },
        "is greater than 7 days",
      ],
      [{ field: "Case age", operator: "lte", value: "1" }, "is at most 1 day"],
      [
        { field: "Employee workload", operator: "gte", value: "80.5" },
        "is at least 80.5%",
      ],
      [
        { field: "Assigned agent", operator: "eq", value: sample.agentId },
        "is Miguel Santos",
      ],
      [
        { field: "Department", operator: "neq", value: "d1" },
        "is not Customer Advocacy",
      ],
      [
        { field: "Assigned agent", operator: "eq", value: "removed-id" },
        "Condition value is unavailable",
      ],
    ] as const) {
      expect(formatCondition(state, config).summary).toBe(summary);
    }
  });

  it("scopes special values to the relevant fields and negates their predicates", () => {
    const { state, sample } = branchFixture();
    sample.departmentId = "";
    sample.sla = null;
    state.endorsements = [];
    for (const [field, value, positive, negative] of [
      ["Department", "Any", /matches every case/, /matches no cases/],
      [
        "Case status",
        "Unresolved",
        /neither resolved nor closed/,
        /is resolved or closed/,
      ],
      [
        "SLA status",
        "No policy",
        /no SLA policy is assigned/,
        /an SLA policy is assigned/,
      ],
      [
        "Endorsement status",
        "None",
        /no matching endorsement/,
        /a matching endorsement exists/,
      ],
    ] as const) {
      for (const [operator, expected, wording] of [
        ["eq", "TRUE", positive],
        ["neq", "FALSE", negative],
      ] as const) {
        const config = { field, operator, value };
        expect(runRule(state, config).actions[0]?.title).toBe(
          expected + " branch ran",
        );
        expect(formatCondition(state, config).summary).toMatch(wording);
      }
    }
    for (const status of ["Resolved", "Closed"] as const) {
      sample.status = status;
      expect(
        runRule(state, {
          field: "Case status",
          operator: "neq",
          value: "Unresolved",
        }).actions[0]?.title,
      ).toBe("TRUE branch ran");
    }
    state.categories.push("Any");
    const literal = {
      field: "Case category",
      operator: "eq",
      value: "Any",
    } as const;
    expect(runRule(state, literal).actions[0]?.title).toBe("FALSE branch ran");
    expect(
      validateCondition(state, { ...literal, operator: "is" }),
    ).toMatchObject([{ field: "operator" }]);
  });

  it("evaluates the endorsement from the triggering event when the case has multiple endorsements", () => {
    const { state } = branchFixture();
    const other = { ...state.endorsements[0], id: "responding-endorsement" };
    state.endorsements.push(other);
    installRule(
      state,
      { field: "Endorsement status", operator: "eq", value: "Responded" },
      "Endorsement response received",
    );
    const result = applyCommand(
      state,
      {
        type: "endorsement.save",
        record: { ...other, status: "Responded", response: "Verified" },
      },
      now,
    ).state;
    expect(result.actions.map((action) => action.title)).toEqual([
      "TRUE branch ran",
    ]);
  });

  it("keeps compatible legacy comparisons and skips invalid case runs without changing cases or history", () => {
    const { state, sample } = branchFixture();
    for (const [operator, value] of [
      ["is", "7"],
      ["equals", "7"],
      ["greater than", "2"],
    ] as const) {
      expect(
        runRule(state, { field: "Case age", operator, value }).actions[0]
          ?.title,
      ).toBe("TRUE branch ran");
    }
    expect(
      validateCondition(state, {
        field: "Case age",
        operator: "equals",
        value: "7.0",
      }),
    ).toMatchObject([{ field: "operator" }]);
    const prior = runRule(state, {
      field: "Case priority",
      operator: "eq",
      value: "Critical",
    });
    const bad = installRule(prior, {
      field: "Case priority",
      operator: "greater than",
      value: "High",
    });
    const baseline = structuredClone(prior);
    const result = applyCommand(
      prior,
      { type: "workflow.run", id: bad.id, caseId: sample.id, at },
      now,
    ).state;
    expect(result.cases).toEqual(baseline.cases);
    expect(result.actions).toEqual(baseline.actions);
    expect(result.workflows).toEqual(baseline.workflows);
    expect(result.executions[0]).toMatchObject({
      result: "Skipped",
      details: expect.stringContaining("compatible operator"),
    });
    expect(result.executions.slice(1)).toEqual(baseline.executions);
    expect(() =>
      applyCommand(prior, { type: "workflow.save", record: bad }),
    ).toThrow("compatible operator");
    expect(prior).toEqual(baseline);

    const event = applyCommand(
      prior,
      { type: "case.edit", id: sample.id, patch: { priority: "Low" } },
      now,
    ).state;
    expect(event.executions[0]).toMatchObject({
      result: "Skipped",
      trigger: "Case priority changed",
    });
    expect(event.actions).toEqual(baseline.actions);
  });

  it("continues the scheduled TRUE branch without a case even for an invalid stored condition", () => {
    const state = normalizeReportSchedules(makeSeed(now));
    const scheduled = {
      ...state.workflows.find(({ id }) => id === "w4")!,
      operator: "greater than",
    } as const;
    state.workflows = [scheduled];
    const result = applyCommand(state, { type: "workflow.due", at }, now).state;
    expect(result.executions).toContainEqual(
      expect.objectContaining({
        workflowId: scheduled.id,
        caseId: "",
        result: "Success",
      }),
    );
    expect(result.cases).toEqual(state.cases);
  });
});

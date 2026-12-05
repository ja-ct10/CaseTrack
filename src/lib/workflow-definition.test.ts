import { describe, expect, it } from "vitest";
import { applyCommand } from "./engine";
import { makeSeed } from "./seed";
import { normalizeReportSchedules } from "./scheduling";
import { validateWorkflow } from "./workflow-definition";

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

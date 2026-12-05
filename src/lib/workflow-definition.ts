import { WEEKDAYS } from "./scheduling";
import {
  ACTION_TYPES,
  PRIORITIES,
  REPORT_TYPES,
  STATUSES,
  TRIGGERS,
  type AppState,
  type Workflow,
  type WorkflowAction,
} from "./types";

export const SCHEDULED_TRIGGER = "Scheduled time reached";
export const REPORT_ACTION = "Generate operational report";
export const DEFAULT_WORKFLOW_SCHEDULE = "Monday 08:00";
export const WORKFLOW_BRANCHES = ["yes", "no"] as const;
export type WorkflowBranch = (typeof WORKFLOW_BRANCHES)[number];
export const branchLabel = { yes: "TRUE", no: "FALSE" } as const;

export const CONDITION_FIELDS = [
  "Case category",
  "Case priority",
  "Case status",
  "Department",
  "Assigned agent",
  "Case age",
  "SLA status",
  "Employee workload",
  "Endorsement status",
] as const;
export const CONDITION_OPERATORS = ["equals", "greater than", "is"] as const;
export const STATUS_ACTION_OPTIONS = [
  "In Progress",
  "Pending",
  "Closed",
  "Reopened",
];

type Option = { value: string; label: string };
const options = (values: readonly string[]): Option[] =>
  values.map((value) => ({ value, label: value }));
const agents = (state: AppState) =>
  state.employees
    .filter((employee) => employee.role === "CCR Agent")
    .map(({ id, name }) => ({ value: id, label: name }));

export function conditionValueOptions(
  state: AppState,
  field: string,
): Option[] | undefined {
  switch (field) {
    case "Case category":
      return options(state.categories);
    case "Case priority":
      return options(PRIORITIES);
    case "Case status":
      return options(["Unresolved", ...STATUSES]);
    case "Department":
    case "Assigned department":
      return [
        { value: "Any", label: "Any" },
        ...state.departments.map(({ id, name }) => ({
          value: id,
          label: name,
        })),
      ];
    case "Assigned agent":
      return agents(state);
    case "SLA status":
      return options(["Overdue", "Within SLA", "No policy"]);
    case "Endorsement status":
      return options([
        "Pending",
        "Acknowledged",
        "In Progress",
        "Responded",
        "Completed",
        "None",
      ]);
    default:
      return undefined;
  }
}

const actionTextFields: Record<string, [string, string, string]> = {
  "Create action item": [
    "Action title",
    "Describe the action to complete",
    "Defaults to Create action item.",
  ],
  "Create follow-up": [
    "Follow-up title",
    "Describe the follow-up",
    "Defaults to Create follow-up.",
  ],
  "Notify assigned employee": [
    "Notification message",
    "Enter the employee notification message",
    "Defaults to the case subject.",
  ],
  "Notify supervisor": [
    "Notification message",
    "Enter the supervisor notification message",
    "Defaults to the case subject.",
  ],
  "Escalate case": [
    "Escalation reason",
    "Describe the reason for escalation",
    "Leave blank to use the default title and case subject.",
  ],
};

export function actionValueField(
  state: AppState,
  trigger: string,
  action: WorkflowAction,
) {
  const type = action.type;
  switch (type) {
    case "Assign case to agent":
      return {
        label: "Agent",
        options: [
          { value: "Suggested agent", label: "Suggested eligible agent" },
          ...agents(state),
        ],
        field: "value" as const,
      };
    case "Change case priority":
      return {
        label: "Priority",
        options: options(PRIORITIES),
        field: "value" as const,
      };
    case "Update case status":
      return {
        label: "Status",
        options: options([
          ...STATUS_ACTION_OPTIONS,
          ...(["Assigned", "Endorsed"].includes(action.value)
            ? [action.value]
            : []),
        ]),
        field: "value" as const,
      };
    case REPORT_ACTION:
      return trigger === SCHEDULED_TRIGGER || action.reportScheduleId
        ? {
            label: "Report schedule",
            options: state.schedules.map(({ id, name }) => ({
              value: id,
              label: name,
            })),
            field: "reportScheduleId" as const,
          }
        : {
            label: "Report type",
            options: options(REPORT_TYPES),
            field: "value" as const,
            defaultValue: "Weekly Performance Report",
          };
    default: {
      const [label = "Action text", placeholder = "", help = ""] =
        actionTextFields[type] ?? [];
      return { label, placeholder, help, field: "value" as const };
    }
  }
}

export function allowedWorkflowAction(
  trigger: string,
  branch: WorkflowBranch,
  type: string,
) {
  return (
    trigger !== SCHEDULED_TRIGGER || branch === "no" || type === REPORT_ACTION
  );
}

export function parseWorkflowSchedule(schedule: string) {
  const [day = "Monday", time = "08:00"] = (
    schedule || DEFAULT_WORKFLOW_SCHEDULE
  ).split(" ");
  return { day, time };
}

export function workflowUsesReportSchedule(workflow: Workflow) {
  return WORKFLOW_BRANCHES.some((branch) =>
    workflow[branch].some((action) => action.type === REPORT_ACTION),
  );
}

export type WorkflowIssue = {
  step: "details" | "trigger" | "condition" | "actions" | WorkflowBranch;
  index?: number;
  field: string;
  message: string;
};

export function validateWorkflow(
  state: AppState,
  workflow: Workflow,
): WorkflowIssue[] {
  const issues: WorkflowIssue[] = [];
  const scheduled = workflow.trigger === SCHEDULED_TRIGGER;
  if (!workflow.name.trim())
    issues.push({
      step: "details",
      field: "name",
      message: "Name the workflow.",
    });
  if (!TRIGGERS.includes(workflow.trigger))
    issues.push({
      step: "trigger",
      field: "trigger",
      message: "Choose a supported trigger.",
    });
  if (scheduled && !workflowUsesReportSchedule(workflow)) {
    const { day, time } = parseWorkflowSchedule(workflow.schedule);
    if (!WEEKDAYS.includes(day))
      issues.push({
        step: "trigger",
        field: "day",
        message: "Choose a day of the week.",
      });
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(time))
      issues.push({
        step: "trigger",
        field: "time",
        message: "Choose a valid Manila time.",
      });
  }
  const supportedField =
    CONDITION_FIELDS.some((field) => field === workflow.field) ||
    workflow.field === "Assigned department";
  if (!supportedField)
    issues.push({
      step: "condition",
      field: "field",
      message: "Choose a supported condition field.",
    });
  if (!CONDITION_OPERATORS.includes(workflow.operator))
    issues.push({
      step: "condition",
      field: "operator",
      message: "Choose a condition operator.",
    });
  if (supportedField) {
    const values = conditionValueOptions(state, workflow.field);
    if (values && !values.some((option) => option.value === workflow.value)) {
      issues.push({
        step: "condition",
        field: "value",
        message: "Choose a valid condition value.",
      });
    }
    if (
      !values &&
      (!workflow.value.trim() || !Number.isFinite(Number(workflow.value)))
    ) {
      issues.push({
        step: "condition",
        field: "value",
        message: "Enter a number.",
      });
    }
  }
  if (!workflow.yes.length && !workflow.no.length) {
    issues.push({
      step: "actions",
      field: "actions",
      message: "Add an action to the TRUE or FALSE branch.",
    });
  }
  const reportIds = new Set<string>();
  for (const branch of WORKFLOW_BRANCHES) {
    workflow[branch].forEach((action, index) => {
      if (!ACTION_TYPES.includes(action.type)) {
        issues.push({
          step: branch,
          index,
          field: "type",
          message: "Choose a supported action.",
        });
        return;
      }
      if (!allowedWorkflowAction(workflow.trigger, branch, action.type)) {
        issues.push({
          step: branch,
          index,
          field: "type",
          message:
            "Scheduled TRUE actions must generate an operational report.",
        });
      }
      const config = actionValueField(state, workflow.trigger, action);
      const value = action[config.field] || config.defaultValue;
      if (
        config.options &&
        !config.options.some((option) => option.value === value)
      ) {
        issues.push({
          step: branch,
          index,
          field: config.field,
          message:
            config.field === "reportScheduleId"
              ? "Choose a report schedule configured in Reports."
              : "Choose a valid " + config.label.toLowerCase() + ".",
        });
      } else if (scheduled && config.field === "reportScheduleId" && value) {
        reportIds.add(value);
      }
    });
  }
  if (reportIds.size > 1) {
    for (const branch of WORKFLOW_BRANCHES) {
      workflow[branch].forEach((action, index) => {
        if (
          action.type === REPORT_ACTION &&
          action.reportScheduleId &&
          reportIds.has(action.reportScheduleId)
        ) {
          issues.push({
            step: branch,
            index,
            field: "reportScheduleId",
            message: "Use one report schedule per scheduled workflow.",
          });
        }
      });
    }
  }
  return issues;
}

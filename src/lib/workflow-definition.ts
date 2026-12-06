import { WEEKDAYS } from "./scheduling";
import {
  ACTION_TYPES,
  PRIORITIES,
  REPORT_TYPES,
  STATUSES,
  TRIGGERS,
  type AppState,
  type ConditionOperator,
  type Workflow,
  type WorkflowAction,
  type WorkflowCondition,
} from "./types";

export const SCHEDULED_TRIGGER = "Scheduled time reached";
export const REPORT_ACTION = "Generate operational report";
export const DEFAULT_WORKFLOW_SCHEDULE = "Monday 08:00";
export const WORKFLOW_BRANCHES = ["yes", "no"] as const;
export type WorkflowBranch = (typeof WORKFLOW_BRANCHES)[number];
export const branchLabel = { yes: "TRUE", no: "FALSE" } as const;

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

type ConditionField =
  | { kind: "choice"; values: (state: AppState) => Option[]; reference?: true }
  | { kind: "number"; unit: "days" | "%"; step: 1 | "any" };

const conditionFields = {
  "Case category": {
    kind: "choice",
    values: (state) => options(state.categories),
  },
  "Case priority": { kind: "choice", values: () => options(PRIORITIES) },
  "Case status": {
    kind: "choice",
    values: () => options(["Unresolved", ...STATUSES]),
  },
  Department: {
    kind: "choice",
    reference: true,
    values: (state) => [
      { value: "Any", label: "Any" },
      ...state.departments.map(({ id, name }) => ({ value: id, label: name })),
    ],
  },
  "Assigned agent": { kind: "choice", values: agents, reference: true },
  "Case age": { kind: "number", unit: "days", step: 1 },
  "SLA status": {
    kind: "choice",
    values: () => options(["Overdue", "Within SLA", "No policy"]),
  },
  "Employee workload": { kind: "number", unit: "%", step: "any" },
  "Endorsement status": {
    kind: "choice",
    values: () =>
      options([
        "Pending",
        "Acknowledged",
        "In Progress",
        "Responded",
        "Completed",
        "None",
      ]),
  },
} satisfies Record<string, ConditionField>;

export const CONDITION_FIELDS = Object.keys(conditionFields);

export function conditionField(field: string): ConditionField | undefined {
  const name = field === "Assigned department" ? "Department" : field;
  return Object.hasOwn(conditionFields, name)
    ? conditionFields[name as keyof typeof conditionFields]
    : undefined;
}

type OperatorOption = { value: ConditionOperator; label: string };
const choiceOperators: readonly OperatorOption[] = [
  { value: "eq", label: "is" },
  { value: "neq", label: "is not" },
];
const numericOperators: readonly OperatorOption[] = [
  { value: "num_eq", label: "is equal to" },
  { value: "gt", label: "is greater than" },
  { value: "lt", label: "is less than" },
  { value: "gte", label: "is at least" },
  { value: "lte", label: "is at most" },
];

export function conditionOperatorOptions(
  field: string,
): readonly OperatorOption[] {
  const config = conditionField(field);
  if (!config) return [];
  return config.kind === "number" ? numericOperators : choiceOperators;
}

export function parseConditionNumber(
  config: ConditionField | undefined,
  raw: string,
) {
  const value = raw.trim();
  if (
    config?.kind !== "number" ||
    !/^-?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(value)
  )
    return undefined;
  const number = Number(value);
  if (
    !Number.isFinite(number) ||
    number < 0 ||
    (config.step === 1 && !Number.isInteger(number))
  )
    return undefined;
  return number;
}

export function resolvedConditionOperator({
  field,
  operator,
  value,
}: WorkflowCondition): ConditionOperator | undefined {
  const config = conditionField(field);
  if (operator === "equals" || operator === "is") {
    if (config?.kind === "number") {
      const number = parseConditionNumber(config, value);
      // Legacy numeric equality compared the exact string form of the case value.
      if (number !== undefined && String(number) !== value) return undefined;
      return "num_eq";
    }
    if (config?.kind !== "choice") return undefined;
    // In old rules these two strings acted as global predicates, even in custom categories.
    if (value === "Any" && config !== conditionFields.Department)
      return undefined;
    if (value === "Unresolved" && field !== "Case status") return undefined;
    return "eq";
  }
  const id = operator === "greater than" ? "gt" : operator;
  return conditionOperatorOptions(field).find((option) => option.value === id)
    ?.value;
}

function specialConditionSummary(
  field: string,
  value: string,
  negated: boolean,
) {
  switch (field) {
    case "Case status":
      if (value === "Unresolved")
        return negated
          ? "is resolved or closed"
          : "is unresolved (neither resolved nor closed)";
      break;
    case "Department":
    case "Assigned department":
      if (value === "Any")
        return negated
          ? "matches no cases"
          : "matches every case, including unassigned cases";
      break;
    case "SLA status":
      if (value === "No policy")
        return negated
          ? "is not “No policy” (an SLA policy is assigned)"
          : "is “No policy” (no SLA policy is assigned)";
      break;
    case "Endorsement status":
      if (value === "None")
        return negated
          ? "is not “None” (a matching endorsement exists)"
          : "is “None” (no matching endorsement)";
      break;
  }
}

export function formatCondition(state: AppState, condition: WorkflowCondition) {
  const { field, value } = condition;
  const label = field === "Assigned department" ? "Department" : field;
  const config = conditionField(field);
  if (!config) return { label, summary: "Choose a supported condition field" };
  const operatorId = resolvedConditionOperator(condition);
  const operator = conditionOperatorOptions(field).find(
    (option) => option.value === operatorId,
  );
  if (!operator) return { label, summary: "Choose a compatible operator" };
  const special = specialConditionSummary(
    field,
    value,
    operator.value === "neq",
  );
  if (special) return { label, summary: special };
  if (config.kind === "choice") {
    const choice = config
      .values(state)
      .find((option) => option.value === value);
    return {
      label,
      summary: choice
        ? operator.label + " " + choice.label
        : value
          ? "Condition value is unavailable"
          : "Choose a condition value",
    };
  }
  const number = parseConditionNumber(config, value);
  if (number === undefined)
    return { label, summary: "Enter a valid condition value" };
  const quantity =
    config.unit === "%"
      ? number + "%"
      : number + (number === 1 ? " day" : " days");
  return { label, summary: operator.label + " " + quantity };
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

export function validateCondition(
  state: AppState,
  condition: WorkflowCondition,
): WorkflowIssue[] {
  const { field, value } = condition;
  const config = conditionField(field);
  if (!config)
    return [
      {
        step: "condition",
        field: "field",
        message: "Choose a supported condition field.",
      },
    ];

  const issues: WorkflowIssue[] = [];
  if (!resolvedConditionOperator(condition))
    issues.push({
      step: "condition",
      field: "operator",
      message: "Choose a compatible operator for this condition.",
    });
  if (config.kind === "choice") {
    if (!config.values(state).some((option) => option.value === value))
      issues.push({
        step: "condition",
        field: "value",
        message: "Choose a valid condition value.",
      });
  } else if (parseConditionNumber(config, value) === undefined) {
    issues.push({
      step: "condition",
      field: "value",
      message:
        config.step === 1
          ? "Enter a non-negative whole number of days."
          : "Enter a non-negative percentage.",
    });
  }
  return issues;
}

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
  issues.push(...validateCondition(state, workflow));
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

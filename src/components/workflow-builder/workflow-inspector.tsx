import { useEffect, useId, useRef, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowDown, ArrowUp, Copy, ExternalLink, Trash2 } from "lucide-react";
import { Btn } from "../shared";
import { useDraftNavigation } from "./workflow-navigation";
import { moduleLink } from "@/lib/navigation";
import { WEEKDAYS } from "@/lib/scheduling";
import { can } from "@/lib/selectors";
import { ACTION_TYPES, TRIGGERS, type AppState } from "@/lib/types";
import {
  CONDITION_FIELDS,
  SCHEDULED_TRIGGER,
  actionValueField,
  allowedWorkflowAction,
  branchLabel,
  conditionField,
  conditionOperatorOptions,
  parseWorkflowSchedule,
  resolvedConditionOperator,
  workflowUsesReportSchedule,
  type WorkflowIssue,
} from "@/lib/workflow-definition";
import type {
  EditorAction,
  EditorSelection,
  WorkflowDraft,
} from "./workflow-editor";

type Choice = string | { value: string; label: string };
type ControlProps = {
  id: string;
  "data-field": string;
  "aria-required"?: boolean;
  "aria-invalid"?: boolean;
  "aria-describedby"?: string;
};

function InspectorField({
  field,
  label,
  required,
  help,
  errors,
  children,
}: {
  field: string;
  label: string;
  required?: boolean;
  help?: string;
  errors: WorkflowIssue[];
  children: (props: ControlProps) => ReactNode;
}) {
  const id = useId();
  const error = errors.find((issue) => issue.field === field)?.message;
  const description = [help && id + "-help", error && id + "-error"]
    .filter(Boolean)
    .join(" ");
  return (
    <div className="field workflow-inspector-field">
      <label className="field-label" htmlFor={id}>
        {label}
        {required && (
          <span className="required" aria-hidden="true">
            *
          </span>
        )}
      </label>
      {children({
        id,
        "data-field": field,
        "aria-required": required,
        "aria-invalid": !!error || undefined,
        "aria-describedby": description || undefined,
      })}
      {help && (
        <span className="workflow-field-help" id={id + "-help"}>
          {help}
        </span>
      )}
      {error && (
        <span className="field-error" id={id + "-error"}>
          {error}
        </span>
      )}
    </div>
  );
}

function ChoiceControl({
  control,
  value,
  options,
  placeholder,
  unavailableLabel,
  onChange,
}: {
  control: ControlProps;
  value: string;
  options: readonly Choice[];
  placeholder?: string;
  unavailableLabel?: string;
  onChange: (value: string) => void;
}) {
  const entries = options.map((option) =>
    typeof option === "string" ? { value: option, label: option } : option,
  );
  const missing = value && !entries.some((entry) => entry.value === value);
  return (
    <select
      className="input"
      {...control}
      value={value}
      onChange={(event) => onChange(event.target.value)}
    >
      {placeholder && <option value="">{placeholder}</option>}
      {missing && (
        <option value={value} disabled>
          {unavailableLabel ?? "Unavailable · " + value}
        </option>
      )}
      {entries.map((entry) => (
        <option key={entry.value} value={entry.value}>
          {entry.label}
        </option>
      ))}
    </select>
  );
}

export function WorkflowInspector({
  state,
  draft,
  selected,
  errors,
  focusField,
  patch,
  setTrigger,
  setCondition,
  changeAction,
  onRemove,
  onDuplicate,
  onMove,
  onBlur,
}: {
  state: AppState;
  draft: WorkflowDraft;
  selected: EditorSelection;
  errors: WorkflowIssue[];
  focusField: { name: string } | null;
  patch: (patch: Partial<WorkflowDraft>, group?: string) => void;
  setTrigger: (trigger: string) => void;
  setCondition: (field: string) => void;
  changeAction: (patch: Partial<EditorAction>, group?: string) => void;
  onRemove: () => void;
  onDuplicate: () => void;
  onMove: (direction: number) => void;
  onBlur: () => void;
}) {
  const router = useRouter();
  const { followLink } = useDraftNavigation();
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!focusField) return;
    const frame = requestAnimationFrame(() =>
      root.current
        ?.querySelector<HTMLElement>('[data-field="' + focusField.name + '"]')
        ?.focus(),
    );
    return () => cancelAnimationFrame(frame);
  }, [focusField]);

  const condition = conditionField(draft.field);
  const operators = conditionOperatorOptions(draft.field);
  const selectedOperator = resolvedConditionOperator(draft);
  const { day, time } = parseWorkflowSchedule(draft.schedule);
  const scheduled = draft.trigger === SCHEDULED_TRIGGER;
  const linkedTiming = scheduled && workflowUsesReportSchedule(draft);
  const conditionFields =
    draft.field === "Assigned department"
      ? [...CONDITION_FIELDS, "Assigned department"]
      : CONDITION_FIELDS;

  let content: ReactNode;
  if (selected === "details") {
    content = (
      <>
        <InspectorField
          field="name"
          label="Workflow name"
          required
          errors={errors}
        >
          {(control) => (
            <input
              {...control}
              className="input"
              placeholder="Enter workflow name"
              value={draft.name}
              onChange={(event) => patch({ name: event.target.value }, "name")}
            />
          )}
        </InspectorField>
        <InspectorField field="description" label="Description" errors={errors}>
          {(control) => (
            <textarea
              {...control}
              className="input"
              rows={3}
              placeholder="Describe what this workflow does"
              value={draft.description}
              onChange={(event) =>
                patch({ description: event.target.value }, "description")
              }
            />
          )}
        </InspectorField>
        <label className="workflow-active-toggle">
          <input
            type="checkbox"
            checked={draft.active}
            onChange={(event) => patch({ active: event.target.checked })}
          />
          <span>
            <strong>Activate this workflow</strong>
            <small>Applies when you save the workflow.</small>
          </span>
        </label>
      </>
    );
  } else if (selected === "trigger") {
    content = (
      <>
        <InspectorField
          field="trigger"
          label="Trigger type"
          required
          errors={errors}
        >
          {(control) => (
            <ChoiceControl
              control={control}
              value={draft.trigger}
              options={TRIGGERS}
              onChange={setTrigger}
            />
          )}
        </InspectorField>
        {scheduled && (
          <>
            <p className="workflow-panel-hint">
              {linkedTiming
                ? "Timing and format come from the report schedule linked to the action."
                : "Weekly schedule in Asia/Manila."}
            </p>
            {!linkedTiming && (
              <>
                <InspectorField
                  field="day"
                  label="Day of week"
                  required
                  errors={errors}
                >
                  {(control) => (
                    <ChoiceControl
                      control={control}
                      value={day}
                      options={WEEKDAYS}
                      onChange={(value) =>
                        patch({ schedule: value + " " + time })
                      }
                    />
                  )}
                </InspectorField>
                <InspectorField
                  field="time"
                  label="Workflow time"
                  required
                  errors={errors}
                >
                  {(control) => (
                    <input
                      {...control}
                      className="input"
                      type="time"
                      value={time}
                      onChange={(event) =>
                        patch({ schedule: day + " " + event.target.value })
                      }
                    />
                  )}
                </InspectorField>
              </>
            )}
            <p className="workflow-panel-hint">
              Run due workflows in Testing & Simulation to process scheduled
              activity in this browser.
            </p>
          </>
        )}
      </>
    );
  } else if (selected === "condition") {
    content = (
      <>
        <InspectorField
          field="field"
          label="Condition field"
          required
          errors={errors}
        >
          {(control) => (
            <ChoiceControl
              control={control}
              value={draft.field}
              options={conditionFields}
              onChange={setCondition}
            />
          )}
        </InspectorField>
        <InspectorField
          field="operator"
          label="Condition operator"
          required
          errors={errors}
        >
          {(control) => (
            <ChoiceControl
              control={control}
              value={selectedOperator ?? ""}
              options={operators}
              placeholder={
                selectedOperator ? undefined : "Choose a compatible operator"
              }
              onChange={(value) => {
                const operator = operators.find(
                  (option) => option.value === value,
                );
                if (operator) patch({ operator: operator.value });
              }}
            />
          )}
        </InspectorField>
        <InspectorField
          field="value"
          label="Condition value"
          required
          help={
            condition?.kind === "number"
              ? condition.step === 1
                ? "Enter a whole number of days."
                : "Enter a percentage of capacity."
              : undefined
          }
          errors={errors}
        >
          {(control) =>
            condition?.kind === "number" ? (
              <div className="row">
                <input
                  {...control}
                  className="input"
                  type="number"
                  min={0}
                  step={condition.step}
                  value={draft.value}
                  onChange={(event) =>
                    patch({ value: event.target.value }, "condition-value")
                  }
                />
                <span className="workflow-field-help" aria-hidden="true">
                  {condition.unit}
                </span>
              </div>
            ) : condition?.kind === "choice" ? (
              <ChoiceControl
                control={control}
                value={draft.value}
                options={condition.values(state)}
                placeholder="Choose condition value"
                unavailableLabel={
                  condition.reference ? "Unavailable reference" : undefined
                }
                onChange={(value) => patch({ value })}
              />
            ) : null
          }
        </InspectorField>
      </>
    );
  } else {
    const index = draft[selected.branch].findIndex(
      (action) => action.editorId === selected.id,
    );
    const action = draft[selected.branch][index];
    if (action) {
      const field = actionValueField(state, draft.trigger, action);
      const actionTypes = ACTION_TYPES.filter((type) =>
        allowedWorkflowAction(draft.trigger, selected.branch, type),
      );
      const schedule = state.schedules.find(
        (item) => item.id === action.reportScheduleId,
      );
      content = (
        <>
          <p className="workflow-panel-hint">
            {branchLabel[selected.branch]} branch · Action {index + 1}
          </p>
          <InspectorField
            field="type"
            label="Action type"
            required
            errors={errors}
          >
            {(control) => (
              <ChoiceControl
                control={control}
                value={action.type}
                options={actionTypes}
                onChange={(type) =>
                  changeAction({ type, value: "", reportScheduleId: undefined })
                }
              />
            )}
          </InspectorField>
          <InspectorField
            field={field.field}
            label={field.label}
            required={!!field.options && !field.defaultValue}
            help={field.help}
            errors={errors}
          >
            {(control) =>
              field.options ? (
                <ChoiceControl
                  control={control}
                  options={field.options}
                  value={action[field.field] || field.defaultValue || ""}
                  placeholder={"Choose " + field.label.toLowerCase()}
                  onChange={(value) => {
                    if (field.field === "reportScheduleId")
                      changeAction({
                        reportScheduleId: value,
                        value:
                          state.schedules.find((item) => item.id === value)
                            ?.type || "",
                      });
                    else changeAction({ value });
                  }}
                />
              ) : (
                <textarea
                  {...control}
                  className="input"
                  rows={3}
                  value={action.value}
                  placeholder={field.placeholder}
                  onChange={(event) =>
                    changeAction({ value: event.target.value }, "action-text")
                  }
                />
              )
            }
          </InspectorField>
          {field.field === "reportScheduleId" && (
            <>
              {schedule && (
                <p className="workflow-panel-hint">
                  {schedule.frequency} · {schedule.time} Manila ·{" "}
                  {schedule.format}
                </p>
              )}
              {can(state, "reports") && (
                <Link
                  href={moduleLink(
                    "reports",
                    {},
                    {
                      tab: "Report Schedules",
                      schedule: action.reportScheduleId || "",
                    },
                  )}
                  className="text-link workflow-report-link"
                  onNavigate={(event) =>
                    followLink(event, () => {
                      router.push(
                        moduleLink(
                          "reports",
                          {},
                          {
                            tab: "Report Schedules",
                            schedule: action.reportScheduleId || "",
                          },
                        ),
                      );
                    })
                  }
                >
                  Configure in Reports{" "}
                  <ExternalLink size={13} aria-hidden="true" />
                </Link>
              )}
              {!scheduled && (
                <Btn
                  onClick={() =>
                    changeAction({
                      reportScheduleId: undefined,
                      value: schedule?.type || action.value,
                    })
                  }
                >
                  Use report type instead
                </Btn>
              )}
            </>
          )}
          <div
            className="workflow-inspector-actions"
            role="group"
            aria-label="Action controls"
          >
            <Btn onClick={() => onMove(-1)} disabled={index === 0}>
              <ArrowUp size={14} /> Move up
            </Btn>
            <Btn
              onClick={() => onMove(1)}
              disabled={index === draft[selected.branch].length - 1}
            >
              <ArrowDown size={14} /> Move down
            </Btn>
            <Btn onClick={onDuplicate}>
              <Copy size={14} /> Duplicate
            </Btn>
            <Btn variant="danger" onClick={onRemove}>
              <Trash2 size={14} /> Remove
            </Btn>
          </div>
        </>
      );
    }
  }
  return (
    <div
      className="workflow-inspector-fields"
      ref={root}
      onBlurCapture={onBlur}
    >
      {content}
    </div>
  );
}

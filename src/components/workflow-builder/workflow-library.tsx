import { useEffect, useRef, useState, type DragEvent } from "react";
import {
  GitBranch,
  GripVertical,
  Plus,
  Search,
  Workflow,
  Zap,
} from "lucide-react";
import { ACTION_TYPES, TRIGGERS } from "@/lib/types";
import {
  CONDITION_FIELDS,
  WORKFLOW_BRANCHES,
  allowedWorkflowAction,
  branchLabel,
  type WorkflowBranch,
} from "@/lib/workflow-definition";
import { Badge, Btn } from "../shared";
import type {
  Insertion,
  LibraryItem,
  LibraryKind,
  WorkflowDrag,
} from "./workflow-editor";

export const STEP_ICONS = {
  trigger: Zap,
  condition: GitBranch,
  action: Workflow,
};
const categories = [
  { kind: "trigger", label: "Triggers", values: TRIGGERS },
  { kind: "condition", label: "Conditions", values: CONDITION_FIELDS },
  { kind: "action", label: "Actions", values: ACTION_TYPES },
] as const;

export function WorkflowLibrary({
  kind,
  onKind,
  trigger,
  insertion,
  pendingAction,
  onChoose,
  onBranch,
  onDrag,
  onDragEnd,
  dragEnabled,
}: {
  kind: LibraryKind;
  onKind: (kind: LibraryKind) => void;
  trigger: string;
  insertion: Insertion | null;
  pendingAction: string | null;
  onChoose: (item: LibraryItem) => void;
  onBranch: (branch: WorkflowBranch) => void;
  onDrag: (event: DragEvent, item: WorkflowDrag) => void;
  onDragEnd: () => void;
  dragEnabled: boolean;
}) {
  const [query, setQuery] = useState("");
  const branchChoice = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (pendingAction) branchChoice.current?.querySelector("button")?.focus();
  }, [pendingAction]);
  const category = categories.find((entry) => entry.kind === kind)!;
  const Icon = STEP_ICONS[kind];
  const entries = category.values.filter(
    (value) =>
      value.toLowerCase().includes(query.trim().toLowerCase()) &&
      (kind !== "action" ||
        !insertion ||
        allowedWorkflowAction(trigger, insertion.branch, value)),
  );
  return (
    <div className="workflow-library">
      <label className="search-field workflow-library-search">
        <Search size={16} aria-hidden="true" />
        <input
          type="search"
          aria-label="Search steps"
          placeholder="Search steps…"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
      </label>
      <div
        className="workflow-library-tabs"
        role="group"
        aria-label="Step categories"
      >
        {categories.map((entry) => (
          <button
            type="button"
            key={entry.kind}
            aria-pressed={kind === entry.kind}
            onClick={() => {
              setQuery("");
              onKind(entry.kind);
            }}
          >
            {entry.label}
          </button>
        ))}
      </div>
      {insertion && kind === "action" && (
        <p className="workflow-panel-hint">
          Add to{" "}
          <Badge tone={insertion.branch === "yes" ? "green" : "gray"}>
            {branchLabel[insertion.branch]}
          </Badge>
        </p>
      )}
      {pendingAction && kind === "action" && (
        <div
          className="workflow-branch-choice"
          ref={branchChoice}
          role="group"
          aria-label="Choose an action branch"
        >
          <p>Where should {pendingAction.toLowerCase()} go?</p>
          <div className="row wrap">
            {WORKFLOW_BRANCHES.filter((branch) =>
              allowedWorkflowAction(trigger, branch, pendingAction),
            ).map((branch) => (
              <Btn key={branch} onClick={() => onBranch(branch)}>
                Add to {branchLabel[branch]}
              </Btn>
            ))}
          </div>
        </div>
      )}
      <div className="workflow-library-list">
        {entries.map((value) => {
          const item = { kind, value };
          return (
            <button
              type="button"
              className="workflow-library-item"
              key={value}
              draggable={dragEnabled}
              onDragStart={(event) => onDrag(event, item)}
              onDragEnd={onDragEnd}
              onClick={() => onChoose(item)}
            >
              <span className={"workflow-step-icon " + kind}>
                <Icon size={16} aria-hidden="true" />
              </span>
              <span className="workflow-library-label">{value}</span>
              {dragEnabled ? (
                <GripVertical size={15} aria-hidden="true" />
              ) : (
                <Plus size={15} aria-hidden="true" />
              )}
            </button>
          );
        })}
        {!entries.length && (
          <p className="workflow-panel-hint" role="status">
            No matching steps.
          </p>
        )}
      </div>
    </div>
  );
}

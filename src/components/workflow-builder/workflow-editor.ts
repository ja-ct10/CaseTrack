import {
  DEFAULT_WORKFLOW_SCHEDULE,
  type WorkflowBranch,
} from "@/lib/workflow-definition";
import type { Workflow, WorkflowAction } from "@/lib/types";

export type EditorAction = WorkflowAction & { editorId: string };
export type WorkflowDraft = Omit<Workflow, WorkflowBranch> & {
  yes: EditorAction[];
  no: EditorAction[];
};
export type LibraryKind = "trigger" | "condition" | "action";
export type LibraryItem = { kind: LibraryKind; value: string };
export type Insertion = { branch: WorkflowBranch; index: number };
export type EditorSelection =
  "details" | "trigger" | "condition" | { branch: WorkflowBranch; id: string };
export type WorkflowDrag =
  LibraryItem | { kind: "move"; branch: WorkflowBranch; id: string };

export const createEditorAction = (action: WorkflowAction): EditorAction => ({
  ...action,
  editorId: crypto.randomUUID(),
});

export function createDraft(
  workflow: Workflow | undefined,
  userId: string,
): WorkflowDraft {
  const initial: Workflow = workflow ?? {
    id: "workflow-" + crypto.randomUUID(),
    name: "",
    description: "",
    trigger: "New case received",
    field: "Case priority",
    operator: "equals",
    value: "High",
    active: false,
    schedule: DEFAULT_WORKFLOW_SCHEDULE,
    createdBy: userId,
    yes: [],
    no: [],
  };
  return {
    ...initial,
    yes: initial.yes.map(createEditorAction),
    no: initial.no.map(createEditorAction),
  };
}

export function workflowRecord(draft: WorkflowDraft): Workflow {
  const toAction = ({
    type,
    value,
    reportScheduleId,
  }: EditorAction): WorkflowAction =>
    reportScheduleId === undefined
      ? { type, value }
      : { type, value, reportScheduleId };
  return { ...draft, yes: draft.yes.map(toAction), no: draft.no.map(toAction) };
}

export function moveAction(actions: EditorAction[], from: number, to: number) {
  if (from === to || from < 0 || to < 0 || to >= actions.length) return actions;
  const next = [...actions];
  const [action] = next.splice(from, 1);
  next.splice(to, 0, action);
  return next;
}

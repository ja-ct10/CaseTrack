"use client";

import {
  useCallback,
  useRef,
  useState,
  useSyncExternalStore,
  type DragEvent,
} from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  CheckCircle2,
  PanelLeft,
  PanelRight,
  Plus,
  Redo2,
  Save,
  Settings2,
  Undo2,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { can } from "@/lib/selectors";
import { useData } from "@/lib/store";
import {
  DEFAULT_WORKFLOW_SCHEDULE,
  SCHEDULED_TRIGGER,
  allowedWorkflowAction,
  validateCondition,
  validateWorkflow,
  type WorkflowBranch,
  type WorkflowIssue,
} from "@/lib/workflow-definition";
import type { AppState, Workflow } from "@/lib/types";
import { Badge, Btn, Empty, IconBtn, useConfirmation } from "../shared";
import { workflowStateConfirmation } from "../confirmation-actions";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "../ui/sheet";
import { WorkflowCanvas } from "./workflow-canvas";
import { WorkflowInspector } from "./workflow-inspector";
import { WorkflowLibrary } from "./workflow-library";
import {
  changeConditionField,
  createDraft,
  createEditorAction,
  moveAction,
  workflowRecord,
  type EditorAction,
  type EditorSelection,
  type Insertion,
  type LibraryItem,
  type LibraryKind,
  type WorkflowDraft,
  type WorkflowDrag,
} from "./workflow-editor";
import { useDraftNavigation, useUnsavedDraft } from "./workflow-navigation";

const desktopMedia = "(min-width: 1170px)";
function useMediaQuery(query: string) {
  const subscribe = useCallback(
    (listener: () => void) => {
      const media = window.matchMedia(query);
      media.addEventListener("change", listener);
      return () => media.removeEventListener("change", listener);
    },
    [query],
  );
  return useSyncExternalStore(
    subscribe,
    () => window.matchMedia(query).matches,
    () => false,
  );
}

export function WorkflowBuilderPage({ workflowId }: { workflowId?: string }) {
  const { state } = useData();
  if (
    !can(state, "workflows") ||
    !can(state, "workflows", workflowId ? "Edit" : "Create")
  ) {
    return (
      <Empty
        title="Workflow access is restricted"
        text="Your demo role does not have permission to open this builder."
        action={<Link href="/workflows">Back to Workflows</Link>}
      />
    );
  }
  const workflow = workflowId
    ? state.workflows.find(({ id }) => id === workflowId)
    : undefined;
  if (workflowId && !workflow) {
    return (
      <Empty
        title="Workflow not found"
        text="This workflow may have been deleted."
        action={<Link href="/workflows">Back to Workflows</Link>}
      />
    );
  }
  return (
    <WorkflowEditor
      key={state.currentUserId + ":" + (workflowId || "new")}
      state={state}
      workflow={workflow}
    />
  );
}

type History = {
  past: WorkflowDraft[];
  present: WorkflowDraft;
  future: WorkflowDraft[];
  group?: string;
};

function WorkflowEditor({
  state,
  workflow,
}: {
  state: AppState;
  workflow?: Workflow;
}) {
  const router = useRouter();
  const { commit } = useData();
  const { requestConfirmation } = useConfirmation();
  const { leave } = useDraftNavigation();
  const [history, setHistory] = useState<History>(() => ({
    past: [],
    present: createDraft(workflow, state.currentUserId),
    future: [],
  }));
  const [original] = useState(() =>
    JSON.stringify(workflowRecord(history.present)),
  );
  const [selected, setSelected] = useState<EditorSelection>("details");
  const [libraryKind, setLibraryKind] = useState<LibraryKind>("trigger");
  const [libraryOpen, setLibraryOpen] = useState(true);
  const [inspectorOpen, setInspectorOpen] = useState(true);
  const [drawer, setDrawer] = useState<"library" | "inspector" | null>(null);
  const [insertion, setInsertion] = useState<Insertion | null>(null);
  const [pendingAction, setPendingAction] = useState<string | null>(null);
  const [drag, setDrag] = useState<WorkflowDrag | null>(null);
  const [showIssues, setShowIssues] = useState(false);
  const [validated, setValidated] = useState(false);
  const [focusField, setFocusField] = useState<{ name: string } | null>(null);
  const canvasViewport = useRef<HTMLDivElement>(null);
  const wide = useMediaQuery(desktopMedia);
  const finePointer = useMediaQuery("(any-pointer: fine)");
  const dragEnabled = wide && finePointer;
  const draft = history.present;
  const record = workflowRecord(draft);
  const dirty = original !== JSON.stringify(record);
  const { clearDraft } = useUnsavedDraft(dirty, "the workflow");
  const issues = validateWorkflow(state, record);
  const selection =
    typeof selected === "object" &&
    !draft[selected.branch].some((action) => action.editorId === selected.id)
      ? "details"
      : selected;
  const index =
    typeof selection === "object"
      ? draft[selection.branch].findIndex(
          (action) => action.editorId === selection.id,
        )
      : -1;
  const showSavedConditionIssues =
    selection === "condition" &&
    workflow &&
    validateCondition(state, workflow).length > 0;
  const selectedIssues =
    showIssues || showSavedConditionIssues
      ? issues.filter((issue) =>
          typeof selection === "object"
            ? issue.step === selection.branch && issue.index === index
            : issue.step === selection,
        )
      : [];

  const update = (next: WorkflowDraft, group?: string) => {
    setHistory((before) => {
      if (JSON.stringify(before.present) === JSON.stringify(next))
        return before;
      return {
        past:
          group && before.group === group
            ? before.past
            : [...before.past.slice(-49), before.present],
        present: next,
        future: [],
        group,
      };
    });
    setValidated(false);
    setFocusField(null);
  };
  const patch = (values: Partial<WorkflowDraft>, group?: string) =>
    update({ ...draft, ...values }, group);
  const endGroup = () =>
    setHistory((before) =>
      before.group ? { ...before, group: undefined } : before,
    );

  const undo = () => {
    setHistory((before) => {
      const prior = before.past.at(-1);
      return !prior
        ? before
        : {
            past: before.past.slice(0, -1),
            present: prior,
            future: [before.present, ...before.future],
          };
    });
    setValidated(false);
    setInsertion(null);
  };
  const redo = () => {
    setHistory((before) => {
      const [later, ...future] = before.future;
      return !later
        ? before
        : { past: [...before.past, before.present], present: later, future };
    });
    setValidated(false);
    setInsertion(null);
  };
  const select = (next: EditorSelection) => {
    setSelected(next);
    setFocusField(
      wide
        ? null
        : {
            name:
              next === "details"
                ? "name"
                : next === "trigger"
                  ? "trigger"
                  : next === "condition"
                    ? "field"
                    : "type",
          },
    );
    setInspectorOpen(true);
    if (!wide) setDrawer("inspector");
  };
  const openLibrary = (target: Insertion | null = null) => {
    setPendingAction(null);
    setInsertion(target);
    if (target) setLibraryKind("action");
    setLibraryOpen(true);
    if (!wide) setDrawer("library");
  };
  const setKind = (kind: LibraryKind) => {
    setLibraryKind(kind);
    setPendingAction(null);
    if (kind !== "action") setInsertion(null);
  };
  const setTrigger = (trigger: string) =>
    patch({
      trigger,
      ...(trigger === SCHEDULED_TRIGGER && !draft.schedule
        ? { schedule: DEFAULT_WORKFLOW_SCHEDULE }
        : {}),
    });
  const setCondition = (field: string) => {
    if (field !== draft.field) patch(changeConditionField(draft, field));
  };
  const add = (type: string, { branch, index }: Insertion) => {
    if (!allowedWorkflowAction(draft.trigger, branch, type)) return;
    const action = createEditorAction({ type, value: "" });
    patch({
      [branch]: [
        ...draft[branch].slice(0, index),
        action,
        ...draft[branch].slice(index),
      ],
    });
    setPendingAction(null);
    setInsertion(null);
    select({ branch, id: action.editorId });
  };
  const choose = (item: LibraryItem) => {
    if (item.kind === "trigger") {
      setTrigger(item.value);
      select("trigger");
    } else if (item.kind === "condition") {
      setCondition(item.value);
      select("condition");
    } else if (insertion) add(item.value, insertion);
    else setPendingAction(item.value);
  };
  const beginDrag = (event: DragEvent, item: WorkflowDrag) => {
    event.dataTransfer.setData(
      "text/plain",
      item.kind === "move" ? "Workflow action" : item.value,
    );
    event.dataTransfer.effectAllowed = item.kind === "move" ? "move" : "copy";
    setPendingAction(null);
    setDrag(item);
  };
  const drop = (target: "trigger" | "condition" | Insertion) => {
    setDrag(null);
    if (!drag) return;
    if (typeof target === "string") {
      if (drag.kind === target) choose(drag);
    } else if (drag.kind === "action") {
      add(drag.value, target);
    } else if (drag.kind === "move" && drag.branch === target.branch) {
      const actions = draft[target.branch];
      const from = actions.findIndex((item) => item.editorId === drag.id);
      const to = from < target.index ? target.index - 1 : target.index;
      patch({ [target.branch]: moveAction(actions, from, to) });
      select({ branch: target.branch, id: drag.id });
    }
  };
  const changeAction = (values: Partial<EditorAction>, group?: string) => {
    if (typeof selection === "object")
      patch(
        {
          [selection.branch]: draft[selection.branch].map((action, current) =>
            current === index ? { ...action, ...values } : action,
          ),
        },
        group && selection.id + "-" + group,
      );
  };
  const changeBranch = (action: "duplicate" | "remove" | number) => {
    if (typeof selection !== "object" || index < 0) return;
    const { branch } = selection;
    const actions = draft[branch];
    if (action === "duplicate") {
      const copy = createEditorAction(actions[index]);
      patch({
        [branch]: [
          ...actions.slice(0, index + 1),
          copy,
          ...actions.slice(index + 1),
        ],
      });
      select({ branch, id: copy.editorId });
    } else if (action === "remove") {
      const next = actions.filter((item) => item.editorId !== selection.id);
      patch({ [branch]: next });
      const adjacent = next[Math.min(index, next.length - 1)];
      select(adjacent ? { branch, id: adjacent.editorId } : "details");
    } else {
      patch({ [branch]: moveAction(actions, index, index + action) });
    }
  };
  const openIssue = (issue: WorkflowIssue) => {
    if (issue.step === "actions") {
      setLibraryKind("action");
      openLibrary();
      return;
    }
    if (issue.step === "yes" || issue.step === "no") {
      const action = draft[issue.step][issue.index ?? -1];
      if (action) select({ branch: issue.step, id: action.editorId });
    } else select(issue.step);
    setFocusField({ name: issue.field });
  };
  const validate = () => {
    setShowIssues(true);
    setValidated(true);
    if (issues.length) openIssue(issues[0]);
    return issues.length === 0;
  };
  const persist = () => {
    const result = commit(
      { type: "workflow.save", record, intent: workflow ? "edit" : undefined },
      { quiet: true },
    );
    if (!result.ok) {
      setValidated(false);
      return result;
    }
    clearDraft();
    toast.success("Workflow saved");
    router.replace("/workflows");
    return result;
  };
  const save = () => {
    if (!validate()) return;
    if (record.active !== (workflow?.active ?? false))
      requestConfirmation(
        workflowStateConfirmation(record.name, record.active, persist),
      );
    else persist();
  };
  const toggleLibrary = () => {
    if (libraryOpen) setLibraryOpen(false);
    else openLibrary();
  };

  const library = (
    <WorkflowLibrary
      key={insertion ? insertion.branch + "-" + insertion.index : "library"}
      kind={libraryKind}
      onKind={setKind}
      trigger={draft.trigger}
      insertion={insertion}
      pendingAction={pendingAction}
      onChoose={choose}
      onBranch={(branch: WorkflowBranch) => {
        if (pendingAction)
          add(pendingAction, { branch, index: draft[branch].length });
      }}
      onDrag={beginDrag}
      onDragEnd={() => setDrag(null)}
      dragEnabled={dragEnabled}
    />
  );
  const title =
    selection === "details"
      ? "Workflow details"
      : selection === "trigger"
        ? "Trigger configuration"
        : selection === "condition"
          ? "Condition configuration"
          : "Action configuration";
  const inspector = (
    <WorkflowInspector
      state={state}
      draft={draft}
      selected={selection}
      errors={selectedIssues}
      focusField={focusField}
      patch={patch}
      setTrigger={setTrigger}
      setCondition={setCondition}
      changeAction={changeAction}
      onMove={changeBranch}
      onDuplicate={() => changeBranch("duplicate")}
      onRemove={() => changeBranch("remove")}
      onBlur={endGroup}
    />
  );
  return (
    <div className="workflow-builder">
      <header className="workflow-builder-header">
        <div className="workflow-builder-heading">
          <Btn
            onClick={() => leave(() => router.push("/workflows"))}
            className="icon-btn workflow-back"
            aria-label="Back to Workflows"
          >
            <ArrowLeft size={16} aria-hidden="true" />
          </Btn>
          <div className="workflow-heading-text">
            <h1 title={draft.name || undefined}>
              {draft.name.trim() ||
                (workflow ? "Edit workflow" : "New workflow")}
            </h1>
            <div className="workflow-draft-status">
              <Badge tone={draft.active ? "green" : "gray"}>
                {draft.active ? "Active" : "Inactive"}
              </Badge>
              <span
                aria-live="polite"
                className={dirty ? "workflow-unsaved" : ""}
              >
                {dirty
                  ? "Unsaved changes"
                  : workflow
                    ? "All changes saved"
                    : "Not saved yet"}
              </span>
            </div>
          </div>
        </div>
        <div className="workflow-save-controls">
          <Btn onClick={validate}>
            <CheckCircle2 size={15} /> Validate
          </Btn>
          <Btn variant="primary" onClick={save}>
            <Save size={15} /> Save workflow
          </Btn>
        </div>
      </header>
      <div className="workflow-builder-tools">
        <div className="workflow-view-controls">
          {wide ? (
            <Btn
              variant="ghost"
              aria-expanded={libraryOpen}
              onClick={toggleLibrary}
            >
              <PanelLeft size={16} aria-hidden="true" /> Step library
            </Btn>
          ) : (
            <Btn
              className="workflow-builder-view"
              onClick={() => canvasViewport.current?.focus()}
            >
              <PanelLeft size={16} aria-hidden="true" /> Builder
            </Btn>
          )}
          <Btn
            variant={wide ? "ghost" : "secondary"}
            aria-haspopup={wide ? undefined : "dialog"}
            onClick={() => select("details")}
          >
            <Settings2 size={16} aria-hidden="true" /> Workflow details
          </Btn>
        </div>
        <div className="workflow-history-controls">
          <IconBtn label="Undo" disabled={!history.past.length} onClick={undo}>
            <Undo2 size={16} />
          </IconBtn>
          <IconBtn
            label="Redo"
            disabled={!history.future.length}
            onClick={redo}
          >
            <Redo2 size={16} />
          </IconBtn>
          {wide && (
            <IconBtn
              label={inspectorOpen ? "Collapse inspector" : "Open inspector"}
              aria-expanded={inspectorOpen}
              onClick={() => setInspectorOpen(!inspectorOpen)}
            >
              <PanelRight size={16} />
            </IconBtn>
          )}
        </div>
      </div>
      {!wide && (
        <div className="workflow-touch-tools">
          <p>
            Tap each step to configure it. Use Add steps to insert steps and the
            arrow buttons to reorder actions.
          </p>
          <Btn aria-haspopup="dialog" onClick={() => openLibrary()}>
            <Plus size={16} aria-hidden="true" /> Add steps
          </Btn>
        </div>
      )}
      {((showIssues && issues.length > 0) || validated) && (
        <div
          className="workflow-validation-status"
          data-invalid={!!issues.length}
          role="status"
        >
          {issues.length ? (
            <button type="button" onClick={() => openIssue(issues[0])}>
              {issues.length} {issues.length === 1 ? "issue" : "issues"} to fix
              · {issues[0].message}
            </button>
          ) : (
            <>
              <CheckCircle2 size={15} /> Workflow configuration is valid.
            </>
          )}
        </div>
      )}
      <div className="workflow-builder-grid">
        {wide && libraryOpen && (
          <aside
            className="workflow-panel workflow-library-panel"
            aria-label="Step library"
          >
            <div className="workflow-panel-head">
              <strong>Step library</strong>
              <IconBtn
                label="Collapse library"
                onClick={() => setLibraryOpen(false)}
              >
                <X size={15} />
              </IconBtn>
            </div>
            {library}
          </aside>
        )}
        <WorkflowCanvas
          viewport={canvasViewport}
          state={state}
          draft={draft}
          selected={selection}
          issues={issues}
          drag={drag}
          dragEnabled={dragEnabled}
          onSelect={select}
          onInsert={openLibrary}
          onDrop={drop}
          onDrag={beginDrag}
          onDragEnd={() => setDrag(null)}
        />
        {wide && inspectorOpen && (
          <aside
            className="workflow-panel workflow-inspector-panel"
            aria-label="Step configuration"
          >
            <div className="workflow-panel-head">
              <strong>{title}</strong>
              <IconBtn
                label="Close configuration"
                onClick={() => setInspectorOpen(false)}
              >
                <X size={15} />
              </IconBtn>
            </div>
            {inspector}
          </aside>
        )}
      </div>
      {!wide && (
        <Sheet
          open={drawer !== null}
          onOpenChange={(open) => {
            if (!open) setDrawer(null);
          }}
        >
          <SheetContent
            side={drawer === "library" ? "left" : "right"}
            className="workflow-builder-drawer"
          >
            <SheetTitle>
              {drawer === "library" ? "Step library" : title}
            </SheetTitle>
            <SheetDescription className="sr-only">
              {drawer === "library"
                ? "Choose a step for the workflow."
                : "Edit settings for the selected step."}
            </SheetDescription>
            {drawer === "library" ? library : inspector}
          </SheetContent>
        </Sheet>
      )}
    </div>
  );
}

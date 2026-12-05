import {
  Fragment,
  useEffect,
  useRef,
  useState,
  type DragEvent,
  type PointerEvent,
  type ReactNode,
} from "react";
import {
  AlertCircle,
  ArrowDown,
  CircleDot,
  GripVertical,
  Maximize2,
  Minus,
  Plus,
  Scan,
  Square,
} from "lucide-react";
import { Badge, IconBtn } from "../shared";
import {
  SCHEDULED_TRIGGER,
  WORKFLOW_BRANCHES,
  actionValueField,
  allowedWorkflowAction,
  branchLabel,
  conditionValueOptions,
  parseWorkflowSchedule,
  type WorkflowBranch,
  type WorkflowIssue,
} from "@/lib/workflow-definition";
import type { AppState } from "@/lib/types";
import { STEP_ICONS } from "./workflow-library";
import type {
  EditorSelection,
  Insertion,
  LibraryKind,
  WorkflowDraft,
  WorkflowDrag,
} from "./workflow-editor";

type DropTarget = "trigger" | "condition" | Insertion;

function DropZone({
  target,
  accepts,
  onDrop,
  children,
}: {
  target: DropTarget;
  accepts: boolean;
  onDrop: (target: DropTarget) => void;
  children: ReactNode;
}) {
  const [over, setOver] = useState(false);
  return (
    <div
      className="workflow-drop-zone"
      data-ready={accepts || undefined}
      data-over={(accepts && over) || undefined}
      onDragEnter={() => {
        if (accepts) setOver(true);
      }}
      onDragLeave={(event) => {
        if (
          !(event.relatedTarget instanceof Node) ||
          !event.currentTarget.contains(event.relatedTarget)
        )
          setOver(false);
      }}
      onDragOver={(event) => {
        if (accepts) event.preventDefault();
      }}
      onDrop={(event) => {
        if (!accepts) return;
        event.preventDefault();
        setOver(false);
        onDrop(target);
      }}
    >
      {children}
    </div>
  );
}

function NodeCard({
  kind,
  label,
  summary,
  selected,
  issue,
  onClick,
  onDragStart,
  onDragEnd,
}: {
  kind: LibraryKind;
  label: string;
  summary?: string;
  selected: boolean;
  issue?: string;
  onClick: () => void;
  onDragStart?: (event: DragEvent) => void;
  onDragEnd?: () => void;
}) {
  const Icon = STEP_ICONS[kind];
  return (
    <div
      className="workflow-node-card"
      data-selected={selected || undefined}
      data-invalid={!!issue || undefined}
    >
      <button
        type="button"
        className="workflow-node-button"
        aria-pressed={selected}
        onClick={onClick}
      >
        <span className={"workflow-step-icon " + kind}>
          <Icon size={17} aria-hidden="true" />
        </span>
        <span className="workflow-node-text">
          <span className="workflow-node-kind">{kind}</span>
          <strong>{label}</strong>
          {summary && (
            <span className="workflow-node-summary" title={summary}>
              {summary}
            </span>
          )}
          {issue && (
            <span className="workflow-node-issue">
              <AlertCircle size={12} aria-hidden="true" /> Needs attention
            </span>
          )}
        </span>
      </button>
      {onDragStart && (
        <span
          className="workflow-drag-grip"
          title="Drag to reorder action"
          aria-hidden="true"
          draggable
          onDragStart={onDragStart}
          onDragEnd={onDragEnd}
        >
          <GripVertical size={17} />
        </span>
      )}
    </div>
  );
}

function Connector() {
  return (
    <span className="workflow-connector" aria-hidden="true">
      <ArrowDown size={12} />
    </span>
  );
}

export function WorkflowCanvas({
  state,
  draft,
  selected,
  issues,
  drag,
  dragEnabled,
  onSelect,
  onInsert,
  onDrop,
  onDrag,
  onDragEnd,
}: {
  state: AppState;
  draft: WorkflowDraft;
  selected: EditorSelection;
  issues: WorkflowIssue[];
  drag: WorkflowDrag | null;
  dragEnabled: boolean;
  onSelect: (selection: EditorSelection) => void;
  onInsert: (target: Insertion) => void;
  onDrop: (target: DropTarget) => void;
  onDrag: (event: DragEvent, item: WorkflowDrag) => void;
  onDragEnd: () => void;
}) {
  const viewport = useRef<HTMLDivElement>(null);
  const graph = useRef<HTMLDivElement>(null);
  const pan = useRef<{
    x: number;
    y: number;
    left: number;
    top: number;
  } | null>(null);
  const [zoom, setZoom] = useState(1);
  const [panning, setPanning] = useState(false);
  const center = (top: number) => {
    const element = viewport.current;
    if (element)
      element.scrollTo({
        left: (element.scrollWidth - element.clientWidth) / 2,
        top,
      });
  };
  const changeZoom = (next: number, top = viewport.current?.scrollTop ?? 0) => {
    setZoom(next);
    requestAnimationFrame(() => center(top));
  };
  useEffect(() => {
    const element = viewport.current;
    const content = graph.current;
    if (!element || !content) return;
    const update = () => {
      setZoom(
        Math.min(
          1,
          Math.max(0.2, (element.clientWidth - 32) / content.offsetWidth),
        ),
      );
      requestAnimationFrame(() => center(0));
    };
    update();
    // Refit when the viewport is narrower than the graph after a device rotation.
    const onResize = () => {
      if (element.clientWidth < content.offsetWidth + 32) update();
    };
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);
  const fit = () => {
    const element = viewport.current;
    const content = graph.current;
    const frame = content?.parentElement;
    if (!element || !content || !frame) return;
    const padding = getComputedStyle(frame);
    const width =
      element.clientWidth -
      parseFloat(padding.paddingLeft) -
      parseFloat(padding.paddingRight);
    const height =
      element.clientHeight -
      parseFloat(padding.paddingTop) -
      parseFloat(padding.paddingBottom);
    changeZoom(
      Math.min(
        1.5,
        Math.max(1, width) / content.offsetWidth,
        Math.max(1, height) / content.offsetHeight,
      ),
      0,
    );
  };
  const startPan = (event: PointerEvent<HTMLDivElement>) => {
    if (
      event.pointerType !== "mouse" ||
      event.button !== 0 ||
      !(event.target instanceof Element) ||
      event.target.closest("button, [draggable]")
    )
      return;
    const element = event.currentTarget;
    pan.current = {
      x: event.clientX,
      y: event.clientY,
      left: element.scrollLeft,
      top: element.scrollTop,
    };
    element.setPointerCapture(event.pointerId);
    setPanning(true);
  };
  const movePan = (event: PointerEvent<HTMLDivElement>) => {
    if (!pan.current) return;
    const { x, y, left, top } = pan.current;
    event.currentTarget.scrollTo(
      left + x - event.clientX,
      top + y - event.clientY,
    );
  };
  const stopPan = () => {
    pan.current = null;
    setPanning(false);
  };

  const schedule = parseWorkflowSchedule(draft.schedule);
  const scheduled = draft.trigger === SCHEDULED_TRIGGER;
  const reportSchedule = [...draft.yes, ...draft.no].find(
    (action) => action.reportScheduleId,
  )?.reportScheduleId;
  const conditionValue =
    conditionValueOptions(state, draft.field)?.find(
      (option) => option.value === draft.value,
    )?.label ?? draft.value;
  const canDropAction = (branch: WorkflowBranch) =>
    drag?.kind === "move"
      ? drag.branch === branch
      : drag?.kind === "action" &&
        allowedWorkflowAction(draft.trigger, branch, drag.value);
  const insert = (branch: WorkflowBranch, index: number, last = false) => (
    <DropZone
      target={{ branch, index }}
      accepts={canDropAction(branch)}
      onDrop={onDrop}
    >
      <button
        type="button"
        className={last ? "workflow-add-action" : "workflow-insert-action"}
        aria-label={
          last
            ? "Add action to " + branchLabel[branch]
            : "Insert action in " + branchLabel[branch] + " at " + (index + 1)
        }
        onClick={() => onInsert({ branch, index })}
      >
        <Plus size={14} aria-hidden="true" />
        {last && "Add action"}
      </button>
    </DropZone>
  );
  const actionSummary = (action: WorkflowDraft["yes"][number]) => {
    const config = actionValueField(state, draft.trigger, action);
    const value = action[config.field] || config.defaultValue;
    return (
      config.options?.find((option) => option.value === value)?.label ||
      value ||
      (config.help ? "Uses default text" : undefined)
    );
  };

  return (
    <section className="workflow-canvas-panel" aria-label="Workflow canvas">
      <header className="workflow-panel-head workflow-canvas-head">
        <strong>Workflow canvas</strong>
        <span>
          {draft.yes.length + draft.no.length}{" "}
          {draft.yes.length + draft.no.length === 1 ? "action" : "actions"}
        </span>
      </header>
      <div
        ref={viewport}
        className="workflow-canvas-viewport"
        data-panning={panning || undefined}
        aria-label="Scrollable workflow graph"
        tabIndex={0}
        onPointerDown={startPan}
        onPointerMove={movePan}
        onPointerUp={stopPan}
        onLostPointerCapture={stopPan}
        onPointerCancel={stopPan}
      >
        <div className="workflow-graph-frame">
          <div className="workflow-graph" ref={graph} style={{ zoom }}>
            <div className="workflow-flow-root">
              <span className="workflow-flow-pill">
                <CircleDot size={14} aria-hidden="true" /> Start
              </span>
              <Connector />
              <DropZone
                target="trigger"
                accepts={drag?.kind === "trigger"}
                onDrop={onDrop}
              >
                <NodeCard
                  kind="trigger"
                  label={draft.trigger}
                  selected={selected === "trigger"}
                  summary={
                    scheduled
                      ? state.schedules.find(
                          (item) => item.id === reportSchedule,
                        )?.name ||
                        schedule.day + " " + schedule.time + " · Manila"
                      : undefined
                  }
                  issue={
                    issues.find((issue) => issue.step === "trigger")?.message
                  }
                  onClick={() => onSelect("trigger")}
                />
              </DropZone>
              <Connector />
              <DropZone
                target="condition"
                accepts={drag?.kind === "condition"}
                onDrop={onDrop}
              >
                <NodeCard
                  kind="condition"
                  label={draft.field}
                  selected={selected === "condition"}
                  summary={draft.operator + " " + (conditionValue || "…")}
                  issue={
                    issues.find((issue) => issue.step === "condition")?.message
                  }
                  onClick={() => onSelect("condition")}
                />
              </DropZone>
            </div>
            <div className="workflow-fork" aria-hidden="true" />
            <div className="workflow-canvas-branches">
              {WORKFLOW_BRANCHES.map((branch) => {
                const title = branchLabel[branch];
                return (
                  <section
                    className="workflow-canvas-branch"
                    key={branch}
                    aria-label={title + " branch"}
                  >
                    <div className="workflow-branch-mark">
                      <Badge tone={branch === "yes" ? "green" : "gray"}>
                        {title}
                      </Badge>
                      <span>
                        {scheduled
                          ? branch === "yes"
                            ? "Due runs follow this path"
                            : "Manual case tests only"
                          : branch === "yes"
                            ? "Condition met"
                            : "Condition not met"}
                      </span>
                    </div>
                    <Connector />
                    {draft[branch].map((action, index) => (
                      <Fragment key={action.editorId}>
                        {insert(branch, index)}
                        <NodeCard
                          kind="action"
                          label={action.type}
                          summary={actionSummary(action)}
                          selected={
                            typeof selected === "object" &&
                            selected.id === action.editorId
                          }
                          issue={
                            issues.find(
                              (issue) =>
                                issue.step === branch && issue.index === index,
                            )?.message
                          }
                          onClick={() =>
                            onSelect({ branch, id: action.editorId })
                          }
                          onDragStart={
                            dragEnabled
                              ? (event) =>
                                  onDrag(event, {
                                    kind: "move",
                                    branch,
                                    id: action.editorId,
                                  })
                              : undefined
                          }
                          onDragEnd={onDragEnd}
                        />
                        <Connector />
                      </Fragment>
                    ))}
                    {insert(branch, draft[branch].length, true)}
                    <Connector />
                    <span className="workflow-flow-pill">
                      <Square size={11} aria-hidden="true" /> End
                    </span>
                  </section>
                );
              })}
            </div>
          </div>
        </div>
      </div>
      <div className="workflow-zoom" role="group" aria-label="Canvas controls">
        <IconBtn
          label="Zoom out"
          disabled={zoom <= 0.2}
          onClick={() => changeZoom(Math.max(0.2, zoom - 0.1))}
        >
          <Minus size={16} />
        </IconBtn>
        <output aria-label="Canvas zoom">
          {Math.max(1, Math.round(zoom * 100))}%
        </output>
        <IconBtn
          label="Zoom in"
          disabled={zoom >= 1.5}
          onClick={() => changeZoom(Math.min(1.5, zoom + 0.1))}
        >
          <Plus size={16} />
        </IconBtn>
        <span className="workflow-zoom-divider" />
        <IconBtn label="Fit workflow to view" onClick={fit}>
          <Scan size={16} />
        </IconBtn>
        <IconBtn
          label="Reset and center canvas"
          onClick={() => changeZoom(1, 0)}
        >
          <Maximize2 size={16} />
        </IconBtn>
      </div>
    </section>
  );
}

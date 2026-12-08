import {
  CheckCircle2,
  CircleAlert,
  Pause,
  RotateCcw,
  UserRound,
  Zap,
} from "lucide-react";
import type { Status } from "@/lib/types";
import type { ConfirmAction, Confirmation } from "./shared";

export function caseStatusConfirmation(
  caseId: string,
  status: Status,
  onConfirm: ConfirmAction,
): Confirmation {
  const labels = {
    Closed: "Close case",
    Reopened: "Reopen case",
    Resolved: "Resolve case",
  } as const;
  const label =
    status === "Closed" || status === "Reopened" || status === "Resolved"
      ? labels[status]
      : `Move to ${status.toLowerCase()}`;
  const description = {
    Closed: `Closing ${caseId} marks its pending action items complete and retains the case history.`,
    Reopened: `Reopening ${caseId} returns it to active work and records the change in its history.`,
    Resolved: `The resolution you entered will be recorded and ${caseId} will be marked resolved.`,
  };
  return {
    title:
      (status === "Closed" || status === "Reopened" || status === "Resolved"
        ? label
        : "Update case status") + "?",
    description:
      status === "Closed" || status === "Reopened" || status === "Resolved"
        ? description[status]
        : `${caseId} will move to ${status}. The change will be recorded in its activity timeline.`,
    confirmLabel: label,
    variant:
      status === "Closed" || status === "Resolved" ? "warning" : "standard",
    icon:
      status === "Closed" || status === "Resolved"
        ? CircleAlert
        : status === "Reopened"
          ? RotateCcw
          : CheckCircle2,
    onConfirm,
  };
}

export function caseAssignmentConfirmation(
  caseId: string,
  assignee: string,
  department: string,
  onConfirm: ConfirmAction,
): Confirmation {
  return {
    title: "Assign case?",
    description: assignee
      ? `${caseId} and its pending action items will be assigned to ${assignee} in ${department}.`
      : `${caseId} will move to ${department}.`,
    icon: UserRound,
    confirmLabel: "Assign case",
    onConfirm,
  };
}

export function workflowStateConfirmation(
  name: string,
  active: boolean,
  onConfirm: ConfirmAction,
): Confirmation {
  const label = active ? "Activate workflow" : "Pause workflow";
  return {
    title: label + "?",
    description: active
      ? `“${name}” can run when its configured trigger occurs.`
      : `“${name}” will stop running automatically until it is activated again.`,
    confirmLabel: label,
    icon: active ? Zap : Pause,
    variant: active ? "standard" : "warning",
    onConfirm,
  };
}

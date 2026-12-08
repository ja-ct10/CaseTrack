export const STATUSES = [
  "New",
  "Assigned",
  "In Progress",
  "Pending",
  "Endorsed",
  "Resolved",
  "Closed",
  "Reopened",
] as const;
export const PRIORITIES = ["Low", "Medium", "High", "Critical"] as const;
export const CATEGORIES = [
  "Billing Concern",
  "Service Interruption",
  "Technical Concern",
  "Account Management",
  "Customer Complaint",
  "Payment Concern",
  "Service Request",
  "General Inquiry",
  "Other",
];
export const SOURCES = [
  "Email",
  "Phone",
  "Walk-in",
  "Web Form",
  "Social Media",
];
export const ROLES = [
  "Administrator",
  "CCR Supervisor",
  "CCR Agent",
  "Partner Office Staff",
  "Management",
] as const;
export const MODULES = [
  "dashboard",
  "cases",
  "actions",
  "endorsements",
  "team",
  "forecasting",
  "workflows",
  "reports",
  "processes",
  "users",
  "settings",
] as const;
export const PERMISSIONS = [
  "View",
  "Create",
  "Edit",
  "Delete",
  "Assign",
  "Export",
  "Approve",
  "Manage",
] as const;
export const REPORT_TYPES = [
  "Daily Case Summary",
  "Weekly Performance Report",
  "Monthly Operations Report",
  "Case Aging Report",
  "Individual Productivity Report",
  "Team Productivity Report",
  "SLA Compliance Report",
  "Endorsement Monitoring Report",
  "Case Volume Forecast Report",
  "Manpower Capacity Planning Report",
];
export type Status = (typeof STATUSES)[number];
export type Priority = (typeof PRIORITIES)[number];
export type Role = (typeof ROLES)[number];
export type Module = (typeof MODULES)[number];
export type Permission = (typeof PERMISSIONS)[number];
export type Availability = "Available" | "Busy" | "On Leave";
export interface Department {
  id: string;
  name: string;
  color: string;
}
export interface Office {
  id: string;
  name: string;
  contact: string;
  email: string;
  phone: string;
}
export interface Employee {
  id: string;
  name: string;
  email: string;
  role: Role;
  departmentId: string;
  officeId?: string;
  availability: Availability;
  capacity: number;
  active: boolean;
  schedule: string;
}
export interface SlaPolicy {
  id: string;
  category: string;
  priority: Priority;
  days: number;
  mode: "calendar" | "business";
  enabled: boolean;
}
export interface Resolution {
  summary: string;
  rootCause: string;
  finalAction: string;
  closingNotes: string;
}
export interface CaseRecord {
  id: string;
  subject: string;
  description: string;
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  category: string;
  source: string;
  priority: Priority;
  status: Status;
  agentId: string;
  departmentId: string;
  receivedAt: string;
  dueAt: string;
  sla: SlaPolicy | null;
  resolvedAt?: string;
  closedAt?: string;
  resolution?: Resolution;
  createdBy: string;
}
export interface CaseEvent {
  id: string;
  caseId: string;
  at: string;
  appliedAt?: string;
  actorId: string;
  kind: string;
  text: string;
  previousStatus?: Status;
  snapshot: Pick<
    CaseRecord,
    "status" | "agentId" | "departmentId" | "priority"
  >;
}
export interface ActionItem {
  id: string;
  caseId: string;
  title: string;
  type: "Task" | "Follow-up" | "Escalation";
  agentId: string;
  departmentId: string;
  priority: Priority;
  dueAt: string;
  status: "Pending" | "Completed";
  completedAt?: string;
  notes: string;
  sourceKey?: string;
}
export type EndorsementStatus =
  "Pending" | "Acknowledged" | "In Progress" | "Responded" | "Completed";
export interface Endorsement {
  id: string;
  caseId: string;
  officeId: string;
  endorsedBy: string;
  reason: string;
  createdAt: string;
  dueAt: string;
  lastFollowUp?: string;
  status: EndorsementStatus;
  response: string;
  respondedAt?: string;
}
export interface Attachment {
  id: string;
  caseId: string;
  name: string;
  type: string;
  size: number;
  dataUrl: string;
  createdAt: string;
}
export const TRIGGERS = [
  "New case received",
  "Case assigned",
  "Case status changed",
  "Case priority changed",
  "Resolution deadline approaching",
  "Case becomes overdue",
  "Endorsement response received",
  "Follow-up date reached",
  "Scheduled time reached",
];
export const ACTION_TYPES = [
  "Assign case to agent",
  "Change case priority",
  "Update case status",
  "Create action item",
  "Create follow-up",
  "Notify assigned employee",
  "Notify supervisor",
  "Escalate case",
  "Generate operational report",
];
export interface WorkflowAction {
  type: string;
  value: string;
  reportScheduleId?: string;
}
export type ConditionOperator =
  "eq" | "neq" | "num_eq" | "gt" | "lt" | "gte" | "lte";
export interface WorkflowCondition {
  field: string;
  operator: ConditionOperator | "equals" | "greater than" | "is";
  value: string;
}
export interface Workflow extends WorkflowCondition {
  id: string;
  name: string;
  description: string;
  trigger: string;
  yes: WorkflowAction[];
  no: WorkflowAction[];
  active: boolean;
  createdBy: string;
  schedule: string;
}
export interface Execution {
  id: string;
  workflowId: string;
  caseId: string;
  at: string;
  trigger: string;
  result: "Success" | "Failed" | "Skipped";
  details: string;
  key: string;
  simulated: boolean;
}
export interface Notice {
  id: string;
  userId: string;
  title: string;
  text: string;
  caseId?: string;
  module?: Module;
  at: string;
  read: boolean;
  category: string;
  sourceKey?: string;
}
export interface ReportConfig {
  name: string;
  type: string;
  from: string;
  to: string;
  departmentId: string;
  agentId: string;
  category: string;
  status: string;
  priority: string;
  columns: string[];
  charts: boolean;
  bucket?: string;
}
export interface Report {
  id: string;
  config: ReportConfig;
  at: string;
  by: string;
  format: "CSV" | "Excel" | "PDF";
  status: "Ready";
  rows: Record<string, string | number>[];
  metrics: Record<string, string | number>;
  sourceCaseIds?: string[];
  sourceEndorsementIds?: string[];
}
export interface ReportSchedule {
  id: string;
  name: string;
  type: string;
  frequency: "Daily" | "Weekly" | "Monthly";
  day: string;
  time: string;
  recipients: string;
  format: "CSV" | "Excel" | "PDF";
  active: boolean;
}
export interface Improvement {
  id: string;
  gap: string;
  solution: string;
  ownerId: string;
  priority: Priority;
  dueAt: string;
  status: "Planned" | "In Progress" | "Implemented";
}
export interface ProcessDoc {
  id: string;
  name: string;
  departmentId: string;
  ownerId: string;
  description: string;
  status: "Documented" | "Under Review" | "Improved";
  reviewedAt: string;
  asIs: string[];
  toBe: string[];
  documents: string;
  manual: string;
  problems: string;
  redundant: string;
  improvements: Improvement[];
  revisions: { at: string; by: string; text: string }[];
}
export interface CapacityInputs {
  volume: number;
  backlog: number;
  clearance: number;
  handling: number;
  hours: number;
  productive: number;
  employees: number;
  utilization: number;
}
export interface Scenario {
  id: string;
  name: string;
  inputs: CapacityInputs;
}
export interface Settings {
  organization: string;
  timezone: "Asia/Manila";
  workingDays: number[];
  hours: number;
  productive: number;
  thresholds: [number, number, number];
  approachingHours: number;
  notifications: Record<string, boolean>;
  reportFooter: string;
}
export interface AppState {
  version: 1;
  seededAt: string;
  currentUserId: string;
  theme: "light" | "dark";
  departments: Department[];
  offices: Office[];
  employees: Employee[];
  cases: CaseRecord[];
  events: CaseEvent[];
  actions: ActionItem[];
  endorsements: Endorsement[];
  files: Attachment[];
  workflows: Workflow[];
  executions: Execution[];
  notices: Notice[];
  reports: Report[];
  schedules: ReportSchedule[];
  processes: ProcessDoc[];
  policies: SlaPolicy[];
  categories: string[];
  sources: string[];
  permissions: Record<Role, Record<Module, Permission[]>>;
  settings: Settings;
  scenarios: Scenario[];
  audit: { id: string; at: string; by: string; text: string }[];
}
export interface DateRange {
  from: string;
  to: string;
}
export const CASE_FILTER_FIELDS = [
  "status",
  "priority",
  "category",
  "departmentId",
  "agentId",
] as const;
export type CaseFilterField = (typeof CASE_FILTER_FIELDS)[number];
export type CaseFilterSelections = Partial<Record<CaseFilterField, string[]>>;
export type Filters = DateRange & Partial<Record<CaseFilterField, string>>;
export type CaseFilterCriteria = Partial<DateRange> &
  Partial<Record<CaseFilterField, string | readonly string[]>> & {
    receivedRange?: DateRange;
  };
export type ReceivedDatePreset =
  "any" | "today" | "yesterday" | "week" | "month" | "year" | "custom";
export type CaseInput = Omit<
  CaseRecord,
  | "id"
  | "status"
  | "sla"
  | "createdBy"
  | "resolvedAt"
  | "closedAt"
  | "resolution"
> & { notes?: string };

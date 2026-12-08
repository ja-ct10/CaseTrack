"use client";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { toast } from "sonner";
import { z } from "zod";
import { makeSeed } from "./seed";
import { normalizeReportSchedules } from "./scheduling";
import { currentUser } from "./selectors";
import { applyCommand, type Command } from "./engine";
import { MODULES, PERMISSIONS, ROLES, STATUSES, type AppState } from "./types";
const STORAGE_KEY = "casetrack.demo.v1";
const PROCESS_BACKUP_KEY = `${STORAGE_KEY}.processes-backup`;
const baseSchema = z.object({
  version: z.literal(1),
  seededAt: z.iso.datetime(),
  currentUserId: z.string(),
  theme: z.enum(["light", "dark"]),
  cases: z.array(
    z.object({
      id: z.string(),
      subject: z.string(),
      receivedAt: z.iso.datetime(),
      dueAt: z.iso.datetime(),
      status: z.enum([
        "New",
        "Assigned",
        "In Progress",
        "Pending",
        "Endorsed",
        "Resolved",
        "Closed",
        "Reopened",
      ]),
      agentId: z.string(),
      departmentId: z.string(),
    }),
  ),
  employees: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      role: z.enum([
        "Administrator",
        "CCR Supervisor",
        "CCR Agent",
        "Partner Office Staff",
        "Management",
      ]),
    }),
  ),
  settings: z.object({
    timezone: z.literal("Asia/Manila"),
    workingDays: z.array(z.number()).min(1),
  }),
});
const recordArray = (fields: Record<string, z.ZodType>) =>
  z.array(z.object({ id: z.string(), ...fields }));
const requiredShapes = {
  departments: recordArray({ name: z.string(), color: z.string() }),
  offices: recordArray({
    name: z.string(),
    contact: z.string(),
    email: z.string(),
    phone: z.string(),
  }),
  events: recordArray({
    caseId: z.string(),
    at: z.iso.datetime(),
    appliedAt: z.iso.datetime().optional(),
    actorId: z.string(),
    kind: z.string(),
    text: z.string(),
    previousStatus: z.enum(STATUSES).optional(),
    snapshot: z.object({
      status: z.string(),
      agentId: z.string(),
      departmentId: z.string(),
      priority: z.string(),
    }),
  }),
  actions: recordArray({
    sourceKey: z.string().optional(),
    caseId: z.string(),
    title: z.string(),
    type: z.string(),
    agentId: z.string(),
    departmentId: z.string(),
    priority: z.string(),
    dueAt: z.iso.datetime(),
    status: z.string(),
    notes: z.string(),
  }),
  endorsements: recordArray({
    caseId: z.string(),
    officeId: z.string(),
    endorsedBy: z.string(),
    reason: z.string(),
    createdAt: z.iso.datetime(),
    dueAt: z.iso.datetime(),
    status: z.string(),
    response: z.string(),
  }),
  files: recordArray({
    caseId: z.string(),
    name: z.string(),
    type: z.string(),
    size: z.number(),
    dataUrl: z.string(),
    createdAt: z.iso.datetime(),
  }),
  workflows: recordArray({
    name: z.string(),
    description: z.string(),
    trigger: z.string(),
    field: z.string(),
    operator: z.string(),
    value: z.string(),
    yes: z.array(
      z.object({
        type: z.string(),
        value: z.string(),
        reportScheduleId: z.string().optional(),
      }),
    ),
    no: z.array(
      z.object({
        type: z.string(),
        value: z.string(),
        reportScheduleId: z.string().optional(),
      }),
    ),
    active: z.boolean(),
    createdBy: z.string(),
    schedule: z.string(),
  }),
  executions: recordArray({
    workflowId: z.string(),
    caseId: z.string(),
    at: z.iso.datetime(),
    trigger: z.string(),
    result: z.string(),
    details: z.string(),
    key: z.string(),
    simulated: z.boolean(),
  }),
  notices: recordArray({
    sourceKey: z.string().optional(),
    userId: z.string(),
    title: z.string(),
    text: z.string(),
    at: z.iso.datetime(),
    read: z.boolean(),
    category: z.string(),
  }),
  reports: recordArray({
    sourceCaseIds: z.array(z.string()).optional(),
    sourceEndorsementIds: z.array(z.string()).optional(),
    config: z.object({
      name: z.string(),
      type: z.string(),
      from: z.string(),
      to: z.string(),
      columns: z.array(z.string()),
      charts: z.boolean(),
    }),
    at: z.iso.datetime(),
    by: z.string(),
    format: z.string(),
    rows: z.array(z.record(z.string(), z.union([z.string(), z.number()]))),
    metrics: z.record(z.string(), z.union([z.string(), z.number()])),
  }),
  schedules: recordArray({
    name: z.string(),
    type: z.string(),
    frequency: z.string(),
    day: z.string(),
    time: z.string(),
    recipients: z.string(),
    format: z.string(),
    active: z.boolean(),
  }),
  policies: recordArray({
    category: z.string(),
    priority: z.string(),
    days: z.number().positive(),
    mode: z.enum(["calendar", "business"]),
    enabled: z.boolean(),
  }),
  audit: recordArray({
    at: z.iso.datetime(),
    by: z.string(),
    text: z.string(),
  }),
};
const settingsSchema = z.object({
  organization: z.string(),
  workingDays: z.array(z.number()).min(1),
  hours: z.number().positive(),
  productive: z.number().positive(),
  thresholds: z.tuple([z.number(), z.number(), z.number()]),
  approachingHours: z.number().positive(),
  notifications: z.record(z.string(), z.boolean()),
  reportFooter: z.string(),
});
const permissionSchema = z.record(
  z.enum(ROLES),
  z.record(z.enum(MODULES), z.array(z.enum(PERMISSIONS))),
);
export function validateStored(value: unknown): value is AppState {
  if (!baseSchema.safeParse(value).success) return false;
  const s = value as AppState;
  if (
    !settingsSchema.safeParse(s.settings).success ||
    !permissionSchema.safeParse(s.permissions).success
  )
    return false;
  if (
    !Object.entries(requiredShapes).every(
      ([key, schema]) => schema.safeParse(s[key as keyof AppState]).success,
    )
  )
    return false;
  if (
    !s.cases.every((c) =>
      [
        "description",
        "firstName",
        "lastName",
        "email",
        "phone",
        "category",
        "source",
        "priority",
      ].every((key) => typeof c[key as keyof typeof c] === "string"),
    )
  )
    return false;
  if (
    !s.employees.every(
      (u) =>
        typeof u.email === "string" &&
        typeof u.capacity === "number" &&
        typeof u.active === "boolean" &&
        typeof u.schedule === "string",
    )
  )
    return false;

  const arrays = [
    "departments",
    "offices",
    "events",
    "actions",
    "endorsements",
    "files",
    "workflows",
    "executions",
    "notices",
    "reports",
    "schedules",
    "policies",
    "categories",
    "sources",
    "scenarios",
    "audit",
  ] as const;
  if (!arrays.every((key) => Array.isArray(s[key])) || !s.permissions)
    return false;
  const ids = new Set(s.cases.map((c) => c.id));
  return (
    ids.size === s.cases.length &&
    s.employees.some((u) => u.id === s.currentUserId) &&
    s.endorsements.every((e) => ids.has(e.caseId)) &&
    s.actions.every((a) => ids.has(a.caseId))
  );
}
type ProcessBackup = {
  seededAt: unknown;
  processes: unknown;
  permissions: Partial<Record<(typeof ROLES)[number], unknown>>;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function extractLegacyProcesses(value: unknown): {
  data: unknown;
  backup?: ProcessBackup;
} {
  if (!isRecord(value) || !isRecord(value.permissions)) return { data: value };

  const permissions = { ...value.permissions };
  const retiredGrants: ProcessBackup["permissions"] = {};
  for (const role of ROLES) {
    const grants = permissions[role];
    if (!isRecord(grants) || !Object.hasOwn(grants, "processes")) continue;
    const { processes, ...remainingGrants } = grants;
    retiredGrants[role] = processes;
    permissions[role] = remainingGrants;
  }

  if (!Object.hasOwn(value, "processes") && !Object.keys(retiredGrants).length)
    return { data: value };

  const { processes, ...state } = value;
  return {
    data: { ...state, permissions },
    backup: { seededAt: value.seededAt, processes, permissions: retiredGrants },
  };
}

function persistProcessMigration(data: AppState, backup: ProcessBackup) {
  const archive: unknown = JSON.parse(
    localStorage.getItem(PROCESS_BACKUP_KEY) ?? "[]",
  );
  if (!Array.isArray(archive)) throw new Error("Invalid process backup archive.");

  const snapshot = JSON.stringify(backup);
  if (!archive.some((entry: unknown) => JSON.stringify(entry) === snapshot)) {
    localStorage.setItem(PROCESS_BACKUP_KEY, JSON.stringify([...archive, backup]));
  }
  localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
}

export type ActionResult =
  { ok: true; id?: string } | { ok: false; error: string };

type CommitOptions = { quiet?: boolean; requirePersistence?: boolean };

interface Context {
  state: AppState | null;
  now: number;
  commit: (command: Command, options?: CommitOptions) => ActionResult;
  selectedCase: string | null;
  openCase: (id: string | null) => void;
  refresh: () => void;
  reset: () => ActionResult;
  storageError: string;
  recover: () => void;
}
const AppContext = createContext<Context | null>(null);
export function AppProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AppState | null>(null);
  const ref = useRef<AppState | null>(null);
  const [now, setNow] = useState(0);
  const [selectedCase, openCase] = useState<string | null>(null);
  const [storageError, setStorageError] = useState("");
  const replace = useCallback((next: AppState, persistenceError?: string) => {
    normalizeReportSchedules(next);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      setStorageError("");
    } catch {
      if (persistenceError) throw new Error(persistenceError);
      setStorageError(
        "Browser storage is full or unavailable. Your changes are available in this session; export them before closing.",
      );
    }
    ref.current = next;
    setState(next);
    document.documentElement.classList.toggle("dark", next.theme === "dark");
  }, []);
  useEffect(() => {
    let active = true;
    queueMicrotask(() => {
      if (!active) return;
      try {
        const raw = localStorage.getItem(STORAGE_KEY);
        if (raw) {
          const { data, backup } = extractLegacyProcesses(JSON.parse(raw));
          if (!validateStored(data)) {
            setStorageError(
              "Saved demo data could not be read. Download a backup or reset the demo to recover.",
            );
            return;
          }
          if (backup) {
            try {
              persistProcessMigration(data, backup);
            } catch {
              setStorageError(
                "Saved data could not be migrated. Download the original backup before retrying.",
              );
              return;
            }
          }
          normalizeReportSchedules(data);
          ref.current = data;
          setState(data);
          document.documentElement.classList.toggle(
            "dark",
            data.theme === "dark",
          );
        } else replace(makeSeed());
      } catch {
        setStorageError(
          "Saved demo data could not be read. Download a backup or reset the demo to recover.",
        );
      }
      setNow(Date.now());
    });
    const timer = setInterval(() => setNow(Date.now()), 60000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [replace]);
  const commit = useCallback(
    (
      command: Command,
      { quiet = false, requirePersistence = false }: CommitOptions = {},
    ): ActionResult => {
      try {
        if (!ref.current)
          throw new Error(
            "Demo data is unavailable. Try again after it loads.",
          );
        const result = applyCommand(ref.current, command);
        replace(
          result.state,
          command.type === "workflow.save"
            ? "Browser storage is full or unavailable. The workflow could not be saved."
            : requirePersistence
              ? "Browser storage is full or unavailable. The changes could not be saved."
              : undefined,
        );
        setNow(Date.now());
        if (
          !quiet &&
          !["theme", "notice.read", "user.switch"].includes(command.type)
        )
          toast.success(
            command.type === "workflow.due"
              ? "Simulation completed; execution logs updated."
              : "Changes saved",
          );
        return { ok: true, id: result.id };
      } catch (error) {
        const message =
          error instanceof Error ? error.message : "Unable to save changes.";
        toast.error(message);
        return { ok: false, error: message };
      }
    },
    [replace],
  );
  const reset = (): ActionResult => {
    try {
      if (ref.current && currentUser(ref.current).role !== "Administrator")
        throw new Error("Only an administrator can reset demo data.");
      replace(
        makeSeed(),
        "Browser storage is unavailable. The demo data could not be reset.",
      );
      openCase(null);
      setNow(Date.now());
      toast.success("Demo data reset");
      return { ok: true };
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "Unable to reset demo data.";
      toast.error(message);
      return { ok: false, error: message };
    }
  };
  const recover = () => {
    const raw = localStorage.getItem(STORAGE_KEY) || "{}";
    const url = URL.createObjectURL(
      new Blob([raw], { type: "application/json" }),
    );
    const link = document.createElement("a");
    link.href = url;
    link.download = "casetrack-storage-backup.json";
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  return (
    <AppContext.Provider
      value={{
        state,
        now,
        commit,
        selectedCase,
        openCase,
        refresh: () => {
          setNow(Date.now());
          toast.success("View refreshed from shared demo data");
        },
        reset,
        storageError,
        recover,
      }}
    >
      {children}
    </AppContext.Provider>
  );
}
export function useApp() {
  const context = useContext(AppContext);
  if (!context) throw new Error("AppProvider is required");
  return context;
}
export function useData() {
  const app = useApp();
  if (!app.state) throw new Error("Demo data is still loading");
  return { ...app, state: app.state };
}

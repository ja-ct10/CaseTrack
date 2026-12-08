"use client";
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Profile } from "./profile";
import {
  Download,
  Moon,
  Plus,
  RotateCcw,
  Save,
  ShieldCheck,
  Sun,
  UsersRound,
} from "lucide-react";
import { useData } from "@/lib/store";
import { uid } from "@/lib/engine";
import { can, currentUser, departmentName } from "@/lib/selectors";
import {
  MODULES,
  PERMISSIONS,
  PRIORITIES,
  ROLES,
  STATUSES,
  type Employee,
  type Office,
  type Role,
  type Settings,
  type SlaPolicy,
} from "@/lib/types";
import {
  Avatar,
  Badge,
  Btn,
  demoResetConfirmation,
  DataTable,
  Field,
  Header,
  Metric,
  Modal,
  Panel,
  Select,
  Tabs,
  useConfirmation,
} from "./shared";
import {
  useDraftNavigation,
  useUnsavedDraft,
} from "./workflow-builder/workflow-navigation";
export function UsersPage() {
  const { state: s, commit } = useData();
  const { requestConfirmation } = useConfirmation();
  const [tab, setTab] = useState("Users");
  const [editing, setEditing] = useState<Employee | null>(null);
  const [role, setRole] = useState<Role>("CCR Agent");
  const [permissions, setPermissions] = useState(
    structuredClone(s.permissions),
  );
  const changedRoles = ROLES.filter(
    (role) =>
      role !== "Administrator" &&
      MODULES.some((module) =>
        PERMISSIONS.some(
          (permission) =>
            permissions[role][module].includes(permission) !==
            s.permissions[role][module].includes(permission),
        ),
      ),
  );
  const permissionDraft = useUnsavedDraft(
    changedRoles.length > 0,
    "role permissions",
  );
  return (
    <>
      <Header
        title="User Management"
        description="Manage demo identities and explore how role permissions shape the workspace."
        actions={
          can(s, "users", "Create") && (
            <Btn
              variant="primary"
              onClick={() =>
                setEditing({
                  id: uid("user"),
                  name: "",
                  email: "",
                  role: "CCR Agent",
                  departmentId: "d1",
                  availability: "Available",
                  capacity: 10,
                  active: true,
                  schedule: "Monday–Friday, 08:00–17:00",
                })
              }
            >
              <Plus size={15} />
              Add user
            </Btn>
          )
        }
      />
      <div className="notice-strip blue">
        <ShieldCheck size={16} />
        <span>
          Demo permissions demonstrate frontend behavior. They are not
          production authentication or authorization.
        </span>
      </div>
      <div className="metric-grid four">
        <Metric
          label="Total Users"
          value={s.employees.length}
          icon={UsersRound}
        />
        <Metric
          label="Active Users"
          value={s.employees.filter((u) => u.active).length}
        />
        <Metric label="Demo Roles" value={ROLES.length} />
        <Metric label="Internal Departments" value={s.departments.length} />
      </div>
      <Tabs
        items={["Users", "Permissions Matrix"]}
        value={tab}
        onChange={setTab}
      />
      {tab === "Users" ? (
        <Panel className="table-panel">
          <DataTable
            data={s.employees}
            searchPlaceholder="Search users…"
            columns={[
              {
                key: "name",
                label: "User",
                render: (u) => (
                  <div className="row">
                    <Avatar name={u.name} />
                    <div className="subject-cell">
                      <strong>{u.name}</strong>
                      <span>{u.email}</span>
                    </div>
                  </div>
                ),
              },
              {
                key: "role",
                label: "Role",
                render: (u) => <Badge>{u.role}</Badge>,
              },
              {
                key: "department",
                label: "Department",
                value: (u) => departmentName(s, u.departmentId),
              },
              {
                key: "active",
                label: "Account",
                value: (u) => (u.active ? "Active" : "Inactive"),
                render: (u) => (
                  <Badge tone={u.active ? "green" : "gray"}>
                    {u.active ? "Active" : "Inactive"}
                  </Badge>
                ),
              },
              {
                key: "actions",
                label: "",
                render: (u) =>
                  can(s, "users", "Edit") ? (
                    <Btn onClick={() => setEditing(u)}>Edit user</Btn>
                  ) : null,
              },
            ]}
            onRow={(u) => can(s, "users", "Edit") && setEditing(u)}
          />
        </Panel>
      ) : (
        <Panel
          title="Configure module permissions"
          subtitle="Record access remains limited to assigned cases or the partner office even when a module permission is enabled."
          actions={
            <Select
              label="Permission role"
              value={role}
              onChange={(v) => setRole(v as Role)}
              options={[...ROLES]}
              placeholder=""
            />
          }
        >
          <div className="table-scroll">
            <table className="permission-matrix">
              <thead>
                <tr>
                  <th>Module</th>
                  {PERMISSIONS.map((p) => (
                    <th key={p}>{p}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {MODULES.map((module) => (
                  <tr key={module}>
                    <td>{module[0].toUpperCase() + module.slice(1)}</td>
                    {PERMISSIONS.map((p) => (
                      <td key={p}>
                        <input
                          type="checkbox"
                          aria-label={role + " " + module + " " + p}
                          checked={permissions[role][module].includes(p)}
                          disabled={
                            role === "Administrator" ||
                            !can(s, "users", "Manage")
                          }
                          onChange={(e) =>
                            setPermissions({
                              ...permissions,
                              [role]: {
                                ...permissions[role],
                                [module]: e.target.checked
                                  ? [...permissions[role][module], p]
                                  : permissions[role][module].filter(
                                      (x) => x !== p,
                                    ),
                              },
                            })
                          }
                        />
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="muted text-xs mt">
            Administrator permissions stay enabled to keep the demo recoverable.
          </p>
          <div className="modal-actions">
            <Btn
              variant="primary"
              disabled={!changedRoles.length || !can(s, "users", "Manage")}
              onClick={() =>
                requestConfirmation({
                  title: "Update role permissions?",
                  description: `This can grant or remove module and action access for users in these roles: ${changedRoles.join(", ")}.`,
                  confirmLabel: "Update permissions",
                  variant: "warning",
                  onConfirm: () => {
                    const result = commit(
                      { type: "permissions.save", permissions },
                      { requirePersistence: true },
                    );
                    if (result.ok) permissionDraft.clearDraft();
                    return result;
                  },
                })
              }
            >
              <Save size={14} />
              Save permissions
            </Btn>
          </div>
        </Panel>
      )}
      {editing && <UserForm value={editing} onClose={() => setEditing(null)} />}
    </>
  );
}
function UserForm({
  value,
  onClose,
}: {
  value: Employee;
  onClose: () => void;
}) {
  const { state: s, commit } = useData();
  const router = useRouter();
  const { followLink } = useDraftNavigation();
  const { requestConfirmation } = useConfirmation();
  const [v, setV] = useState(value);
  const { dismiss, clearDraft } = useUnsavedDraft(
    JSON.stringify(v) !== JSON.stringify(value),
    value.name ? `the user record for ${value.name}` : "the new user",
  );
  const close = () => dismiss(onClose);
  const patch = (p: Partial<Employee>) => setV({ ...v, ...p });
  const accessChanged =
    !!value.name && (v.role !== value.role || v.officeId !== value.officeId);
  const deactivating = !!value.name && value.active && !v.active;
  const teamHref = "/team?employee=" + value.id + "&tab=Availability";
  return (
    <Modal
      open
      onClose={close}
      title={value.name ? "Edit " + value.name : "Add a demo user"}
      description="Local demonstration identity; no invitation or email will be sent."
    >
      <form
        className="form-stack"
        onSubmit={(e) => {
          e.preventDefault();
          const persist = () => {
            const result = commit(
              { type: "user.save", record: v },
              { requirePersistence: deactivating || accessChanged },
            );
            if (result.ok) {
              clearDraft();
              onClose();
            }
            return result;
          };
          if (!deactivating && !accessChanged) {
            persist();
            return;
          }
          requestConfirmation({
            title: deactivating ? "Deactivate user?" : "Update user access?",
            description: deactivating
              ? `“${value.name}” will no longer be available as an active demo identity.`
              : `Saving the role and office changes for “${value.name}” can change which modules, records, and actions they can access.`,
            confirmLabel: deactivating
              ? "Deactivate user"
              : "Update user access",
            variant: "warning",
            onConfirm: persist,
          });
        }}
      >
        <Field label="Full name" required>
          <input
            className="input"
            value={v.name}
            placeholder="Enter full name"
            onChange={(e) => patch({ name: e.target.value })}
            required
          />
        </Field>
        <Field label="Email" required>
          <input
            className="input"
            type="email"
            value={v.email}
            placeholder="name@example.com"
            onChange={(e) => patch({ email: e.target.value })}
            required
          />
        </Field>
        <Field label="Role">
          <Select
            value={v.role}
            onChange={(role) =>
              patch({
                role: role as Role,
                officeId:
                  role === "Partner Office Staff"
                    ? v.officeId || "o1"
                    : v.officeId,
              })
            }
            options={[...ROLES]}
            placeholder=""
          />
        </Field>
        <Field label="Department">
          <Select
            value={v.departmentId}
            onChange={(departmentId) => patch({ departmentId })}
            options={s.departments.map((d) => ({ value: d.id, label: d.name }))}
            placeholder=""
          />
        </Field>
        {v.role === "Partner Office Staff" && (
          <Field label="Authorized partner office">
            <Select
              value={v.officeId || "o1"}
              onChange={(officeId) => patch({ officeId })}
              options={s.offices.map((o) => ({ value: o.id, label: o.name }))}
              placeholder=""
            />
          </Field>
        )}
        {value.name && can(s, "team") && (
          <Link
            className="text-link"
            href={teamHref}
            onNavigate={(event) =>
              followLink(event, () => router.push(teamHref))
            }
          >
            Manage availability, capacity, and schedule in Team Management
          </Link>
        )}
        <label className="checkbox-label">
          <input
            type="checkbox"
            checked={v.active}
            onChange={(e) => patch({ active: e.target.checked })}
          />
          Account active
        </label>
        <div className="modal-actions">
          <Btn onClick={close}>Cancel</Btn>
          <Btn type="submit" variant="primary">
            Save user
          </Btn>
        </div>
      </form>
    </Modal>
  );
}
const SETTINGS_GROUPS = [
  {
    id: "general",
    label: "General",
    sections: ["General Settings", "Profile Settings"],
  },
  {
    id: "organization",
    label: "Organization",
    sections: ["Departments and Partner Offices"],
  },
  {
    id: "case-configuration",
    label: "Case Configuration",
    sections: [
      "Case Categories",
      "Case Priorities",
      "Case Statuses",
      "Case Sources",
      "SLA Policies",
    ],
  },
  {
    id: "operational-configuration",
    label: "Operational Configuration",
    sections: ["Working Hours", "Workload Configuration"],
  },
  {
    id: "preferences",
    label: "Preferences",
    sections: [
      "Notification Preferences",
      "Report Configuration",
      "Appearance",
    ],
  },
] as const;

type SettingsSection = (typeof SETTINGS_GROUPS)[number]["sections"][number];

export function SettingsPage() {
  const app = useData();
  const { state: s, commit, reset, recover } = app;
  const { requestConfirmation } = useConfirmation();
  const { leave } = useDraftNavigation();
  const [section, setSection] = useState<SettingsSection>("General Settings");
  const [draft, setDraft] = useState<Settings>(structuredClone(s.settings));
  const [policy, setPolicy] = useState<SlaPolicy | null>(null);
  const [office, setOffice] = useState<Office | null>(null);
  const [newValue, setNewValue] = useState("");
  const [deptName, setDeptName] = useState("");
  const [policyCategory, setPolicyCategory] = useState("");
  const settingsKey = (settings: Settings) =>
    JSON.stringify({
      ...settings,
      workingDays: [...settings.workingDays].sort(),
    });
  const settingsDraft = useUnsavedDraft(
    settingsKey(draft) !== settingsKey(s.settings),
    "workspace settings",
  );
  useUnsavedDraft(!!deptName.trim(), "the new department");
  useUnsavedDraft(!!newValue.trim(), "the new catalog value");
  const patch = (p: Partial<Settings>) => setDraft({ ...draft, ...p });
  const saveSettings = () => {
    if (commit({ type: "settings.save", record: draft }).ok)
      settingsDraft.clearDraft();
  };
  return (
    <>
      <Header
        title="Settings"
        description="Configure the sample policies, working practices, and preferences behind CaseTrack."
      />
      <div className="settings-layout">
        <nav className="settings-nav" aria-label="Settings sections">
          {SETTINGS_GROUPS.map(({ id, label, sections }) => (
            <div
              key={id}
              className="settings-nav-group"
              role="group"
              aria-labelledby={`settings-group-${id}`}
            >
              <h2 className="settings-nav-heading" id={`settings-group-${id}`}>
                {label}
              </h2>
              <div className="settings-nav-items">
                {sections.map((item) => (
                  <button
                    key={item}
                    type="button"
                    className={section === item ? "active" : ""}
                    aria-current={section === item ? "true" : undefined}
                    onClick={() => {
                      if (section === "Profile Settings" && item !== section)
                        leave(() => setSection(item), "profile");
                      else setSection(item);
                    }}
                  >
                    {item}
                  </button>
                ))}
              </div>
            </div>
          ))}
        </nav>
        <Panel title={section}>
          <fieldset
            className="settings-fields"
            disabled={
              !can(s, "settings", "Manage") &&
              !["Profile Settings", "Appearance"].includes(section)
            }
          >
            {section === "General Settings" && (
              <div className="form-stack">
                <Field label="Organization / department name">
                  <input
                    className="input"
                    value={draft.organization}
                    placeholder="Enter organization or department name"
                    onChange={(e) => patch({ organization: e.target.value })}
                  />
                </Field>
                <Field label="Time zone">
                  <input
                    className="input"
                    value="Asia/Manila (UTC+08:00)"
                    readOnly
                  />
                </Field>
                <Btn variant="primary" onClick={saveSettings}>
                  <Save size={14} />
                  Save settings
                </Btn>
                <div className="settings-divider" />
                <h3>Demo data</h3>
                <p className="muted">
                  All records are fictional and stored in this browser.
                  Resetting clears local edits, attachments, saved reports, and
                  scenarios.
                </p>
                <div className="row wrap">
                  <Btn onClick={recover}>
                    <Download size={14} />
                    Download data backup
                  </Btn>
                  {currentUser(s).role === "Administrator" && (
                    <Btn
                      variant="danger"
                      onClick={() =>
                        requestConfirmation(demoResetConfirmation(reset))
                      }
                    >
                      <RotateCcw size={14} />
                      Reset demo data
                    </Btn>
                  )}
                </div>
                <div className="notice-strip blue">
                  CaseTrack v1.0.0 · Local prototype · No external services
                </div>
              </div>
            )}
            {section === "Profile Settings" && (
              <Profile key={s.currentUserId} />
            )}
            {section === "Departments and Partner Offices" && (
              <div className="form-stack">
                <h3>Internal departments</h3>
                {s.departments.map((d) => (
                  <div className="row spread record-card" key={d.id}>
                    <span className="row">
                      <i
                        className="department-dot"
                        style={{ background: d.color }}
                      />
                      {d.name}
                    </span>
                    <span className="muted">
                      {
                        s.employees.filter((u) => u.departmentId === d.id)
                          .length
                      }{" "}
                      employees
                    </span>
                  </div>
                ))}
                <div className="row">
                  <input
                    className="input"
                    aria-label="New department"
                    value={deptName}
                    onChange={(e) => setDeptName(e.target.value)}
                    placeholder="Enter department name"
                  />
                  <Btn
                    disabled={!deptName.trim()}
                    onClick={() => {
                      if (
                        commit({
                          type: "department.save",
                          record: {
                            id: uid("department"),
                            name: deptName,
                            color: "#2563eb",
                          },
                        }).ok
                      )
                        setDeptName("");
                    }}
                  >
                    <Plus size={14} />
                    Add
                  </Btn>
                </div>
                <div className="section-actions">
                  <h3>Partner offices</h3>
                  <Btn
                    onClick={() =>
                      setOffice({
                        id: uid("office"),
                        name: "",
                        contact: "",
                        email: "",
                        phone: "",
                      })
                    }
                  >
                    <Plus size={14} />
                    Add office
                  </Btn>
                </div>
                {s.offices.map((o) => (
                  <button
                    key={o.id}
                    className="record-card row spread text-left"
                    onClick={() => setOffice(o)}
                  >
                    <div>
                      <strong>{o.name}</strong>
                      <p>
                        {o.contact} · {o.email}
                      </p>
                    </div>
                    <span className="text-link">Edit</span>
                  </button>
                ))}
              </div>
            )}
            {(section === "Case Categories" || section === "Case Sources") && (
              <div className="form-stack">
                {(section === "Case Categories" ? s.categories : s.sources).map(
                  (value) => (
                    <div className="record-card row spread" key={value}>
                      <strong>{value}</strong>
                      <Badge tone="gray">Available</Badge>
                    </div>
                  ),
                )}
                <div className="row">
                  <input
                    className="input"
                    aria-label="New catalog value"
                    value={newValue}
                    onChange={(e) => setNewValue(e.target.value)}
                    placeholder={
                      section === "Case Categories"
                        ? "Enter category name"
                        : "Enter source name"
                    }
                  />
                  <Btn
                    disabled={!newValue.trim()}
                    onClick={() => {
                      const key =
                        section === "Case Categories"
                          ? "categories"
                          : "sources";
                      if (
                        commit({
                          type: "catalog.save",
                          key,
                          values: [...s[key], newValue],
                        }).ok
                      )
                        setNewValue("");
                    }}
                  >
                    <Plus size={14} />
                    Add
                  </Btn>
                </div>
                <p className="muted text-xs">
                  Existing labels are retained to preserve case history.
                </p>
              </div>
            )}
            {section === "Case Priorities" && (
              <div className="form-stack">
                {PRIORITIES.map((p, i) => (
                  <div className="record-card row spread" key={p}>
                    <Badge>{p}</Badge>
                    <span className="muted">
                      {
                        [
                          "Routine concern",
                          "Normal operational priority",
                          "Prompt attention needed",
                          "Immediate attention required",
                        ][i]
                      }
                    </span>
                  </div>
                ))}
                <p className="muted">
                  Priority labels stay consistent across case rules, workflows,
                  and SLA policies. Configure deadline durations under SLA
                  Policies.
                </p>
              </div>
            )}
            {section === "Case Statuses" && (
              <>
                <div className="status-flow">
                  {STATUSES.map((st) => (
                    <Badge key={st}>{st}</Badge>
                  ))}
                </div>
                <p className="muted mt">
                  The prototype uses a fixed lifecycle to keep transitions and
                  reporting consistent. Overdue is a calculated indicator, not a
                  lifecycle status.
                </p>
              </>
            )}
            {section === "SLA Policies" && (
              <>
                <div className="notice-strip blue">
                  Policy changes apply to new cases. Existing cases preserve
                  their original policy and deadline. Business days use
                  configured working weekdays; public holidays are not included.
                </div>
                <div className="row spread mt">
                  <Select
                    value={policyCategory}
                    onChange={setPolicyCategory}
                    options={s.categories}
                    placeholder="All categories"
                  />
                  <Btn
                    onClick={() =>
                      setPolicy({
                        id: uid("sla"),
                        category: s.categories[0],
                        priority: "Medium",
                        days: 5,
                        mode: "business",
                        enabled: true,
                      })
                    }
                  >
                    <Plus size={14} />
                    New policy
                  </Btn>
                </div>
                <DataTable
                  data={s.policies.filter(
                    (p) => !policyCategory || p.category === policyCategory,
                  )}
                  searchPlaceholder="Search SLA policies…"
                  columns={[
                    { key: "category", label: "Category" },
                    {
                      key: "priority",
                      label: "Priority",
                      render: (p) => <Badge>{p.priority}</Badge>,
                    },
                    { key: "days", label: "Days" },
                    { key: "mode", label: "Calculation" },
                    {
                      key: "enabled",
                      label: "Status",
                      value: (p) => (p.enabled ? "Enabled" : "Disabled"),
                      render: (p) => (
                        <Badge tone={p.enabled ? "green" : "gray"}>
                          {p.enabled ? "Enabled" : "Disabled"}
                        </Badge>
                      ),
                    },
                    {
                      key: "actions",
                      label: "",
                      render: (p) => (
                        <Btn onClick={() => setPolicy(p)}>Edit</Btn>
                      ),
                    },
                  ]}
                />
              </>
            )}
            {section === "Working Hours" && (
              <div className="form-stack">
                <fieldset>
                  <legend>Working weekdays</legend>
                  <div className="weekday-grid">
                    {[
                      "Sunday",
                      "Monday",
                      "Tuesday",
                      "Wednesday",
                      "Thursday",
                      "Friday",
                      "Saturday",
                    ].map((day, i) => (
                      <label className="checkbox-label" key={day}>
                        <input
                          type="checkbox"
                          checked={draft.workingDays.includes(i)}
                          onChange={(e) =>
                            patch({
                              workingDays: e.target.checked
                                ? [...draft.workingDays, i]
                                : draft.workingDays.filter((d) => d !== i),
                            })
                          }
                        />
                        {day}
                      </label>
                    ))}
                  </div>
                </fieldset>
                <div className="form-grid">
                  <Field label="Scheduled productive shift hours">
                    <input
                      className="input"
                      type="number"
                      min={1}
                      max={24}
                      value={draft.hours}
                      onChange={(e) => patch({ hours: Number(e.target.value) })}
                    />
                  </Field>
                  <Field label="Productive time (%)">
                    <input
                      className="input"
                      type="number"
                      min={1}
                      max={100}
                      value={draft.productive}
                      onChange={(e) =>
                        patch({ productive: Number(e.target.value) })
                      }
                    />
                  </Field>
                </div>
                <p className="muted">
                  New business-day SLA deadlines use these working weekdays. The
                  staffing calculator keeps its explicit scenario assumptions.
                </p>
                <Btn variant="primary" onClick={saveSettings}>
                  Save working hours
                </Btn>
              </div>
            )}
            {section === "Workload Configuration" && (
              <div className="form-stack">
                <p className="muted">
                  Active cases ÷ employee daily capacity. Per-employee capacity
                  is editable in User Management.
                </p>
                {[
                  "Available capacity below (%)",
                  "Moderate workload through (%)",
                  "High workload through (%)",
                ].map((label, i) => (
                  <Field label={label} key={label}>
                    <input
                      className="input"
                      type="number"
                      min={1}
                      value={draft.thresholds[i]}
                      onChange={(e) => {
                        const thresholds = [
                          ...draft.thresholds,
                        ] as Settings["thresholds"];
                        thresholds[i] = Number(e.target.value);
                        patch({ thresholds });
                      }}
                    />
                  </Field>
                ))}
                <Field label="Deadline approaching threshold (hours)">
                  <input
                    className="input"
                    type="number"
                    min={1}
                    value={draft.approachingHours}
                    onChange={(e) =>
                      patch({ approachingHours: Number(e.target.value) })
                    }
                  />
                </Field>
                <Btn variant="primary" onClick={saveSettings}>
                  Save workload configuration
                </Btn>
              </div>
            )}
            {section === "Notification Preferences" && (
              <div className="form-stack">
                {Object.entries(draft.notifications).map(([key, value]) => (
                  <label className="record-card row spread" key={key}>
                    <span>
                      <strong>{key}</strong>
                      <p className="muted text-xs">
                        Simulated in-app notifications
                      </p>
                    </span>
                    <input
                      type="checkbox"
                      checked={value}
                      onChange={(e) =>
                        patch({
                          notifications: {
                            ...draft.notifications,
                            [key]: e.target.checked,
                          },
                        })
                      }
                    />
                  </label>
                ))}
                <Btn variant="primary" onClick={saveSettings}>
                  Save preferences
                </Btn>
              </div>
            )}
            {section === "Report Configuration" && (
              <div className="form-stack">
                <Field label="Report footer">
                  <textarea
                    className="input"
                    value={draft.reportFooter}
                    placeholder="Enter report footer text"
                    onChange={(e) => patch({ reportFooter: e.target.value })}
                  />
                </Field>
                <p className="muted">
                  Exports support CSV, Excel, and browser print-to-PDF.
                  Configure daily, weekly, and monthly schedules in Reports.
                </p>
                <Btn variant="primary" onClick={saveSettings}>
                  Save report configuration
                </Btn>
              </div>
            )}
            {section === "Appearance" && (
              <div className="appearance-options">
                <button
                  className={s.theme === "light" ? "selected" : ""}
                  onClick={() => commit({ type: "theme", theme: "light" })}
                >
                  <Sun size={28} />
                  <strong>Light</strong>
                  <span>Clear, familiar, and focused</span>
                </button>
                <button
                  className={s.theme === "dark" ? "selected" : ""}
                  onClick={() => commit({ type: "theme", theme: "dark" })}
                >
                  <Moon size={28} />
                  <strong>Dark</strong>
                  <span>Comfortable in low light</span>
                </button>
              </div>
            )}
          </fieldset>
        </Panel>
      </div>
      {policy && <PolicyForm value={policy} onClose={() => setPolicy(null)} />}
      {office && <OfficeForm value={office} onClose={() => setOffice(null)} />}
    </>
  );
}
function PolicyForm({
  value,
  onClose,
}: {
  value: SlaPolicy;
  onClose: () => void;
}) {
  const { state: s, commit } = useData();
  const [v, setV] = useState(value);
  const { dismiss, clearDraft } = useUnsavedDraft(
    JSON.stringify(v) !== JSON.stringify(value),
    "the SLA policy",
  );
  const close = () => dismiss(onClose);
  return (
    <Modal
      open
      onClose={close}
      title="Configure SLA policy"
      description="The selected category and priority identify one applicable policy."
    >
      <form
        className="form-stack"
        onSubmit={(e) => {
          e.preventDefault();
          if (commit({ type: "policy.save", record: v }).ok) {
            clearDraft();
            onClose();
          }
        }}
      >
        <Field label="Category">
          <Select
            value={v.category}
            onChange={(category) => setV({ ...v, category })}
            options={s.categories}
            placeholder=""
          />
        </Field>
        <Field label="Priority">
          <Select
            value={v.priority}
            onChange={(priority) =>
              setV({ ...v, priority: priority as SlaPolicy["priority"] })
            }
            options={[...PRIORITIES]}
            placeholder=""
          />
        </Field>
        <Field label="Resolution days">
          <input
            className="input"
            type="number"
            min={1}
            value={v.days}
            onChange={(e) => setV({ ...v, days: Number(e.target.value) })}
            required
          />
        </Field>
        <Field label="Calculation">
          <Select
            value={v.mode}
            onChange={(mode) => setV({ ...v, mode: mode as SlaPolicy["mode"] })}
            options={[
              { value: "calendar", label: "Calendar days" },
              { value: "business", label: "Business weekdays" },
            ]}
            placeholder=""
          />
        </Field>
        <label className="checkbox-label">
          <input
            type="checkbox"
            checked={v.enabled}
            onChange={(e) => setV({ ...v, enabled: e.target.checked })}
          />
          Policy enabled
        </label>
        <div className="modal-actions">
          <Btn onClick={close}>Cancel</Btn>
          <Btn variant="primary" type="submit">
            Save policy
          </Btn>
        </div>
      </form>
    </Modal>
  );
}
function OfficeForm({
  value,
  onClose,
}: {
  value: Office;
  onClose: () => void;
}) {
  const { commit } = useData();
  const [v, setV] = useState(value);
  const { dismiss, clearDraft } = useUnsavedDraft(
    JSON.stringify(v) !== JSON.stringify(value),
    "the partner office",
  );
  const close = () => dismiss(onClose);
  return (
    <Modal open onClose={close} title="Partner office details">
      <form
        className="form-stack"
        onSubmit={(e) => {
          e.preventDefault();
          if (commit({ type: "office.save", record: v }).ok) {
            clearDraft();
            onClose();
          }
        }}
      >
        {(
          [
            ["name", "Office name", "Enter office name"],
            ["contact", "Contact person", "Enter contact person's full name"],
            ["email", "Contact email", "name@example.com"],
            ["phone", "Contact phone", "09171234567"],
          ] as const
        ).map(([key, label, placeholder]) => (
          <Field key={key} label={label} required>
            <input
              className="input"
              value={v[key]}
              placeholder={placeholder}
              type={key === "email" ? "email" : "text"}
              onChange={(e) => setV({ ...v, [key]: e.target.value })}
              required
            />
          </Field>
        ))}
        <div className="modal-actions">
          <Btn onClick={close}>Cancel</Btn>
          <Btn variant="primary" type="submit">
            Save office
          </Btn>
        </div>
      </form>
    </Modal>
  );
}

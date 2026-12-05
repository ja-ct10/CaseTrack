"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState, useSyncExternalStore } from "react";
import {
  Activity,
  ArrowRight,
  Bell,
  BookOpen,
  BriefcaseBusiness,
  CalendarClock,
  ChartNoAxesCombined,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CircleHelp,
  FileBarChart,
  FolderKanban,
  GitBranch,
  LayoutDashboard,
  LockKeyhole,
  Menu,
  Moon,
  Play,
  Search,
  Send,
  Settings2,
  ShieldCheck,
  Sun,
  UsersRound,
  X,
} from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "./ui/dropdown-menu";
import { useApp, useData } from "@/lib/store";
import { uid } from "@/lib/engine";
import { can, currentUser, visibleCases } from "@/lib/selectors";
import { addDays, dateTime, iso, periodRange } from "@/lib/dates";
import { MODULES, ROLES, type Module } from "@/lib/types";
import {
  Avatar,
  Badge,
  Btn,
  Confirm,
  Empty,
  IconBtn,
  Modal,
  SavedMark,
  Select,
  Tabs,
} from "./shared";
import { CaseDetails } from "./case-tools";
import { Dashboard } from "./dashboard";
import { CasesPage } from "./cases-page";
import { ActionsPage, EndorsementsPage } from "./operations";
import { ForecastPage, TeamPage } from "./planning-pages";
import { WorkflowsPage } from "./workflows-page";
import { ReportsPage } from "./reports-page";
import { ProcessesPage } from "./processes-page";
import { SettingsPage, UsersPage } from "./admin-pages";
const NAV = [
  {
    label: "Workspace",
    items: [
      { id: "dashboard", name: "Dashboard", icon: LayoutDashboard },
      { id: "cases", name: "Cases", icon: FolderKanban },
      { id: "actions", name: "Action Center", icon: CalendarClock },
    ],
  },
  {
    label: "Operations",
    items: [
      { id: "endorsements", name: "Endorsements", icon: Send },
      { id: "team", name: "Team Management", icon: UsersRound },
      {
        id: "forecasting",
        name: "Forecasting & Capacity",
        icon: ChartNoAxesCombined,
      },
    ],
  },
  {
    label: "Automation & Insights",
    items: [
      { id: "workflows", name: "Workflows", icon: GitBranch },
      { id: "reports", name: "Reports & Analytics", icon: FileBarChart },
      { id: "processes", name: "Process Documentation", icon: BookOpen },
    ],
  },
  {
    label: "Administration",
    items: [
      { id: "users", name: "User Management", icon: ShieldCheck },
      { id: "settings", name: "Settings", icon: Settings2 },
    ],
  },
];
const subscribeHydration = () => () => {};
export function Workspace() {
  const app = useApp();
  // Keep the server and first hydration render identical even if local data
  // initializes before Next.js hydrates this Suspense boundary.
  const hydrated = useSyncExternalStore(
    subscribeHydration,
    () => true,
    () => false,
  );
  if (!hydrated || !app.state)
    return (
      <div className="boot">
        <div className="brand-symbol">
          <BriefcaseBusiness size={26} />
        </div>
        <h1>CaseTrack</h1>
        <p>{app.storageError || "Preparing your operational workspace…"}</p>
        {app.storageError && (
          <div className="row">
            <Btn onClick={app.recover}>Download backup</Btn>
            <Btn variant="primary" onClick={app.reset}>
              Reset demo data
            </Btn>
          </div>
        )}
      </div>
    );
  return <ReadyWorkspace />;
}
function ReadyWorkspace() {
  const {
    state: s,
    now,
    commit,
    openCase,
    storageError,
    recover,
    reset,
    guide,
    setGuide,
  } = useData();
  const pathname = usePathname();
  const router = useRouter();
  const page = (pathname.split("/")[1] || "dashboard") as Module;
  const nav = NAV.flatMap((g) => g.items).find((i) => i.id === page);
  const group = NAV.find((g) => g.items.some((i) => i.id === page));
  const [collapsed, setCollapsed] = useState(false);
  const [mobile, setMobile] = useState(false);
  const [search, setSearch] = useState(false);
  const [notice, setNotice] = useState(false);
  const [profile, setProfile] = useState(false);
  const [resetting, setResetting] = useState(false);
  const user = currentUser(s);
  const unread = s.notices.filter(
    (n) => n.userId === user.id && !n.read,
  ).length;
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === "k") {
        e.preventDefault();
        setSearch(true);
      }
      if (e.key === "Escape") setMobile(false);
    };
    document.addEventListener("keydown", handler);
    return () => document.removeEventListener("keydown", handler);
  }, []);
  const switchUser = (id: string) => {
    commit({ type: "user.switch", id });
    openCase(null);
    const next = { ...s, currentUserId: id };
    const accessible = MODULES.find((m) => can(next, m)) || "dashboard";
    if (!can(next, page)) router.push("/" + accessible);
  };
  const views: Record<Module, React.ReactNode> = {
    dashboard: <Dashboard />,
    cases: <CasesPage />,
    actions: <ActionsPage />,
    endorsements: <EndorsementsPage />,
    team: <TeamPage />,
    forecasting: <ForecastPage />,
    workflows: <WorkflowsPage />,
    reports: <ReportsPage />,
    processes: <ProcessesPage />,
    users: <UsersPage />,
    settings: <SettingsPage />,
  };
  return (
    <div
      className={
        "app-shell " +
        (collapsed ? "sidebar-collapsed " : "") +
        (mobile ? "mobile-open" : "")
      }
    >
      {mobile && (
        <button
          className="mobile-backdrop"
          aria-label="Close navigation"
          onClick={() => setMobile(false)}
        />
      )}
      <aside className="sidebar">
        <Link
          href="/dashboard"
          className="brand"
          onClick={() => setMobile(false)}
        >
          <div className="brand-symbol">
            <BriefcaseBusiness size={22} />
          </div>
          <div className="brand-copy">
            <strong>
              CaseTrack
              <span />
            </strong>
            <span>CASE RESOLUTION WORKSPACE</span>
          </div>
        </Link>
        <div className="workspace-label">
          <span className="workspace-avatar">CR</span>
          <div>
            <strong>Customer Advocacy</strong>
            <span>Internal operations</span>
          </div>
          <ChevronDown size={13} />
        </div>
        <nav className="primary-nav" aria-label="Main navigation">
          {NAV.map((g) => (
            <div className="nav-group" key={g.label}>
              <div className="nav-group-label">{g.label}</div>
              {g.items.map((item) => {
                const allowed = can(s, item.id as Module);
                const inner = (
                  <>
                    <item.icon size={17} />
                    <span>{item.name}</span>
                    {item.id === "actions" && allowed && (
                      <b>
                        {
                          visibleCases(s).filter(
                            (c) =>
                              !["Resolved", "Closed"].includes(c.status) &&
                              c.dueAt < iso(now),
                          ).length
                        }
                      </b>
                    )}
                    {!allowed && <LockKeyhole size={12} />}
                  </>
                );
                return allowed ? (
                  <Link
                    key={item.id}
                    href={"/" + item.id}
                    className={"nav-item " + (page === item.id ? "active" : "")}
                    aria-current={page === item.id ? "page" : undefined}
                    title={item.name}
                    onClick={() => setMobile(false)}
                  >
                    {inner}
                  </Link>
                ) : (
                  <button
                    className="nav-item locked"
                    disabled
                    title={"Unavailable to " + user.role}
                    key={item.id}
                  >
                    {inner}
                  </button>
                );
              })}
            </div>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <button className="demo-card" onClick={() => setGuide(!guide)}>
            <span className="demo-card-icon">
              <Play size={16} />
            </span>
            <div>
              <strong>Explore the full case journey</strong>
              <span>Start the guided demonstration</span>
            </div>
            <ArrowRight size={13} />
          </button>
          <div className="sidebar-user">
            <Avatar name={user.name} />
            <div>
              <strong>{user.name}</strong>
              <span>{user.role}</span>
            </div>
            <button
              aria-label="Collapse sidebar"
              className="collapse-btn"
              onClick={() => setCollapsed(!collapsed)}
            >
              {collapsed ? (
                <ChevronRight size={15} />
              ) : (
                <ChevronLeft size={15} />
              )}
            </button>
          </div>
          <div className="version-row">
            <span>v1.0.0</span>
            <span>
              <i />
              Local demo
            </span>
          </div>
        </div>
      </aside>
      <div className="main-shell">
        <header className="topbar">
          <div className="breadcrumb">
            <IconBtn
              label="Open navigation"
              className="mobile-menu"
              onClick={() => setMobile(true)}
            >
              <Menu size={19} />
            </IconBtn>
            <span>{group?.label || "Workspace"}</span>
            <ChevronRight size={12} />
            <strong>{nav?.name || "Not found"}</strong>
          </div>
          <div className="topbar-controls">
            <button className="global-search" onClick={() => setSearch(true)}>
              <Search size={16} />
              <span>Search anything…</span>
              <kbd>⌘ K</kbd>
            </button>
            <span className="demo-pill">
              <i />
              Demo workspace
            </span>
            <IconBtn
              label={
                s.theme === "light"
                  ? "Switch to dark mode"
                  : "Switch to light mode"
              }
              onClick={() =>
                commit({
                  type: "theme",
                  theme: s.theme === "light" ? "dark" : "light",
                })
              }
            >
              {s.theme === "light" ? <Moon size={18} /> : <Sun size={18} />}
            </IconBtn>
            <button
              className="notification-button"
              aria-label={"Notifications, " + unread + " unread"}
              onClick={() => setNotice(true)}
            >
              <Bell size={18} />
              {unread > 0 && <span>{unread}</span>}
            </button>
            <div className="topbar-separator" />
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button className="profile-trigger">
                  <Avatar name={user.name} />
                  <div>
                    <strong>{user.name}</strong>
                    <span>{user.role}</span>
                  </div>
                  <ChevronDown size={12} />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="profile-menu">
                <DropdownMenuLabel>Demo role switcher</DropdownMenuLabel>
                {ROLES.map((role) => {
                  const identity = s.employees.find(
                    (u) => u.active && u.role === role,
                  );
                  return identity ? (
                    <DropdownMenuItem
                      key={role}
                      onClick={() => switchUser(identity.id)}
                    >
                      <Avatar name={identity.name} />
                      <span>
                        {role}
                        <small>{identity.name}</small>
                      </span>
                      {user.role === role && <Check size={14} />}
                    </DropdownMenuItem>
                  ) : null;
                })}
                <DropdownMenuSeparator />
                <DropdownMenuItem onClick={() => setProfile(true)}>
                  <UsersRound size={15} />
                  Your profile
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => setGuide(!guide)}>
                  <CircleHelp size={15} />
                  Guided demonstration
                </DropdownMenuItem>
                {user.role === "Administrator" && (
                  <DropdownMenuItem onClick={() => setResetting(true)}>
                    <Activity size={15} />
                    Reset demo data
                  </DropdownMenuItem>
                )}
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </header>
        {storageError && (
          <div className="storage-banner">
            {storageError}
            <Btn onClick={recover}>Download backup</Btn>
          </div>
        )}
        <main className="page-content" key={page} id="main-content">
          {nav ? (
            can(s, page) ? (
              views[page]
            ) : (
              <Empty
                title="This module is restricted for your demo role"
                text="Use the profile menu to explore an authorized role."
              />
            )
          ) : (
            <Empty
              title="Page not found"
              action={<Link href="/dashboard">Return to dashboard</Link>}
            />
          )}
          <footer className="app-footer">
            <span>CaseTrack · All records are fictional</span>
            <SavedMark />
            <span>Asia/Manila</span>
          </footer>
        </main>
      </div>
      <CaseDetails />
      {search && <SearchDialog onClose={() => setSearch(false)} />}
      {notice && <NotificationCenter onClose={() => setNotice(false)} />}
      {profile && (
        <Modal
          open
          onClose={() => setProfile(false)}
          title="Your demo profile"
          description="Use the role switcher to experience other employee perspectives."
        >
          <div className="row">
            <Avatar name={user.name} size="lg" />
            <div>
              <h2>{user.name}</h2>
              <p className="muted">{user.role}</p>
            </div>
          </div>
          <p>{user.email}</p>
          <p className="muted">{user.schedule} · Asia/Manila</p>
          <FieldIdentity
            onSwitch={(id) => {
              switchUser(id);
              setProfile(false);
            }}
          />
        </Modal>
      )}
      <Confirm
        open={resetting}
        onClose={() => setResetting(false)}
        title="Reset demo data?"
        text="This replaces all local records and edits with a fresh fictional dataset."
        danger
        onConfirm={reset}
      />
      {guide && <DemoGuide onClose={() => setGuide(false)} />}
    </div>
  );
}
function FieldIdentity({ onSwitch }: { onSwitch: (id: string) => void }) {
  const { state: s } = useData();
  return (
    <Select
      value={s.currentUserId}
      onChange={onSwitch}
      options={s.employees
        .filter((u) => u.active)
        .map((u) => ({ value: u.id, label: u.name + " · " + u.role }))}
      placeholder=""
      label="Switch demo employee"
    />
  );
}
function SearchDialog({ onClose }: { onClose: () => void }) {
  const { state: s, openCase } = useData();
  const router = useRouter();
  const [query, setQuery] = useState("");
  const q = query.toLowerCase().trim();
  const cases = can(s, "cases")
    ? visibleCases(s)
        .filter((c) =>
          [c.id, c.subject, c.firstName, c.lastName, c.email]
            .join(" ")
            .toLowerCase()
            .includes(q),
        )
        .slice(0, 8)
    : [];
  const employees = can(s, "team")
    ? s.employees
        .filter((u) => [u.name, u.email].join(" ").toLowerCase().includes(q))
        .slice(0, 4)
    : [];
  const pages = NAV.flatMap((g) => g.items).filter(
    (i) => can(s, i.id as Module) && i.name.toLowerCase().includes(q),
  );
  return (
    <Modal
      open
      onClose={onClose}
      title="Search your workspace"
      description="Find cases, employees, and modules."
      wide
    >
      <label className="search-field command-search">
        <Search size={19} />
        <input
          autoFocus
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Case ID, customer, subject, employee…"
          aria-label="Global search"
        />
      </label>
      <div className="search-results">
        {q && cases.length > 0 && (
          <>
            <h3>Cases</h3>
            {cases.map((c) => (
              <button
                key={c.id}
                onClick={() => {
                  onClose();
                  router.push("/cases");
                  openCase(c.id);
                }}
              >
                <FolderKanban size={16} />
                <span>
                  <strong>{c.subject}</strong>
                  <small>
                    {c.id} · {c.firstName} {c.lastName}
                  </small>
                </span>
                <Badge>{c.status}</Badge>
              </button>
            ))}
          </>
        )}
        {q && employees.length > 0 && (
          <>
            <h3>Employees</h3>
            {employees.map((u) => (
              <button
                key={u.id}
                onClick={() => {
                  onClose();
                  router.push("/team?employee=" + u.id);
                }}
              >
                <Avatar name={u.name} />
                <span>
                  <strong>{u.name}</strong>
                  <small>{u.role}</small>
                </span>
              </button>
            ))}
          </>
        )}
        {pages.length > 0 && (
          <>
            <h3>Modules</h3>
            {pages.map((i) => (
              <button
                key={i.id}
                onClick={() => {
                  onClose();
                  router.push("/" + i.id);
                }}
              >
                <i.icon size={16} />
                <strong>{i.name}</strong>
                <ArrowRight size={14} />
              </button>
            ))}
          </>
        )}
        {q && !cases.length && !employees.length && !pages.length && <Empty />}
      </div>
    </Modal>
  );
}
function NotificationCenter({ onClose }: { onClose: () => void }) {
  const { state: s, commit, openCase } = useData();
  const router = useRouter();
  const [tab, setTab] = useState("All");
  const [category, setCategory] = useState("");
  const notices = s.notices.filter(
    (n) =>
      n.userId === s.currentUserId &&
      (tab !== "Unread" || !n.read) &&
      (!category || n.category === category),
  );
  return (
    <Modal
      open
      onClose={onClose}
      title="Notifications"
      description="Simulated in-app updates from your shared case workspace."
      side
    >
      <div className="row spread">
        <Tabs items={["All", "Unread"]} value={tab} onChange={setTab} />
        <Btn variant="ghost" onClick={() => commit({ type: "notice.read" })}>
          Mark all read
        </Btn>
      </div>
      <Select
        value={category}
        onChange={setCategory}
        options={[
          "Assignments",
          "Deadlines",
          "Endorsements",
          "Workflows",
          "Reports",
        ]}
        placeholder="All notification types"
      />
      {!notices.length ? (
        <Empty
          title="You’re all caught up"
          text="New case events and workflow activity will appear here."
        />
      ) : (
        notices.map((n) => (
          <button
            className={"notification-card " + (!n.read ? "unread" : "")}
            key={n.id}
            onClick={() => {
              commit({ type: "notice.read", id: n.id });
              onClose();
              if (n.caseId) openCase(n.caseId);
              else if (n.module) router.push("/" + n.module);
            }}
          >
            <span className="notification-icon">
              <Bell size={16} />
            </span>
            <div>
              <strong>{n.title}</strong>
              <p>{n.text}</p>
              <small>{dateTime(n.at)}</small>
            </div>
            {!n.read && <i />}
          </button>
        ))
      )}
    </Modal>
  );
}
const DEMO_STEPS = [
  [
    "Receive a billing concern",
    "Create a fictional customer’s billing case. Active assignment rules choose an available employee.",
    "Create billing case",
  ],
  [
    "Review case ownership",
    "Confirm the department and workload-based assignment.",
    "Review assignment",
  ],
  [
    "Investigate the concern",
    "Move the case into investigation. The activity timeline records this step.",
    "Start investigation",
  ],
  [
    "Coordinate with Billing",
    "Create a linked endorsement to Billing Operations.",
    "Endorse to Billing",
  ],
  [
    "Schedule a follow-up",
    "Create a reminder that stays linked to this case.",
    "Create follow-up",
  ],
  [
    "Review the Action Center",
    "The follow-up now appears alongside the team’s pending actions.",
    "Open Action Center",
  ],
  [
    "Record the office response",
    "Billing Operations verifies the charge and approves the adjustment.",
    "Record Billing response",
  ],
  [
    "Document the resolution",
    "Record the root cause, resolution, and final action.",
    "Resolve the case",
  ],
  [
    "Close the case",
    "Confirm completion and finish the remaining follow-up.",
    "Close the case",
  ],
  [
    "Review updated metrics",
    "Resolution and employee productivity now include the completed case.",
    "Open dashboard",
  ],
  [
    "Generate the operational report",
    "Create a monthly report snapshot that includes the new case.",
    "Generate report",
  ],
  [
    "Connect volume to staffing",
    "The case contributes to historical volumes; forecasting can feed the staffing calculator.",
    "Open forecasting",
  ],
];
function DemoGuide({ onClose }: { onClose: () => void }) {
  const { state: s, commit, openCase } = useData();
  const router = useRouter();
  const [step, setStep] = useState(0);
  const [caseId, setCaseId] = useState("");
  const [expanded, setExpanded] = useState(true);
  const [error, setError] = useState("");
  const c = s.cases.find((c) => c.id === caseId);
  const run = () => {
    setError("");
    if (step === 0) {
      commit({ type: "user.switch", id: "u1" }, true);
      const result = commit({
        type: "case.create",
        input: {
          subject: "Demo: unexpected charge on monthly statement",
          description:
            "Mika Villanueva requests a review of an unexpected charge. Coordinate with Billing Operations, record the approved adjustment, and confirm the outcome.",
          firstName: "Mika",
          lastName: "Villanueva",
          email: "mika.demo@example.com",
          phone: "09170001234",
          category: "Billing Concern",
          source: "Email",
          priority: "Medium",
          agentId: "",
          departmentId: "d2",
          receivedAt: iso(),
          dueAt: "",
        },
      });
      if (!result.ok) return;
      setCaseId(result.id!);
      router.push("/cases");
      openCase(result.id!);
      setStep(1);
      return;
    }
    if (!c) {
      setError("The demo case is unavailable. Restart the walkthrough.");
      return;
    }
    let ok = true;
    if (step === 1) openCase(c.id);
    if (step === 2)
      ok = commit({
        type: "case.transition",
        id: c.id,
        status: "In Progress",
      }).ok;
    if (step === 3)
      ok = commit({
        type: "endorsement.save",
        record: {
          id: uid("END"),
          caseId: c.id,
          officeId: "o1",
          endorsedBy: s.currentUserId,
          reason:
            "Please verify the unexpected charge and approve the appropriate billing adjustment.",
          createdAt: iso(),
          dueAt: addDays(iso(), 3),
          status: "Pending",
          response: "",
        },
      }).ok;
    if (step === 4)
      ok = commit({
        type: "action.save",
        record: {
          id: uid("action"),
          caseId: c.id,
          title: "Follow up with Billing on the demo adjustment",
          type: "Follow-up",
          agentId: c.agentId,
          departmentId: c.departmentId,
          priority: "Medium",
          dueAt: addDays(iso(), 1),
          status: "Pending",
          notes: "Confirm the adjustment before updating the customer.",
        },
      }).ok;
    if (step === 5) {
      openCase(null);
      router.push("/actions?tab=Follow-ups");
    }
    if (step === 6) {
      const e = s.endorsements.find((e) => e.caseId === c.id);
      if (e)
        ok = commit({
          type: "endorsement.save",
          record: {
            ...e,
            status: "Responded",
            response:
              "The duplicate charge was verified. Adjustment approved and posted to the fictional account.",
          },
        }).ok;
    }
    if (step === 7) {
      ok = commit({
        type: "case.transition",
        id: c.id,
        status: "Resolved",
        resolution: {
          summary: "Duplicate charge reversed and customer informed.",
          rootCause:
            "Duplicate billing adjustment posted during account reconciliation.",
          finalAction:
            "Billing Operations reversed the duplicate charge and verified the balance.",
          closingNotes: "Customer accepted the correction.",
        },
      }).ok;
      openCase(c.id);
    }
    if (step === 8)
      ok = commit({ type: "case.transition", id: c.id, status: "Closed" }).ok;
    if (step === 9) {
      openCase(null);
      router.push("/dashboard");
    }
    if (step === 10) {
      openCase(null);
      ok = commit({
        type: "report.generate",
        format: "CSV",
        config: {
          name: "Guided demo · Monthly Operations",
          type: "Monthly Operations Report",
          ...periodRange("Monthly"),
          departmentId: "",
          agentId: "",
          category: "",
          status: "",
          priority: "",
          columns: ["Case ID", "Subject", "Status", "Assigned Agent"],
          charts: true,
        },
      }).ok;
      router.push("/reports");
    }
    if (step === 11) {
      openCase(null);
      router.push("/forecasting");
    }
    if (ok) setStep(step + 1);
  };
  return (
    <aside className="demo-guide" aria-label="Guided case demonstration">
      <div className="row spread">
        <button className="row" onClick={() => setExpanded(!expanded)}>
          <span className="guide-play">
            <Play size={13} />
          </span>
          <strong>Guided case journey</strong>
          <span>{Math.min(step + 1, 12)}/12</span>
        </button>
        <IconBtn label="Close guided demonstration" onClick={onClose}>
          <X size={15} />
        </IconBtn>
      </div>
      {expanded && (
        <div className="guide-body">
          <div className="guide-progress">
            <span style={{ width: (step / 12) * 100 + "%" }} />
          </div>
          {step < 12 ? (
            <>
              <h3>{DEMO_STEPS[step][0]}</h3>
              <p>{DEMO_STEPS[step][1]}</p>
              {caseId && (
                <button className="case-id" onClick={() => openCase(caseId)}>
                  {caseId}
                </button>
              )}
              {error && <p className="text-red">{error}</p>}
              <Btn variant="primary" onClick={run}>
                {DEMO_STEPS[step][2]}
                <ArrowRight size={14} />
              </Btn>
            </>
          ) : (
            <>
              <h3>The full case journey is complete</h3>
              <p>
                Your case, activity, endorsement, follow-up, productivity, and
                report all share one connected history.
              </p>
              <Btn
                onClick={() => {
                  setStep(0);
                  setCaseId("");
                }}
              >
                Start another demonstration
              </Btn>
            </>
          )}
        </div>
      )}
    </aside>
  );
}

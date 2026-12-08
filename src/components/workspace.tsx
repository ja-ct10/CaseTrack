"use client";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import {
  ArrowRight,
  Bell,
  BriefcaseBusiness,
  CalendarClock,
  ChartNoAxesCombined,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  FileBarChart,
  FolderKanban,
  GitBranch,
  LayoutDashboard,
  Menu,
  Moon,
  Search,
  Send,
  Settings2,
  ShieldCheck,
  Sun,
  UsersRound,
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
import {
  can,
  currentUser,
  visibleCases,
  actionQueue,
  queueMatches,
} from "@/lib/selectors";
import { dateTime } from "@/lib/dates";
import { ROLES, type Module } from "@/lib/types";
import {
  Avatar,
  Badge,
  Btn,
  ConfirmationProvider,
  demoResetConfirmation,
  Empty,
  IconBtn,
  Modal,
  SavedMark,
  Select,
  Tabs,
  useConfirmation,
} from "./shared";
import { CaseDetails } from "./case-tools";
import { Profile } from "./profile";
import { moduleLink } from "@/lib/navigation";
import { Dashboard } from "./dashboard";
import { CasesPage } from "./cases-page";
import { ActionsPage, EndorsementsPage } from "./operations";
import { ForecastPage, TeamPage } from "./planning-pages";
import { WorkflowsPage } from "./workflows-page";
import {
  DraftNavigationProvider,
  useDraftNavigation,
} from "./workflow-builder/workflow-navigation";
import { ReportsPage } from "./reports-page";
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
const navHref = (id: string) =>
  id === "actions"
    ? moduleLink("actions", {}, { tab: "Overdue Cases" })
    : "/" + id;
const subscribeHydration = () => () => {};
export function Workspace({ children }: { children: React.ReactNode }) {
  return (
    <ConfirmationProvider>
      <DraftNavigationProvider>
        <WorkspaceContent>{children}</WorkspaceContent>
      </DraftNavigationProvider>
    </ConfirmationProvider>
  );
}
function WorkspaceContent({ children }: { children: React.ReactNode }) {
  const app = useApp();
  const { requestConfirmation } = useConfirmation();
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
            <Btn
              variant="primary"
              onClick={() =>
                requestConfirmation(demoResetConfirmation(app.reset, true))
              }
            >
              Reset demo data
            </Btn>
          </div>
        )}
      </div>
    );
  return <ReadyWorkspace>{children}</ReadyWorkspace>;
}
function ReadyWorkspace({ children }: { children: React.ReactNode }) {
  const { state: s, now, commit, openCase, storageError, recover } = useData();
  const pathname = usePathname();
  const params = useSearchParams();
  const router = useRouter();
  const page = (pathname.split("/")[1] || "dashboard") as Module;
  const retiredRoute = /^\/processes\/?$/.test(pathname);
  const workflowRoute =
    page === "workflows" && pathname.split("/").filter(Boolean).length > 1;
  const builderRoute = /^\/workflows\/(?:new|[^/]+\/edit)\/?$/.test(pathname);
  const { leave, followLink } = useDraftNavigation();
  const { isConfirming } = useConfirmation();
  const nav = NAV.flatMap((g) => g.items).find((i) => i.id === page);
  const group = NAV.find((g) => g.items.some((i) => i.id === page));
  const visibleGroups = NAV.map((g) => ({
    ...g,
    items: g.items.filter((item) => can(s, item.id as Module)),
  })).filter((g) => g.items.length > 0);
  const firstItem = visibleGroups[0]?.items[0];
  const fallbackHref = firstItem ? navHref(firstItem.id) : null;
  const allowed = !!nav && can(s, page);
  const [collapsed, setCollapsed] = useState(false);
  const [mobile, setMobile] = useState(false);
  const [search, setSearch] = useState(false);
  const [notice, setNotice] = useState(false);
  const [profile, setProfile] = useState(false);
  const profileTrigger = useRef<HTMLButtonElement>(null);
  const user = currentUser(s);
  const unread = s.notices.filter(
    (n) => n.userId === user.id && !n.read,
  ).length;
  useEffect(() => {
    if (fallbackHref && (retiredRoute || (nav && !allowed)))
      router.replace(fallbackHref);
  }, [nav, allowed, fallbackHref, retiredRoute, router]);
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.defaultPrevented || isConfirming()) return;
      if ((e.ctrlKey || e.metaKey) && e.key === "k") {
        e.preventDefault();
        setSearch(true);
      }
      if (e.key === "Escape") setMobile(false);
    };
    document.addEventListener("keydown", handler);
    return () => document.removeEventListener("keydown", handler);
  }, [isConfirming]);
  const switchUser = (id: string, fromProfile = false) => {
    if (id === s.currentUserId) return;
    leave(
      () => {
        const result = commit(
          { type: "user.switch", id },
          { requirePersistence: true },
        );
        if (result.ok) {
          openCase(null);
          setProfile(false);
        }
        return result;
      },
      undefined,
      fromProfile ? undefined : profileTrigger.current,
    );
  };
  const followSidebar = (
    event: { preventDefault: () => void },
    href: string,
  ) => {
    if (href === window.location.pathname + window.location.search) {
      setMobile(false);
      return;
    }
    const deferred = followLink(event, () => {
      setMobile(false);
      router.push(href);
    });
    if (!deferred) setMobile(false);
  };
  const brand = (
    <>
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
    </>
  );
  const views: Record<Module, React.ReactNode> = {
    dashboard: <Dashboard />,
    cases: <CasesPage />,
    actions: <ActionsPage />,
    endorsements: <EndorsementsPage />,
    team: <TeamPage />,
    forecasting: <ForecastPage />,
    workflows: <WorkflowsPage />,
    reports: <ReportsPage />,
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
        {fallbackHref ? (
          <Link
            href={fallbackHref}
            className="brand"
            onNavigate={(event) => followSidebar(event, fallbackHref)}
          >
            {brand}
          </Link>
        ) : (
          <div className="brand">{brand}</div>
        )}
        <nav className="primary-nav" aria-label="Main navigation">
          {visibleGroups.map((g) => (
            <div className="nav-group" key={g.label}>
              <div className="nav-group-label">{g.label}</div>
              {g.items.map((item) => (
                <Link
                  key={item.id}
                  href={navHref(item.id)}
                  className={"nav-item " + (page === item.id ? "active" : "")}
                  aria-current={page === item.id ? "page" : undefined}
                  title={item.name}
                  onNavigate={(event) => followSidebar(event, navHref(item.id))}
                >
                  <item.icon size={17} />
                  <span>{item.name}</span>
                  {item.id === "actions" && (
                    <b title="Current overdue cases">
                      {
                        actionQueue(s, {}, now).filter((row) =>
                          queueMatches(
                            row,
                            "Overdue Cases",
                            now,
                            s.settings.approachingHours,
                          ),
                        ).length
                      }
                    </b>
                  )}
                </Link>
              ))}
            </div>
          ))}
        </nav>
        <div className="sidebar-bottom">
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
      <div
        className={
          builderRoute && allowed
            ? "main-shell workflow-builder-shell"
            : "main-shell"
        }
      >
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
            <button
              className="global-search"
              aria-label="Search anything…"
              onClick={() => setSearch(true)}
            >
              <Search size={16} />
              <span>Search anything…</span>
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
                <button className="profile-trigger" ref={profileTrigger}>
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
        <main
          className={
            builderRoute && allowed
              ? "page-content workflow-builder-content"
              : "page-content"
          }
          key={
            pathname +
            "?" +
            params.toString() +
            ":" +
            s.currentUserId +
            ":" +
            s.seededAt
          }
          id="main-content"
          tabIndex={-1}
        >
          {!firstItem ? (
            <Empty
              title="No modules available"
              text="Your current role has no module View permissions. Contact an administrator or use the profile menu to switch demo roles."
            />
          ) : retiredRoute ? (
            <Empty title="Opening your first available module" />
          ) : nav ? (
            allowed ? (
              workflowRoute ? (
                children
              ) : (
                views[page]
              )
            ) : (
              <Empty
                title="This module is restricted for your demo role"
                text="Opening your first available module."
              />
            )
          ) : (
            <Empty
              title="Page not found"
              action={
                fallbackHref && (
                  <Link href={fallbackHref}>Return to {firstItem.name}</Link>
                )
              }
            />
          )}
          {!(builderRoute && allowed) && (
            <footer className="app-footer">
              <span>CaseTrack · All records are fictional</span>
              <SavedMark />
              <span>Asia/Manila</span>
            </footer>
          )}
        </main>
      </div>
      <CaseDetails />
      {search && <SearchDialog onClose={() => setSearch(false)} />}
      {notice && <NotificationCenter onClose={() => setNotice(false)} />}
      {profile && (
        <Profile key={user.id} onClose={() => setProfile(false)}>
          <FieldIdentity onSwitch={(id) => switchUser(id, true)} />
        </Profile>
      )}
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
  const { state: s, openCase, selectedCase } = useData();
  const router = useRouter();
  const { leave } = useDraftNavigation();
  const goTo = (href: string, caseId?: string) => {
    const sameRoute =
      href === window.location.pathname + window.location.search;
    const navigate = () => {
      onClose();
      if (!sameRoute) router.push(href);
      if (caseId) openCase(caseId);
    };
    if (!sameRoute) leave(navigate);
    else if (caseId && selectedCase && caseId !== selectedCase)
      leave(navigate, "case");
    else navigate();
  };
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
          placeholder="Search cases, customers, employees, or modules…"
          aria-label="Global search"
        />
      </label>
      <div className="search-results">
        {q && cases.length > 0 && (
          <>
            <h3>Cases</h3>
            {cases.map((c) => (
              <button key={c.id} onClick={() => goTo("/cases", c.id)}>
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
              <button key={u.id} onClick={() => goTo("/team?employee=" + u.id)}>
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
              <button key={i.id} onClick={() => goTo(navHref(i.id))}>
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
  const { state: s, commit, openCase, selectedCase } = useData();
  const router = useRouter();
  const { leave } = useDraftNavigation();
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
              const caseId =
                n.caseId &&
                can(s, "cases") &&
                visibleCases(s).some((c) => c.id === n.caseId)
                  ? n.caseId
                  : undefined;
              const href =
                !n.caseId && n.module && can(s, n.module)
                  ? navHref(n.module)
                  : undefined;
              const changesRoute =
                href &&
                href !== window.location.pathname + window.location.search;
              const activate = () => {
                const result = commit(
                  { type: "notice.read", id: n.id },
                  { requirePersistence: Boolean(changesRoute) },
                );
                if (!result.ok) return result;
                onClose();
                if (caseId) openCase(caseId);
                if (changesRoute) router.push(href);
                return result;
              };
              if (changesRoute) leave(activate);
              else if (caseId && selectedCase && caseId !== selectedCase)
                leave(activate, "case");
              else activate();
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

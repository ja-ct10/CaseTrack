"use client";
import { useState } from "react";
import { useSearchParams } from "next/navigation";
import {
  AlarmClock,
  ArrowRight,
  BellRing,
  Building2,
  CalendarClock,
  CheckCircle2,
  Download,
  Mail,
  Plus,
  Send,
  TriangleAlert,
  UsersRound,
} from "lucide-react";
import { useData } from "@/lib/store";
import { uid } from "@/lib/engine";
import {
  can,
  currentUser,
  departmentName,
  employeeName,
  isActive,
  visibleCases,
} from "@/lib/selectors";
import {
  DAY,
  addDays,
  dateLabel,
  dateTime,
  iso,
  localDay,
  timeLeft,
} from "@/lib/dates";
import { exportCSV } from "@/lib/export";
import type { ActionItem, Endorsement } from "@/lib/types";
import { ActionForm, EndorsementForm } from "./case-tools";
import {
  Avatar,
  Badge,
  Btn,
  DataTable,
  Header,
  Metric,
  Panel,
  Select,
  Tabs,
  type Col,
} from "./shared";
interface ActionRow {
  id: string;
  caseId: string;
  title: string;
  agentId: string;
  departmentId: string;
  priority: string;
  dueAt: string;
  status: string;
  type: string;
  record?: ActionItem;
}
export function ActionsPage() {
  const { state: s, now, commit, openCase } = useData();
  const params = useSearchParams();
  const [tab, setTab] = useState(params.get("tab") || "All Actions");
  const [editing, setEditing] = useState<ActionItem | boolean>(false);
  const [dept, setDept] = useState("");
  const user = currentUser(s);
  const cases = visibleCases(s).filter((c) => !dept || c.departmentId === dept);
  const ids = new Set(cases.map((c) => c.id));
  const active = cases.filter((c) => isActive(c.status));
  const actions = s.actions.filter((a) => ids.has(a.caseId));
  const pending = actions.filter((a) => a.status === "Pending");
  const endorsements = s.endorsements.filter(
    (e) => ids.has(e.caseId) && !["Responded", "Completed"].includes(e.status),
  );
  const virtual: ActionRow[] = active
    .filter((c) => !c.agentId || new Date(c.dueAt).getTime() < now + 3 * DAY)
    .map((c) => ({
      id: "case-" + c.id,
      caseId: c.id,
      title: !c.agentId
        ? "Assign an owner to this case"
        : c.dueAt < iso(now)
          ? "Resolve or escalate overdue case"
          : "Review case before resolution deadline",
      agentId: c.agentId,
      departmentId: c.departmentId,
      priority: c.priority,
      dueAt: c.dueAt,
      status: "Pending",
      type: !c.agentId ? "Unassigned" : "Case deadline",
    }));
  const rows: ActionRow[] = [
    ...actions.map((a) => ({ ...a, record: a })),
    ...virtual,
    ...endorsements.map((e) => {
      const c = cases.find((c) => c.id === e.caseId)!;
      return {
        id: e.id,
        caseId: e.caseId,
        title:
          "Await response: " + s.offices.find((o) => o.id === e.officeId)?.name,
        agentId: c.agentId,
        departmentId: c.departmentId,
        priority: c.priority,
        dueAt: e.dueAt,
        status: "Pending",
        type: "Endorsement",
      };
    }),
  ]
    .filter((a) =>
      tab === "Completed" ? a.status === "Completed" : a.status !== "Completed",
    )
    .filter((a) =>
      tab === "My Actions"
        ? a.agentId === user.id
        : tab === "Overdue"
          ? a.dueAt < iso(now)
          : tab === "Due Today"
            ? localDay(a.dueAt) === localDay(now)
            : tab === "Upcoming"
              ? a.dueAt > iso(now) &&
                new Date(a.dueAt).getTime() < now + 7 * DAY
              : tab === "Follow-ups"
                ? a.type === "Follow-up"
                : tab === "Escalations"
                  ? a.type === "Escalation"
                  : true,
    )
    .sort((a, b) => a.dueAt.localeCompare(b.dueAt));
  const summaries = [
    {
      label: "Overdue Cases",
      value: active.filter((c) => c.dueAt < iso(now)).length,
      icon: TriangleAlert,
      tone: "red",
      tab: "Overdue",
    },
    {
      label: "Due Today",
      value: active.filter((c) => localDay(c.dueAt) === localDay(now)).length,
      icon: CalendarClock,
      tone: "amber",
      tab: "Due Today",
    },
    {
      label: "Upcoming Deadlines",
      value: active.filter(
        (c) =>
          c.dueAt > iso(now) && new Date(c.dueAt).getTime() < now + 7 * DAY,
      ).length,
      icon: AlarmClock,
      tone: "blue",
      tab: "Upcoming",
    },
    {
      label: "Pending Follow-ups",
      value: pending.filter((a) => a.type === "Follow-up").length,
      icon: BellRing,
      tone: "purple",
      tab: "Follow-ups",
    },
    {
      label: "Pending Endorsements",
      value: endorsements.length,
      icon: Send,
      tone: "blue",
      tab: "All Actions",
    },
    {
      label: "Unassigned Cases",
      value: active.filter((c) => !c.agentId).length,
      icon: UsersRound,
      tone: "gray",
      tab: "All Actions",
    },
  ];
  const columns: Col<ActionRow>[] = [
    {
      key: "caseId",
      label: "Case",
      render: (a) => (
        <button className="case-id" onClick={() => openCase(a.caseId)}>
          {a.caseId}
        </button>
      ),
    },
    {
      key: "title",
      label: "Action",
      render: (a) => (
        <div className="subject-cell">
          <strong>{a.title}</strong>
          <span>{a.type}</span>
        </div>
      ),
    },
    {
      key: "agent",
      label: "Employee",
      value: (a) => employeeName(s, a.agentId),
      render: (a) => (
        <span className="row no-wrap">
          {a.agentId && <Avatar name={employeeName(s, a.agentId)} />}
          {employeeName(s, a.agentId)}
        </span>
      ),
    },
    {
      key: "department",
      label: "Department",
      value: (a) => departmentName(s, a.departmentId),
      hidden: true,
    },
    {
      key: "priority",
      label: "Priority",
      render: (a) => <Badge>{a.priority}</Badge>,
    },
    {
      key: "dueAt",
      label: "Due date",
      render: (a) => (
        <div className="subject-cell">
          <strong>{dateTime(a.dueAt)}</strong>
          <span
            className={
              a.dueAt < iso(now) && a.status !== "Completed" ? "text-red" : ""
            }
          >
            {a.status === "Completed" ? "Completed" : timeLeft(a.dueAt, now)}
          </span>
        </div>
      ),
    },
    {
      key: "status",
      label: "Status",
      render: (a) => (
        <Badge>
          {a.status === "Completed"
            ? "Completed"
            : a.dueAt < iso(now)
              ? "Overdue"
              : "Pending"}
        </Badge>
      ),
    },
    {
      key: "actions",
      label: "Actions",
      render: (a) => (
        <div className="row">
          {a.record &&
            can(s, "actions", "Edit") &&
            a.status !== "Completed" && (
              <>
                <Btn
                  variant="ghost"
                  onClick={() => commit({ type: "action.complete", id: a.id })}
                  aria-label={"Complete " + a.title}
                >
                  <CheckCircle2 size={16} />
                </Btn>
                <Btn variant="ghost" onClick={() => setEditing(a.record!)}>
                  Edit
                </Btn>
              </>
            )}
          {!a.record && can(s, "actions", "Create") && a.dueAt < iso(now) && (
            <Btn
              variant="ghost"
              onClick={() =>
                commit({
                  type: "action.save",
                  record: {
                    id: uid("action"),
                    caseId: a.caseId,
                    title: "Escalation: " + a.title,
                    type: "Escalation",
                    agentId: a.agentId || user.id,
                    departmentId: a.departmentId,
                    priority: "High",
                    dueAt: addDays(iso(), 1),
                    status: "Pending",
                    notes: "Escalated from the Action Center",
                  },
                })
              }
            >
              Escalate
            </Btn>
          )}
          <Btn
            variant="ghost"
            onClick={() => openCase(a.caseId)}
            aria-label={"Open case " + a.caseId}
          >
            <ArrowRight size={15} />
          </Btn>
        </div>
      ),
    },
  ];
  return (
    <>
      <Header
        eyebrow="Workspace / Action Center"
        title="Keep every next step in view"
        description="Prioritize deadlines, follow-ups, and the cases that need your attention."
        actions={
          can(s, "actions", "Create") && (
            <Btn variant="primary" onClick={() => setEditing(true)}>
              <Plus size={15} />
              Create action
            </Btn>
          )
        }
      />
      <div className="metric-grid six">
        {summaries.map((v) => (
          <Metric
            key={v.label}
            {...v}
            detail="View related actions"
            onClick={() => setTab(v.tab)}
          />
        ))}
      </div>
      <Panel className="table-panel">
        <div className="section-tabs">
          <Tabs
            items={[
              "All Actions",
              "My Actions",
              "Overdue",
              "Due Today",
              "Upcoming",
              "Follow-ups",
              "Escalations",
              "Completed",
            ]}
            value={tab}
            onChange={setTab}
          />
        </div>
        <DataTable
          data={rows}
          columns={columns}
          onRow={(a) => openCase(a.caseId)}
          searchPlaceholder="Search actions and cases…"
          toolbar={
            <Select
              label="Action department"
              value={dept}
              onChange={setDept}
              options={s.departments.map((d) => ({
                value: d.id,
                label: d.name,
              }))}
              placeholder="All departments"
            />
          }
        />
      </Panel>
      {editing && (
        <ActionForm
          record={typeof editing === "object" ? editing : undefined}
          onClose={() => setEditing(false)}
        />
      )}
    </>
  );
}
export function EndorsementsPage() {
  const { state: s, now, openCase } = useData();
  const user = currentUser(s);
  const [tab, setTab] = useState("Endorsements");
  const [editing, setEditing] = useState<Endorsement | boolean>(false);
  const [status, setStatus] = useState("");
  const [office, setOffice] = useState("");
  const ids = new Set(visibleCases(s).map((c) => c.id));
  const all = s.endorsements.filter(
    (e) =>
      ids.has(e.caseId) &&
      (user.role !== "Partner Office Staff" || e.officeId === user.officeId),
  );
  const rows = all.filter(
    (e) =>
      (!status || e.status === status) && (!office || e.officeId === office),
  );
  const summaries = [
    { label: "Total Endorsements", value: all.length, tone: "blue" },
    {
      label: "Awaiting Response",
      value: all.filter((e) => !["Responded", "Completed"].includes(e.status))
        .length,
      tone: "amber",
    },
    {
      label: "Responded",
      value: all.filter((e) => e.status === "Responded").length,
      tone: "green",
    },
    {
      label: "Overdue Endorsements",
      value: all.filter(
        (e) =>
          !["Responded", "Completed"].includes(e.status) && e.dueAt < iso(now),
      ).length,
      tone: "red",
    },
    {
      label: "Completed Endorsements",
      value: all.filter((e) => e.status === "Completed").length,
      tone: "green",
    },
  ];
  const columns: Col<Endorsement>[] = [
    {
      key: "id",
      label: "Endorsement",
      render: (e) => (
        <div className="subject-cell">
          <strong>
            {e.id.startsWith("END-") && e.id.length > 15
              ? "END-" + e.id.slice(-6).toUpperCase()
              : e.id}
          </strong>
          <button className="case-id" onClick={() => openCase(e.caseId)}>
            {e.caseId}
          </button>
        </div>
      ),
    },
    {
      key: "subject",
      label: "Case subject",
      value: (e) => s.cases.find((c) => c.id === e.caseId)?.subject || "",
      render: (e) => (
        <span className="truncate-cell">
          {s.cases.find((c) => c.id === e.caseId)?.subject}
        </span>
      ),
    },
    {
      key: "officeId",
      label: "Partner office",
      value: (e) => s.offices.find((o) => o.id === e.officeId)?.name || "",
    },
    { key: "reason", label: "Reason", hidden: true },
    {
      key: "endorsedBy",
      label: "Endorsed by",
      value: (e) => employeeName(s, e.endorsedBy),
      hidden: true,
    },
    {
      key: "createdAt",
      label: "Endorsed",
      render: (e) => dateLabel(e.createdAt),
    },
    {
      key: "dueAt",
      label: "Response due",
      render: (e) => (
        <div className="subject-cell">
          <strong>{dateLabel(e.dueAt)}</strong>
          {e.dueAt < iso(now) &&
            !["Responded", "Completed"].includes(e.status) && (
              <span className="text-red">{timeLeft(e.dueAt, now)}</span>
            )}
        </div>
      ),
    },
    {
      key: "lastFollowUp",
      label: "Last follow-up",
      render: (e) => dateLabel(e.lastFollowUp),
      hidden: true,
    },
    {
      key: "status",
      label: "Status",
      render: (e) => <Badge>{e.status}</Badge>,
    },
    {
      key: "actions",
      label: "",
      render: (e) =>
        can(s, "endorsements", "Edit") ? (
          <Btn onClick={() => setEditing(e)}>Update</Btn>
        ) : (
          <Btn variant="ghost" onClick={() => openCase(e.caseId)}>
            View
          </Btn>
        ),
    },
  ];
  return (
    <>
      <Header
        eyebrow="Operations / Endorsements"
        title="Connected partner coordination"
        description="Monitor every referral, response, and outstanding commitment."
        actions={
          <>
            {can(s, "endorsements", "Export") && (
              <Btn
                onClick={() =>
                  exportCSV(
                    "casetrack-endorsements",
                    rows.map((e) => ({
                      "Endorsement ID": e.id,
                      "Case ID": e.caseId,
                      Office: s.offices.find((o) => o.id === e.officeId)!.name,
                      Status: e.status,
                      Reason: e.reason,
                      Response: e.response,
                      "Expected response": e.dueAt,
                    })),
                  )
                }
              >
                <Download size={14} />
                Export
              </Btn>
            )}
            {can(s, "endorsements", "Create") && (
              <Btn variant="primary" onClick={() => setEditing(true)}>
                <Plus size={15} />
                Create endorsement
              </Btn>
            )}
          </>
        }
      />
      <div className="metric-grid five">
        {summaries.map((v) => (
          <Metric key={v.label} {...v} icon={Send} />
        ))}
      </div>
      <Tabs
        items={["Endorsements", "Partner Office Directory"]}
        value={tab}
        onChange={setTab}
      />
      {tab === "Endorsements" ? (
        <Panel className="table-panel">
          <div className="case-filter-bar">
            <Select
              label="Endorsement status"
              value={status}
              onChange={setStatus}
              options={[
                "Pending",
                "Acknowledged",
                "In Progress",
                "Responded",
                "Completed",
              ]}
              placeholder="All statuses"
            />
            <Select
              label="Partner office filter"
              value={office}
              onChange={setOffice}
              options={s.offices
                .filter(
                  (o) =>
                    user.role !== "Partner Office Staff" ||
                    o.id === user.officeId,
                )
                .map((o) => ({ value: o.id, label: o.name }))}
              placeholder="All partner offices"
            />
          </div>
          <DataTable
            data={rows}
            columns={columns}
            onRow={(e) => openCase(e.caseId)}
            searchPlaceholder="Search endorsements, offices, cases…"
          />
        </Panel>
      ) : (
        <div className="directory-grid">
          {s.offices
            .filter(
              (o) =>
                user.role !== "Partner Office Staff" || o.id === user.officeId,
            )
            .map((o) => {
              const records = all.filter((e) => e.officeId === o.id);
              const responded = records.filter((e) => e.respondedAt);
              const avg = responded.length
                ? responded.reduce(
                    (a, e) =>
                      a +
                      (new Date(e.respondedAt!).getTime() -
                        new Date(e.createdAt).getTime()) /
                        DAY,
                    0,
                  ) / responded.length
                : null;
              return (
                <Panel key={o.id}>
                  <div className="office-icon">
                    <Building2 size={22} />
                  </div>
                  <h2>{o.name}</h2>
                  <p className="muted">{o.contact}</p>
                  <a className="contact-line" href={"mailto:" + o.email}>
                    <Mail size={13} />
                    {o.email}
                  </a>
                  <p className="muted text-xs">{o.phone}</p>
                  <div className="directory-stats">
                    <div>
                      <strong>
                        {records.filter((e) => e.status !== "Completed").length}
                      </strong>
                      <span>Active</span>
                    </div>
                    <div>
                      <strong>
                        {
                          records.filter(
                            (e) =>
                              !["Responded", "Completed"].includes(e.status),
                          ).length
                        }
                      </strong>
                      <span>Pending</span>
                    </div>
                    <div>
                      <strong>
                        {avg === null ? "N/A" : avg.toFixed(1) + "d"}
                      </strong>
                      <span>Avg. response</span>
                    </div>
                  </div>
                  <Btn
                    onClick={() => {
                      setOffice(o.id);
                      setTab("Endorsements");
                    }}
                  >
                    View endorsements
                    <ArrowRight size={14} />
                  </Btn>
                </Panel>
              );
            })}
        </div>
      )}
      {editing && (
        <EndorsementForm
          record={typeof editing === "object" ? editing : undefined}
          onClose={() => setEditing(false)}
        />
      )}
    </>
  );
}

"use client";
import { useState, useRef } from "react";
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
import {
  can,
  currentUser,
  departmentName,
  employeeName,
  visibleCases,
  visibleEndorsements,
  actionQueue,
  queueMatches,
  type ActionQueueRow,
} from "@/lib/selectors";
import { DAY, dateLabel, dateTime, iso, timeLeft } from "@/lib/dates";
import { exportCSV } from "@/lib/export";
import type { ActionItem, Endorsement } from "@/lib/types";
import { readFilters } from "@/lib/navigation";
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
  useConfirmation,
  type Col,
} from "./shared";
type ActionRow = ActionQueueRow;
export function ActionsPage() {
  const { state: s, now, commit, openCase } = useData();
  const { requestConfirmation } = useConfirmation();
  const params = useSearchParams();
  const [tab, setTab] = useState(params.get("tab") || "All Actions");
  const [editing, setEditing] = useState<ActionItem | boolean>(false);
  const [dept, setDept] = useState(params.get("department") || "");
  const [agent, setAgent] = useState(params.get("agent") || "");
  const user = currentUser(s);
  const queue = actionQueue(s, { departmentId: dept, agentId: agent }, now);
  const matches = (row: ActionRow, bucket: string) =>
    queueMatches(row, bucket, now, s.settings.approachingHours);
  const rows = queue.filter(
    (row) =>
      matches(row, tab) && (tab !== "My Actions" || row.agentId === user.id),
  );
  const summaries = [
    {
      label: "Overdue Cases",
      tab: "Overdue Cases",
      icon: TriangleAlert,
      tone: "red",
    },
    {
      label: "Cases Due Today",
      tab: "Cases Due Today",
      icon: CalendarClock,
      tone: "amber",
    },
    {
      label: "Upcoming Case Deadlines",
      tab: "Upcoming Case Deadlines",
      icon: AlarmClock,
      tone: "blue",
    },
    {
      label: "Pending Follow-ups",
      tab: "Follow-ups",
      icon: BellRing,
      tone: "purple",
    },
    {
      label: "Pending Endorsements",
      tab: "Endorsements",
      icon: Send,
      tone: "blue",
    },
    {
      label: "Unassigned Cases",
      tab: "Unassigned",
      icon: UsersRound,
      tone: "gray",
    },
  ].map((item) => ({
    ...item,
    value: queue.filter((row) => matches(row, item.tab)).length,
  }));
  const columns: Col<ActionRow>[] = [
    {
      key: "caseId",
      label: "Case",
      render: (a) => (
        <button
          className="case-id"
          disabled={!can(s, "cases")}
          onClick={() => openCase(a.caseId)}
        >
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
                  onClick={() =>
                    commit({ type: "action.complete", id: a.sourceId })
                  }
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
              onClick={() => {
                const source =
                  a.source === "endorsement" ? "endorsement" : "case";
                requestConfirmation({
                  title:
                    source === "endorsement"
                      ? "Escalate endorsement?"
                      : "Escalate case?",
                  description: `This creates a high-priority escalation action for ${source} ${a.sourceId} and records it on case ${a.caseId}.`,
                  confirmLabel:
                    source === "endorsement"
                      ? "Escalate endorsement"
                      : "Escalate case",
                  variant: "warning",
                  onConfirm: () =>
                    commit(
                      {
                        type: "action.escalate",
                        source,
                        sourceId: a.sourceId,
                      },
                      { requirePersistence: true },
                    ),
                });
              }}
              disabled={s.actions.some(
                (item) =>
                  item.sourceKey === a.sourceKey &&
                  item.type === "Escalation" &&
                  item.status === "Pending",
              )}
            >
              Escalate
            </Btn>
          )}
          <Btn
            variant="ghost"
            onClick={() => openCase(a.caseId)}
            disabled={!can(s, "cases")}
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
        title="Action Center"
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
            detail={
              v.tab === "Upcoming Case Deadlines"
                ? "Next 7 days"
                : "View matching records"
            }
            onClick={() => setTab(v.tab)}
          />
        ))}
      </div>
      <div className="notice-strip blue">
        Current operational queue · Approaching: within{" "}
        {s.settings.approachingHours} hours · Upcoming: next 7 days. Case and
        endorsement reminders reference existing records; scheduled actions are
        stored tasks.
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
              "Approaching",
              "Endorsements",
              "Unassigned",
              "Follow-ups",
              "Escalations",
              "Completed",
            ]}
            value={tab}
            onChange={setTab}
          />
        </div>
        {[
          "Overdue Cases",
          "Cases Due Today",
          "Upcoming Case Deadlines",
        ].includes(tab) && (
          <div className="notice-strip blue">
            Viewing {tab.toLowerCase()} · {rows.length} matching records
          </div>
        )}
        <DataTable
          key={tab + dept + agent}
          data={rows}
          columns={columns}
          onRow={can(s, "cases") ? (a) => openCase(a.caseId) : undefined}
          searchPlaceholder="Search actions and cases…"
          toolbar={
            <>
              <Select
                label="Action department"
                value={dept}
                onChange={(value) => {
                  setDept(value);
                  setAgent("");
                }}
                options={s.departments.map((d) => ({
                  value: d.id,
                  label: d.name,
                }))}
                placeholder="All departments"
              />
              <Select
                label="Action employee"
                value={agent}
                onChange={setAgent}
                placeholder="All employees"
                options={s.employees
                  .filter(
                    (u) =>
                      u.role === "CCR Agent" &&
                      (!dept || u.departmentId === dept),
                  )
                  .map((u) => ({ value: u.id, label: u.name }))}
              />
            </>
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
  const params = useSearchParams();
  const scope = readFilters(params);
  const [bucket, setBucket] = useState(params.get("bucket") || "");
  const exportRowsRef = useRef<(() => Endorsement[]) | null>(null);
  const [tab, setTab] = useState("Endorsements");
  const [editing, setEditing] = useState<Endorsement | boolean>(false);
  const [status, setStatus] = useState("");
  const [office, setOffice] = useState("");
  const ids = new Set(
    visibleCases(s)
      .filter(
        (c) =>
          (!scope.departmentId || c.departmentId === scope.departmentId) &&
          (!scope.agentId || c.agentId === scope.agentId),
      )
      .map((c) => c.id),
  );
  const all = visibleEndorsements(s).filter(
    (e) => ids.has(e.caseId) && (!office || e.officeId === office),
  );
  const rows = all.filter(
    (e) =>
      (!status || e.status === status) &&
      (bucket === "pending"
        ? !["Responded", "Completed"].includes(e.status)
        : bucket === "overdue"
          ? !["Responded", "Completed"].includes(e.status) && e.dueAt < iso(now)
          : true),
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
          <button
            className="case-id"
            disabled={!can(s, "cases")}
            onClick={() => openCase(e.caseId)}
          >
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
          <Btn
            variant="ghost"
            disabled={!can(s, "cases")}
            onClick={() => openCase(e.caseId)}
          >
            View
          </Btn>
        ),
    },
  ];
  return (
    <>
      <Header
        title="Endorsements"
        description="Monitor every referral, response, and outstanding commitment."
        actions={
          <>
            {can(s, "endorsements", "Export") && (
              <Btn
                onClick={() =>
                  exportCSV(
                    "casetrack-endorsements",
                    (exportRowsRef.current?.() || rows).map((e) => ({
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
          <Metric
            key={v.label}
            {...v}
            icon={Send}
            detail="View matching endorsements"
            onClick={() => {
              setStatus(
                v.label === "Responded"
                  ? "Responded"
                  : v.label === "Completed Endorsements"
                    ? "Completed"
                    : "",
              );
              setBucket(
                v.label === "Awaiting Response"
                  ? "pending"
                  : v.label === "Overdue Endorsements"
                    ? "overdue"
                    : "",
              );
              setTab("Endorsements");
            }}
          />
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
              onChange={(value) => {
                setStatus(value);
                setBucket("");
              }}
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
            key={bucket + status + office}
            data={rows}
            exportRowsRef={exportRowsRef}
            columns={columns}
            onRow={can(s, "cases") ? (e) => openCase(e.caseId) : undefined}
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

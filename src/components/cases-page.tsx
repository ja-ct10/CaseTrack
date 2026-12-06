"use client";
import { useMemo, useRef, useState } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import Papa from "papaparse";
import {
  ChevronDown,
  Download,
  FilePlus,
  FileUp,
  Filter,
  LayoutGrid,
  List,
  Plus,
  RefreshCw,
  Upload,
  ArrowRight,
  MoreHorizontal,
} from "lucide-react";
import { toast } from "sonner";
import { useData } from "@/lib/store";
import { applyCommand, TRANSITIONS } from "@/lib/engine";
import {
  can,
  caseRows,
  currentUser,
  departmentName,
  employeeName,
  selectCaseBucket,
  isActive,
} from "@/lib/selectors";
import { dateLabel, daysOld, iso } from "@/lib/dates";
import {
  PRIORITIES,
  STATUSES,
  type CaseInput,
  type CaseRecord,
  type Status,
} from "@/lib/types";
import { exportCSV } from "@/lib/export";
import {
  Avatar,
  Badge,
  Btn,
  Confirm,
  DataTable,
  Field,
  FloatingBulkActionBar,
  Header,
  Modal,
  Panel,
  Select,
  type Col,
} from "./shared";
import { readFilters } from "@/lib/navigation";
import { CaseForm } from "./case-tools";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "./ui/dropdown-menu";

const BULK_STATUSES = [
  "In Progress",
  "Pending",
  "Closed",
  "Reopened",
] as const satisfies readonly Status[];
const EMPTY_BULK_DRAFT = { status: "", agentId: "", confirming: false };

function CaseBulkActions({
  selectedIds,
  clearSelection,
  canChangeStatus,
  canAssign,
}: {
  selectedIds: string[];
  clearSelection: () => void;
  canChangeStatus: boolean;
  canAssign: boolean;
}) {
  const { state, commit } = useData();
  const [draft, setDraft] = useState(EMPTY_BULK_DRAFT);
  if (!selectedIds.length && draft !== EMPTY_BULK_DRAFT) {
    setDraft(EMPTY_BULK_DRAFT);
  }

  const agents = canAssign
    ? state.employees.filter((user) => user.role === "CCR Agent" && user.active)
    : [];
  const assignee = agents.find((user) => user.id === draft.agentId);
  const status = canChangeStatus
    ? BULK_STATUSES.find((option) => option === draft.status)
    : undefined;
  const canApply = selectedIds.length > 0 && Boolean(status || assignee);

  return (
    <>
      <FloatingBulkActionBar
        label="Bulk case actions"
        selectedCount={selectedIds.length}
        onClear={clearSelection}
      >
        {canChangeStatus && (
          <Select
            label="Bulk status"
            value={status || ""}
            onChange={(value) =>
              setDraft((current) => ({ ...current, status: value }))
            }
            options={[...BULK_STATUSES]}
            placeholder="Status"
          />
        )}
        {canAssign && (
          <Select
            label="Bulk assignment"
            value={assignee?.id || ""}
            onChange={(agentId) =>
              setDraft((current) => ({ ...current, agentId }))
            }
            options={agents.map((user) => ({
              value: user.id,
              label: user.name,
            }))}
            placeholder="Assign"
          />
        )}
        <Btn
          variant="primary"
          disabled={!canApply}
          onClick={() =>
            setDraft((current) => ({ ...current, confirming: true }))
          }
        >
          Apply
        </Btn>
      </FloatingBulkActionBar>
      <Confirm
        open={draft.confirming && canApply}
        onClose={() =>
          setDraft((current) => ({ ...current, confirming: false }))
        }
        title="Apply bulk update?"
        text="All selected cases must support this change. Invalid transitions reject the entire update."
        onConfirm={() => {
          if (
            canApply &&
            commit({
              type: "case.bulk",
              ids: selectedIds,
              status,
              agentId: assignee?.id,
              departmentId: assignee?.departmentId,
            }).ok
          ) {
            clearSelection();
          }
        }}
      />
    </>
  );
}

export function CasesPage() {
  const { state: s, now, commit, openCase, refresh } = useData();
  const params = useSearchParams();
  const router = useRouter();
  const initial = readFilters(params);
  const exportRowsRef = useRef<(() => CaseRecord[]) | null>(null);
  const [create, setCreate] = useState(false);
  const [view, setView] = useState("Table");
  const [advanced, setAdvanced] = useState(false);
  const [dept, setDept] = useState(params.get("department") || "");
  const [agent, setAgent] = useState(params.get("agent") || "");
  const [status, setStatus] = useState(initial.status || "");
  const [priority, setPriority] = useState(initial.priority || "");
  const [category, setCategory] = useState(initial.category || "");
  const [bucket, setBucket] = useState(params.get("bucket") || "");
  const [tableVersion, setTableVersion] = useState(0);
  const [dragging, setDragging] = useState("");
  const [kanbanSearch, setKanbanSearch] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);
  const [preview, setPreview] = useState<
    { row: number; input: CaseInput; error: string }[] | null
  >(null);
  const from = initial.from;
  const to = initial.to;
  const snapshot = !!from && !!to;
  const cutoff = snapshot
    ? iso(Math.min(now, Date.parse(to + "T23:59:59.999+08:00")))
    : iso(now);
  const scope = useMemo(
    () => ({
      from,
      to,
      departmentId: dept,
      agentId: agent,
      status,
      priority,
      category,
    }),
    [from, to, dept, agent, status, priority, category],
  );
  const filtered = useMemo(
    () => selectCaseBucket(s, scope, bucket, now),
    [s, scope, bucket, now],
  );
  const canBulkUpdate =
    can(s, "cases") && currentUser(s).role !== "Partner Office Staff";
  const canBulkStatus = canBulkUpdate && can(s, "cases", "Edit");
  const canBulkAssign = canBulkUpdate && can(s, "cases", "Assign");
  const overview = (b: string) => selectCaseBucket(s, scope, b, now).length;
  const columns: Col<CaseRecord>[] = [
    {
      key: "id",
      label: "Case ID",
      render: (c) => (
        <button className="case-id" onClick={() => openCase(c.id)}>
          {c.id}
        </button>
      ),
    },
    {
      key: "subject",
      label: "Subject",
      render: (c) => (
        <div className="subject-cell">
          <strong>{c.subject}</strong>
          <span>{c.category}</span>
        </div>
      ),
    },
    {
      key: "customer",
      label: "Customer",
      value: (c) => c.firstName + " " + c.lastName,
    },
    { key: "category", label: "Category", hidden: true },
    {
      key: "priority",
      label: "Priority",
      render: (c) => <Badge>{c.priority}</Badge>,
    },
    {
      key: "status",
      label: "Status",
      render: (c) => <Badge>{c.status}</Badge>,
    },
    {
      key: "agent",
      label: "Assigned agent",
      value: (c) => employeeName(s, c.agentId),
      render: (c) => (
        <span className="row no-wrap">
          {c.agentId && <Avatar name={employeeName(s, c.agentId)} />}
          {employeeName(s, c.agentId)}
        </span>
      ),
    },
    {
      key: "department",
      label: "Department",
      value: (c) => departmentName(s, c.departmentId),
      hidden: true,
    },
    {
      key: "receivedAt",
      label: "Received",
      render: (c) => dateLabel(c.receivedAt),
    },
    {
      key: "age",
      label: "Age",
      value: (c) => daysOld(c.receivedAt, new Date(cutoff).getTime()),
      render: (c) => (
        <span
          className={isActive(c.status) && c.dueAt < cutoff ? "text-red" : ""}
        >
          {daysOld(c.receivedAt, new Date(cutoff).getTime())}d
        </span>
      ),
    },
    {
      key: "dueAt",
      label: "Deadline",
      render: (c) => dateLabel(c.dueAt),
      hidden: true,
    },
    {
      key: "sla",
      label: "SLA",
      value: (c) =>
        !c.sla
          ? "No policy"
          : isActive(c.status)
            ? c.dueAt < cutoff
              ? "Overdue"
              : "Within SLA"
            : (c.resolvedAt || "") <= c.dueAt
              ? "Within SLA"
              : "Beyond SLA",
      render: (c) => (
        <Badge>
          {!c.sla
            ? "No policy"
            : isActive(c.status)
              ? c.dueAt < cutoff
                ? "Overdue"
                : "Within SLA"
              : (c.resolvedAt || "") <= c.dueAt
                ? "Within SLA"
                : "Beyond SLA"}
        </Badge>
      ),
    },
    {
      key: "actions",
      label: "",
      render: (c) => (
        <Btn
          variant="ghost"
          onClick={() => openCase(c.id)}
          aria-label={"Open " + c.id}
        >
          <MoreHorizontal size={15} />
        </Btn>
      ),
    },
  ];
  const importFile = (file: File) =>
    Papa.parse<Record<string, string>>(file, {
      header: true,
      skipEmptyLines: true,
      complete: (result) => {
        if (result.errors.length) {
          toast.error(result.errors[0].message);
          return;
        }
        let simulation = s;
        const rows = result.data.slice(0, 1000).map((r, index) => {
          const received = r["Date Received"] || iso();
          const departmentId =
            s.departments.find(
              (d) => d.name === r.Department || d.id === r.Department,
            )?.id || "d1";
          const input: CaseInput = {
            subject: r.Subject || "",
            description: r.Description || r.Subject || "",
            firstName: r["First Name"] || "",
            lastName: r["Last Name"] || "",
            email: r.Email || "",
            phone: r.Phone || "",
            category: r.Category || s.categories[0],
            priority: (r.Priority || "Medium") as CaseInput["priority"],
            source: r.Source || "Email",
            agentId:
              s.employees.find((u) => u.name === r.Agent || u.id === r.Agent)
                ?.id || "",
            departmentId,
            receivedAt: received,
            dueAt: r.Deadline || "",
          };
          try {
            input.receivedAt = iso(input.receivedAt);
            if (input.dueAt) input.dueAt = iso(input.dueAt);
            simulation = applyCommand(simulation, {
              type: "case.create",
              input,
            }).state;
            return { row: index + 2, input, error: "" };
          } catch (error) {
            return {
              row: index + 2,
              input,
              error: error instanceof Error ? error.message : "Invalid row",
            };
          }
        });
        setPreview(rows);
      },
      error: (error) => toast.error(error.message),
    });
  const changeStatus = (c: CaseRecord, next: Status) => {
    if (next === "Resolved" || next === "Endorsed") {
      openCase(c.id);
      toast.info(
        next === "Resolved"
          ? "Use the Resolution tab to document the outcome."
          : "Create an endorsement in the case workspace.",
      );
      return;
    }
    commit({ type: "case.transition", id: c.id, status: next });
  };
  return (
    <>
      <Header
        title="Cases"
        description="One place for every customer concern, owner, and next step."
        actions={
          <>
            <Btn onClick={refresh} aria-label="Refresh cases">
              <RefreshCw size={14} />
            </Btn>
            {can(s, "cases", "Export") && (
              <Btn
                onClick={() =>
                  exportCSV(
                    "casetrack-cases",
                    caseRows(
                      s,
                      view === "Table"
                        ? exportRowsRef.current?.() || filtered
                        : filtered.filter((c) =>
                            [c.id, c.subject, c.firstName, c.lastName]
                              .join(" ")
                              .toLowerCase()
                              .includes(kanbanSearch.toLowerCase()),
                          ),
                      snapshot
                        ? Math.min(now, Date.parse(to + "T23:59:59.999+08:00"))
                        : now,
                    ),
                  )
                }
              >
                <Download size={14} />
                Export
              </Btn>
            )}
            {can(s, "cases", "Create") && (
              <DropdownMenu modal={false}>
                <DropdownMenuTrigger asChild>
                  <Btn variant="primary">
                    <Plus aria-hidden="true" />
                    Create case
                    <ChevronDown
                      aria-hidden="true"
                      className="group-aria-expanded/button:rotate-180"
                    />
                  </Btn>
                </DropdownMenuTrigger>
                <DropdownMenuContent
                  align="end"
                  sideOffset={6}
                  collisionPadding={8}
                  className="w-44 max-w-(--radix-dropdown-menu-content-available-width)"
                  onCloseAutoFocus={(event) => {
                    if (create || preview !== null) event.preventDefault();
                  }}
                >
                  <DropdownMenuItem
                    className="cursor-pointer gap-2 px-2.5 py-2"
                    onSelect={() => setCreate(true)}
                  >
                    <FilePlus
                      aria-hidden="true"
                      className="text-muted-foreground"
                    />
                    Create new
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    className="cursor-pointer gap-2 px-2.5 py-2"
                    onSelect={() => setPreview([])}
                  >
                    <FileUp
                      aria-hidden="true"
                      className="text-muted-foreground"
                    />
                    Import CSV
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            )}
          </>
        }
      />
      <input
        ref={fileRef}
        type="file"
        accept=".csv"
        hidden
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) {
            try {
              importFile(file);
            } catch {
              toast.error("The CSV contains an invalid date.");
            }
          }
          e.target.value = "";
        }}
      />
      {snapshot && (
        <div className="notice-strip blue">
          Reporting snapshot: {from} – {to}. Case details and edits use the
          current record.
        </div>
      )}
      <div className="case-overview-strip">
        {[
          ["All cases", overview(""), ""],
          ["Active", overview("active"), "active"],
          ["Overdue", overview("overdue"), "overdue"],
          ["Unassigned", overview("unassigned"), "unassigned"],
        ].map(([label, value, b]) => (
          <button
            key={String(label)}
            className={bucket === b ? "active" : ""}
            onClick={() => {
              setBucket(String(b));
              setKanbanSearch("");
              setTableVersion((version) => version + 1);
            }}
          >
            {label}
            <strong>{value}</strong>
          </button>
        ))}
      </div>
      <Panel className="table-panel">
        <div className="case-filter-bar">
          <div className="row">
            <Select
              label="Case status"
              value={status}
              onChange={setStatus}
              options={[...STATUSES]}
              placeholder="All statuses"
            />
            <Select
              label="Case department"
              value={dept}
              onChange={(v) => {
                setDept(v);
                setAgent("");
              }}
              options={s.departments.map((d) => ({
                value: d.id,
                label: d.name,
              }))}
              placeholder="All departments"
            />
            <Btn onClick={() => setAdvanced(!advanced)}>
              <Filter size={14} />
              Filters
              {[priority, agent, category].filter(Boolean).length > 0 && (
                <span className="filter-count">
                  {[priority, agent, category].filter(Boolean).length}
                </span>
              )}
            </Btn>
          </div>
          <div className="view-toggle">
            {[
              { name: "Table", icon: List },
              { name: "Kanban", icon: LayoutGrid },
            ].map(({ name, icon: Icon }) => (
              <button
                aria-label={name + " view"}
                className={view === name ? "active" : ""}
                key={name}
                onClick={() => setView(name)}
              >
                <Icon size={14} />
                {name}
              </button>
            ))}
          </div>
        </div>
        {advanced && (
          <div className="advanced-filters">
            <Field label="Priority">
              <Select
                value={priority}
                onChange={setPriority}
                options={[...PRIORITIES]}
                placeholder="All priorities"
              />
            </Field>
            <Field label="Category">
              <Select
                value={category}
                onChange={setCategory}
                options={s.categories}
                placeholder="All categories"
              />
            </Field>
            <Field label="Agent">
              <Select
                value={agent}
                onChange={setAgent}
                options={s.employees
                  .filter((u) => u.role === "CCR Agent")
                  .map((u) => ({ value: u.id, label: u.name }))}
                placeholder="All agents"
              />
            </Field>
            <Btn
              variant="ghost"
              onClick={() => {
                setPriority("");
                setCategory("");
                setAgent("");
                setStatus("");
                setDept("");
                setBucket("");
              }}
            >
              Clear filters
            </Btn>
          </div>
        )}
        {snapshot && (
          <div className="filter-note">
            Historical view: {from} to {to}. Open a case to see and edit its
            current state.
            <Btn variant="ghost" onClick={() => router.push("/cases")}>
              Clear date range
            </Btn>
          </div>
        )}
        {view === "Table" ? (
          <DataTable
            exportRowsRef={exportRowsRef}
            key={tableVersion}
            data={filtered}
            columns={columns}
            selectable={canBulkStatus || canBulkAssign}
            selectionScopeKey={JSON.stringify([
              scope,
              bucket,
              canBulkStatus,
              canBulkAssign,
            ])}
            renderSelectionActions={(selection) => (
              <CaseBulkActions
                {...selection}
                canChangeStatus={canBulkStatus}
                canAssign={canBulkAssign}
              />
            )}
            onRow={(c) => openCase(c.id)}
            searchPlaceholder="Search cases, customers, agents…"
          />
        ) : (
          <>
            <input
              className="input kanban-search"
              placeholder="Search Kanban cases…"
              aria-label="Search Kanban"
              value={kanbanSearch}
              onChange={(e) => setKanbanSearch(e.target.value)}
            />
            <div className="kanban">
              {STATUSES.map((st, index) => {
                const rows = filtered.filter(
                  (c) =>
                    c.status === st &&
                    [c.id, c.subject, c.firstName, c.lastName]
                      .join(" ")
                      .toLowerCase()
                      .includes(kanbanSearch.toLowerCase()),
                );
                const dragged = s.cases.find((c) => c.id === dragging);
                const valid =
                  dragged && TRANSITIONS[dragged.status].includes(st);
                return (
                  <div
                    className={"kanban-column " + (valid ? "valid-drop" : "")}
                    key={st}
                    onDragOver={(e) => {
                      if (valid) e.preventDefault();
                    }}
                    onDrop={(e) => {
                      e.preventDefault();
                      if (dragged && valid) changeStatus(dragged, st);
                      setDragging("");
                    }}
                  >
                    <h3>
                      <span
                        style={{
                          background: [
                            "#6b8cf5",
                            "#53a6e0",
                            "#2487a2",
                            "#f5b455",
                            "#9b7be5",
                            "#39b88c",
                            "#9aa8ba",
                            "#e47c63",
                          ][index],
                        }}
                      />
                      {st}
                      <b>{rows.length}</b>
                    </h3>
                    {rows.map((c) => (
                      <div
                        className="kanban-card"
                        key={c.id}
                        draggable={can(s, "cases", "Edit")}
                        onDragStart={() => setDragging(c.id)}
                        onDragEnd={() => setDragging("")}
                      >
                        <button
                          className="case-id"
                          onClick={() => openCase(c.id)}
                        >
                          {c.id}
                        </button>
                        <button
                          className="kanban-subject"
                          onClick={() => openCase(c.id)}
                        >
                          {c.subject}
                        </button>
                        <div className="row spread">
                          <Badge>{c.priority}</Badge>
                          {c.agentId && (
                            <Avatar name={employeeName(s, c.agentId)} />
                          )}
                        </div>
                        {can(s, "cases", "Edit") && (
                          <Select
                            label={"Move " + c.id}
                            value=""
                            onChange={(v) => changeStatus(c, v as Status)}
                            options={TRANSITIONS[c.status]}
                            placeholder="Move to…"
                          />
                        )}
                      </div>
                    ))}
                    {!rows.length && <p className="muted text-xs">No cases</p>}
                  </div>
                );
              })}
            </div>
          </>
        )}
      </Panel>
      {create && <CaseForm onClose={() => setCreate(false)} />}
      {preview && (
        <Modal
          open
          onClose={() => setPreview(null)}
          title="Review CSV import"
          description="Valid rows are imported; rejected rows remain unchanged."
          wide
        >
          <div className="row spread">
            <span>
              {preview.filter((r) => !r.error).length} valid ·{" "}
              {preview.filter((r) => r.error).length} rejected
            </span>
            <Btn onClick={() => fileRef.current?.click()}>
              <Upload size={14} />
              Choose CSV
            </Btn>
            <Btn
              onClick={() =>
                exportCSV("casetrack-import-template", [
                  {
                    Subject: "Billing adjustment review",
                    Description:
                      "Please review an unexpected charge on the latest statement.",
                    "First Name": "Ari",
                    "Last Name": "Mercado",
                    Email: "ari@example.com",
                    Phone: "09170001234",
                    Category: "Billing Concern",
                    Priority: "Medium",
                    Source: "Email",
                    Department: "Billing Resolution",
                    Agent: "",
                    "Date Received": iso(),
                    Deadline: "",
                  },
                ])
              }
            >
              Download template
            </Btn>
          </div>
          <div className="import-preview">
            {preview.map((r) => (
              <div key={r.row}>
                <strong>
                  Row {r.row}: {r.input.subject || "(no subject)"}
                </strong>
                <span className={r.error ? "text-red" : "text-green"}>
                  {r.error || "Ready to import"}
                </span>
              </div>
            ))}
          </div>
          <div className="modal-actions">
            <Btn onClick={() => setPreview(null)}>Cancel</Btn>
            <Btn
              variant="primary"
              disabled={!preview.some((r) => !r.error)}
              onClick={() => {
                let count = 0;
                for (const r of preview.filter((r) => !r.error)) {
                  if (commit({ type: "case.create", input: r.input }, true).ok)
                    count++;
                }
                toast.success(count + " cases imported");
                setPreview(null);
              }}
            >
              Import valid rows
              <ArrowRight size={14} />
            </Btn>
          </div>
        </Modal>
      )}
    </>
  );
}

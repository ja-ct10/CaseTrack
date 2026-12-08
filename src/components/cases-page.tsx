"use client";
import { useId, useMemo, useRef, useState } from "react";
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
  sortKanbanCases,
} from "@/lib/selectors";
import {
  dateLabel,
  daysOld,
  endOfDay,
  iso,
  receivedDateRange,
} from "@/lib/dates";
import {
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
  ControlTooltip,
  DataTable,
  FloatingBulkActionBar,
  Header,
  Modal,
  Panel,
  Select,
  useConfirmation,
  type Col,
} from "./shared";
import { readCasesQuery } from "@/lib/navigation";
import { CaseForm } from "./case-tools";
import { caseStatusConfirmation } from "./confirmation-actions";
import { FilterSidePanel } from "./filter-side-panel";
import {
  CaseFilterOptions,
  EMPTY_CASE_PANEL_FILTERS,
} from "./case-filter-options";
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
const EMPTY_BULK_DRAFT = { status: "", agentId: "" };
const OVERVIEW_TABS = [
  { label: "All cases", bucket: "" },
  { label: "Active", bucket: "active" },
  { label: "Overdue", bucket: "overdue" },
  { label: "Unassigned", bucket: "unassigned" },
];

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
  const { requestConfirmation } = useConfirmation();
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
  const requestUpdate = () => {
    const count = selectedIds.length;
    const changes = [
      assignee &&
        `Assign ${count} selected ${count === 1 ? "case" : "cases"} and their pending actions to ${assignee.name}.`,
      status &&
        `Set the status ${assignee ? "of those cases" : `of ${count} selected ${count === 1 ? "case" : "cases"}`} to ${status}.`,
      status === "Closed" &&
        "Closing the cases completes their pending action items.",
      "The update will only save if every selected case supports the changes.",
    ].filter(Boolean);
    requestConfirmation({
      title: "Apply bulk update?",
      description: changes.join(" "),
      confirmLabel: "Apply update",
      variant: status === "Closed" ? "warning" : "standard",
      onConfirm: () => {
        const result = commit(
          {
            type: "case.bulk",
            ids: selectedIds,
            status,
            agentId: assignee?.id,
            departmentId: assignee?.departmentId,
          },
          { requirePersistence: true },
        );
        if (result.ok) clearSelection();
        return result;
      },
    });
  };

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
        <Btn variant="primary" disabled={!canApply} onClick={requestUpdate}>
          Apply
        </Btn>
      </FloatingBulkActionBar>
    </>
  );
}

function CaseKanban({
  cases,
  cutoff,
}: {
  cases: CaseRecord[];
  cutoff?: string;
}) {
  const { state: s, commit, openCase } = useData();
  const { requestConfirmation } = useConfirmation();
  const [dragging, setDragging] = useState("");
  const canEdit = can(s, "cases", "Edit");
  const orderedCases = useMemo(
    () => sortKanbanCases(s, cases, cutoff),
    [s, cases, cutoff],
  );
  const dragged = cases.some((record) => record.id === dragging)
    ? s.cases.find((record) => record.id === dragging)
    : undefined;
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
    if (next === "Closed" || next === "Reopened") {
      requestConfirmation(
        caseStatusConfirmation(c.id, next, () =>
          commit(
            { type: "case.transition", id: c.id, status: next },
            { requirePersistence: true },
          ),
        ),
      );
    } else commit({ type: "case.transition", id: c.id, status: next });
  };
  return (
    <div className="kanban">
      {STATUSES.map((st, index) => {
        const rows = orderedCases.filter((c) => c.status === st);
        const valid =
          canEdit && dragged && TRANSITIONS[dragged.status].includes(st);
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
                draggable={canEdit}
                onDragStart={() => setDragging(c.id)}
                onDragEnd={() => setDragging("")}
              >
                <button className="case-id" onClick={() => openCase(c.id)}>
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
                  {c.agentId && <Avatar name={employeeName(s, c.agentId)} />}
                </div>
                {canEdit && (
                  <Select
                    label={"Move " + c.id}
                    value=""
                    onChange={(v) => v && changeStatus(c, v as Status)}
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
  );
}

export function CasesPage() {
  const { state: s, now, commit, openCase, refresh } = useData();
  const { requestConfirmation } = useConfirmation();
  const params = useSearchParams();
  const router = useRouter();
  const initial = readCasesQuery(params);
  const filterPanelId = useId();
  const filtersTriggerRef = useRef<HTMLButtonElement>(null);
  const [create, setCreate] = useState(false);
  const [view, setView] = useState<"Table" | "Kanban">("Table");
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [filters, setFilters] = useState(() => ({
    ...EMPTY_CASE_PANEL_FILTERS,
    selections: initial.selections,
  }));
  const [bucket, setBucket] = useState(initial.bucket);
  const [tabVersion, setTabVersion] = useState(0);
  const [search, setSearch] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);
  const [preview, setPreview] = useState<
    | { row: number; input: CaseInput; error: string; attemptError?: string }[]
    | null
  >(null);
  const from = initial.from;
  const to = initial.to;
  const snapshot = !!from && !!to;
  const cutoffTime = snapshot ? Math.min(now, Date.parse(endOfDay(to))) : now;
  const cutoff = iso(cutoffTime);
  const scope = useMemo(
    () => ({
      from,
      to,
      ...filters.selections,
      receivedRange: receivedDateRange(filters.date, filters.custom, now),
    }),
    [from, to, filters, now],
  );
  const activeCount =
    Object.values(filters.selections).filter((values) => values.length > 0)
      .length + Number(Boolean(scope.receivedRange));
  const filtered = useMemo(
    () => selectCaseBucket(s, scope, bucket, now),
    [s, scope, bucket, now],
  );
  const canBulkUpdate =
    can(s, "cases") && currentUser(s).role !== "Partner Office Staff";
  const canBulkStatus = canBulkUpdate && can(s, "cases", "Edit");
  const canBulkAssign = canBulkUpdate && can(s, "cases", "Assign");
  const overview = useMemo(
    () =>
      OVERVIEW_TABS.map((tab) => ({
        ...tab,
        count: selectCaseBucket(s, scope, tab.bucket, now).length,
      })),
    [s, scope, now],
  );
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
      value: (c) => daysOld(c.receivedAt, cutoffTime),
      render: (c) => (
        <span
          className={isActive(c.status) && c.dueAt < cutoff ? "text-red" : ""}
        >
          {daysOld(c.receivedAt, cutoffTime)}d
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
  return (
    <>
      <Header
        title="Cases"
        description="One place for every customer concern, owner, and next step."
        actions={
          can(s, "cases", "Create") && (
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
          )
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
        <div className="notice-strip blue cases-reporting-notice">
          <span>
            Reporting snapshot · {from} – {to}. Case details and edits use the
            current record.
          </span>
          <Btn variant="ghost" onClick={() => router.push("/cases")}>
            Clear reporting snapshot
          </Btn>
        </div>
      )}
      <div className="case-overview-strip">
        {overview.map(({ label, count, bucket: tabBucket }) => (
          <button
            key={tabBucket}
            type="button"
            aria-pressed={bucket === tabBucket}
            className={bucket === tabBucket ? "active" : ""}
            onClick={() => {
              setBucket(tabBucket);
              setSearch("");
              setTabVersion((version) => version + 1);
            }}
          >
            {label}
            <strong>{count}</strong>
          </button>
        ))}
      </div>
      <DataTable
        data={filtered}
        columns={columns}
        selectable={view === "Table" && (canBulkStatus || canBulkAssign)}
        selectionScopeKey={JSON.stringify([
          scope,
          bucket,
          tabVersion,
          search,
          view,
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
        controlledSearch={{ value: search, onChange: setSearch }}
        renderLayout={({
          searchField,
          columnSettings,
          tableBody,
          matchedRows,
        }) => (
          <>
            <div className="table-toolbar cases-toolbar">
              <div className="cases-toolbar-start">
                {searchField}
                <Btn
                  ref={filtersTriggerRef}
                  variant={filtersOpen ? "primary" : "secondary"}
                  className="cases-filters-trigger"
                  aria-expanded={filtersOpen}
                  aria-controls={filtersOpen ? filterPanelId : undefined}
                  aria-describedby={
                    activeCount ? filterPanelId + "-count" : undefined
                  }
                  onClick={() => setFiltersOpen((open) => !open)}
                >
                  <Filter aria-hidden="true" />
                  Filters
                  {activeCount > 0 && (
                    <span className="filter-count" aria-hidden="true">
                      {activeCount}
                    </span>
                  )}
                </Btn>
                {activeCount > 0 && (
                  <span className="sr-only" id={filterPanelId + "-count"}>
                    {activeCount} active{" "}
                    {activeCount === 1 ? "filter" : "filters"}
                  </span>
                )}
                {can(s, "cases", "Export") && (
                  <ControlTooltip label="Export cases as CSV">
                    <Btn
                      className="cases-icon-button"
                      aria-label="Export"
                      onClick={() =>
                        exportCSV(
                          "casetrack-cases",
                          caseRows(s, matchedRows, cutoffTime),
                        )
                      }
                    >
                      <Download aria-hidden="true" />
                    </Btn>
                  </ControlTooltip>
                )}
              </div>
              <div className="toolbar-right cases-toolbar-end">
                <ControlTooltip label="Refresh cases">
                  <Btn
                    className="cases-icon-button"
                    onClick={refresh}
                    aria-label="Refresh cases"
                  >
                    <RefreshCw aria-hidden="true" />
                  </Btn>
                </ControlTooltip>
                {view === "Table" && columnSettings}
                <div
                  className="view-toggle"
                  role="group"
                  aria-label="Cases view"
                >
                  {(
                    [
                      { name: "Table", icon: List },
                      { name: "Kanban", icon: LayoutGrid },
                    ] as const
                  ).map(({ name, icon: Icon }) => (
                    <button
                      type="button"
                      aria-label={name + " view"}
                      aria-pressed={view === name}
                      className={view === name ? "active" : ""}
                      key={name}
                      onClick={() => setView(name)}
                    >
                      <Icon size={14} aria-hidden="true" />
                      {name}
                    </button>
                  ))}
                </div>
              </div>
            </div>
            <div className="cases-results">
              <FilterSidePanel
                id={filterPanelId}
                open={filtersOpen}
                onClose={() => setFiltersOpen(false)}
                triggerRef={filtersTriggerRef}
                matchCount={matchedRows.length}
                onClear={() => setFilters(EMPTY_CASE_PANEL_FILTERS)}
              >
                {(query) => (
                  <CaseFilterOptions
                    state={s}
                    filters={filters}
                    onChange={setFilters}
                    query={query}
                  />
                )}
              </FilterSidePanel>
              <Panel className="table-panel cases-results-panel">
                {view === "Table" ? (
                  tableBody
                ) : (
                  <CaseKanban
                    cases={matchedRows}
                    cutoff={snapshot ? cutoff : undefined}
                  />
                )}
              </Panel>
            </div>
          </>
        )}
      />
      {create && <CaseForm onClose={() => setCreate(false)} />}
      {preview && (
        <Modal
          open
          onClose={() => setPreview(null)}
          title="Review CSV import"
          description="Review which rows are ready to import as new cases."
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
                <span
                  className={
                    r.error || r.attemptError ? "text-red" : "text-green"
                  }
                >
                  {r.error || r.attemptError || "Ready to import"}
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
                const rejected = preview.filter((row) => row.error);
                let remaining = preview.filter((row) => !row.error);
                requestConfirmation({
                  title: "Import cases?",
                  description: `The ${remaining.length} valid CSV ${remaining.length === 1 ? "row will create a new case" : "rows will create new cases"} in the demo workspace.`,
                  confirmLabel: "Import cases",
                  icon: FileUp,
                  onConfirm: () => {
                    const count = remaining.length;
                    remaining = remaining.flatMap((row) => {
                      const result = commit(
                        { type: "case.create", input: row.input },
                        { quiet: true, requirePersistence: true },
                      );
                      return result.ok
                        ? []
                        : [{ ...row, attemptError: result.error }];
                    });
                    const imported = count - remaining.length;
                    if (imported)
                      toast.success(
                        `${imported} ${imported === 1 ? "case" : "cases"} imported`,
                      );
                    if (remaining.length) {
                      setPreview(
                        [...remaining, ...rejected].sort(
                          (a, b) => a.row - b.row,
                        ),
                      );
                      return {
                        ok: false,
                        error: `${remaining.length} ${remaining.length === 1 ? "row could" : "rows could"} not be imported. ${remaining[0].attemptError}`,
                      };
                    }
                    setPreview(null);
                    return { ok: true };
                  },
                });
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

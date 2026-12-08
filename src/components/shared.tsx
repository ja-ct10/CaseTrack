"use client";
import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
  useEffect,
  useLayoutEffect,
  type ReactElement,
  type ReactNode,
  type RefObject,
  type ButtonHTMLAttributes,
  type ComponentPropsWithRef,
} from "react";
import {
  ArrowDown,
  ArrowUpDown,
  ArrowUpRight,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Columns3,
  CircleAlert,
  FileSearch,
  HelpCircle,
  LoaderCircle,
  RotateCcw,
  Search,
  X,
  Trash2,
  type LucideIcon,
} from "lucide-react";
import {
  useReactTable,
  getCoreRowModel,
  getFilteredRowModel,
  getSortedRowModel,
  getPaginationRowModel,
  flexRender,
  type ColumnDef,
  type SortingState,
  type VisibilityState,
  type RowSelectionState,
} from "@tanstack/react-table";
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogDescription,
} from "./ui/dialog";
import { Button } from "./ui/button";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
  TooltipProvider,
} from "./ui/tooltip";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
  DropdownMenuCheckboxItem,
} from "./ui/dropdown-menu";
import { cn } from "@/lib/utils";
import type { ActionResult } from "@/lib/store";
export function Btn({
  children,
  variant = "secondary",
  className,
  ...props
}: ComponentPropsWithRef<"button"> & {
  variant?: "primary" | "secondary" | "ghost" | "danger";
}) {
  return (
    <Button
      type="button"
      variant={
        variant === "primary"
          ? "default"
          : variant === "danger"
            ? "destructive"
            : variant === "ghost"
              ? "ghost"
              : "outline"
      }
      className={cn("ct-btn", className)}
      {...props}
    >
      {children}
    </Button>
  );
}
export function IconBtn({
  label,
  children,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) {
  return (
    <Btn
      variant="ghost"
      className="icon-btn"
      aria-label={label}
      title={label}
      {...props}
    >
      {children}
    </Btn>
  );
}
export function Hint({ text }: { text: string }) {
  return (
    <TooltipProvider>
      <Tooltip>
        <TooltipTrigger asChild>
          <button className="hint" type="button" aria-label={text}>
            <HelpCircle size={13} />
          </button>
        </TooltipTrigger>
        <TooltipContent className="hint-content">{text}</TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
}
export function ControlTooltip({
  label,
  children,
}: {
  label: string;
  children: ReactElement;
}) {
  return (
    <TooltipProvider>
      <Tooltip>
        <TooltipTrigger asChild>{children}</TooltipTrigger>
        <TooltipContent>{label}</TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
}
export function Badge({
  children,
  tone,
  className,
}: {
  children: ReactNode;
  tone?: string;
  className?: string;
}) {
  const text = String(children);
  const color =
    tone ||
    ([
      "Resolved",
      "Closed",
      "Completed",
      "Success",
      "Available",
      "Ready",
      "Within SLA",
    ].includes(text)
      ? "green"
      : ["Critical", "Overdue", "Failed", "Overloaded", "Escalation"].includes(
            text,
          )
        ? "red"
        : [
              "High",
              "Pending",
              "Awaiting Response",
              "Busy",
              "Acknowledged",
            ].includes(text)
          ? "amber"
          : ["Endorsed", "Reopened", "Management"].includes(text)
            ? "purple"
            : [
                  "In Progress",
                  "Assigned",
                  "New",
                  "Responded",
                  "Administrator",
                  "CCR Supervisor",
                ].includes(text)
              ? "blue"
              : "gray");
  return (
    <span className={cn("badge", color, className)}>
      <span className="status-dot" />
      {children}
    </span>
  );
}
export function Avatar({
  name,
  size = "sm",
}: {
  name: string;
  size?: "sm" | "md" | "lg";
}) {
  return (
    <span className={"avatar " + size}>
      {name
        .split(" ")
        .map((n) => n[0])
        .slice(0, 2)
        .join("")}
    </span>
  );
}
export function Header({
  eyebrow,
  title,
  description,
  actions,
}: {
  eyebrow?: string;
  title: string;
  description: string;
  actions?: ReactNode;
}) {
  return (
    <div className="page-header">
      <div>
        {eyebrow && <div className="eyebrow">{eyebrow}</div>}
        <h1>{title}</h1>
        <p>{description}</p>
      </div>
      {actions && <div className="header-actions">{actions}</div>}
    </div>
  );
}
export function Panel({
  title,
  subtitle,
  actions,
  children,
  className,
}: {
  title?: string;
  subtitle?: string;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={cn("panel", className)}>
      {(title || actions) && (
        <div className="panel-head">
          <div>
            <h2>{title}</h2>
            {subtitle && <p>{subtitle}</p>}
          </div>
          {actions}
        </div>
      )}
      {children}
    </section>
  );
}
export function Metric({
  label,
  value,
  icon: Icon,
  tone = "blue",
  help,
  detail,
  delta,
  inverseTrend = false,
  onClick,
}: {
  label: string;
  value: ReactNode;
  icon?: LucideIcon;
  tone?: string;
  help?: string;
  detail?: ReactNode;
  delta?: number | null;
  inverseTrend?: boolean;
  onClick?: () => void;
}) {
  return (
    <div className={cn("metric", onClick && "clickable")}>
      <div className="metric-top">
        <span>{label}</span>
        {help && <Hint text={help} />}{" "}
        {Icon && (
          <span className={"metric-icon " + tone}>
            <Icon size={17} />
          </span>
        )}
      </div>
      <div className="metric-value">{value}</div>
      {(detail || delta != null) && (
        <div className="metric-foot">
          {delta !== undefined && delta !== null && (
            <span
              className={
                "delta " +
                (delta >= 0 !== inverseTrend ? "positive" : "negative")
              }
            >
              {delta >= 0 ? (
                <ArrowUpRight size={12} />
              ) : (
                <ArrowDown size={12} />
              )}{" "}
              {Math.abs(delta).toFixed(0)}%
            </span>
          )}
          {detail && <span>{detail}</span>}
        </div>
      )}
      {onClick && (
        <button
          className="metric-link"
          onClick={onClick}
          aria-label={"View " + label}
        />
      )}
    </div>
  );
}
export function Empty({
  title = "No matching records",
  text = "Try adjusting your search or filters.",
  action,
}: {
  title?: string;
  text?: string;
  action?: ReactNode;
}) {
  return (
    <div className="empty">
      <FileSearch size={30} />
      <h3>{title}</h3>
      <p>{text}</p>
      {action}
    </div>
  );
}
export function Tabs({
  items,
  value,
  onChange,
}: {
  items: string[];
  value: string;
  onChange: (s: string) => void;
}) {
  return (
    <div className="tabs" role="tablist">
      {items.map((item) => (
        <button
          role="tab"
          aria-selected={item === value}
          key={item}
          className={cn(item === value && "active")}
          onClick={() => onChange(item)}
        >
          {item}
        </button>
      ))}
    </div>
  );
}
export function Field({
  label,
  children,
  error,
  required,
  help,
  className,
}: {
  label: string;
  children: ReactNode;
  error?: string;
  required?: boolean;
  help?: string;
  className?: string;
}) {
  return (
    <label className={cn("field", className)}>
      <span className="field-label">
        {label}
        {required && <span className="required">*</span>}
        {help && <Hint text={help} />}
      </span>
      {children}
      {error && (
        <span className="field-error" role="alert">
          {error}
        </span>
      )}
    </label>
  );
}
export function Select({
  value,
  onChange,
  options,
  placeholder = "All",
  disabled,
  label,
}: {
  value: string;
  onChange: (v: string) => void;
  options: (string | { value: string; label: string })[];
  placeholder?: string;
  disabled?: boolean;
  label?: string;
}) {
  return (
    <select
      className="input"
      value={value}
      onChange={(e) => onChange(e.target.value)}
      disabled={disabled}
      aria-label={label}
    >
      {placeholder && <option value="">{placeholder}</option>}
      {options.map((o) => {
        const v = typeof o === "string" ? o : o.value;
        return (
          <option key={v} value={v}>
            {typeof o === "string" ? o : o.label}
          </option>
        );
      })}
    </select>
  );
}
export function Modal({
  open,
  onClose,
  title,
  description,
  children,
  wide = false,
  side = false,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  children: ReactNode;
  wide?: boolean;
  side?: boolean;
}) {
  return (
    <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
      <DialogContent
        className={cn("ct-modal", wide && "wide", side && "side-panel")}
      >
        <div className="modal-heading">
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>
            {description || "Fictional demonstration workspace"}
          </DialogDescription>
        </div>
        {children}
      </DialogContent>
    </Dialog>
  );
}
export type ConfirmAction = () =>
  ActionResult | void | Promise<ActionResult | void>;

export type Confirmation = {
  title: string;
  description: string;
  confirmLabel: string;
  cancelLabel?: string;
  variant?: "standard" | "warning" | "destructive";
  icon?: LucideIcon;
  iconTone?: Confirmation["variant"];
  onConfirm: ConfirmAction;
  onCancel?: () => void;
  returnFocus?: HTMLElement | null;
};

const confirmationIcons = {
  standard: CheckCircle2,
  warning: CircleAlert,
  destructive: Trash2,
};

export function Confirm({
  title,
  description,
  confirmLabel,
  cancelLabel = "Cancel",
  variant = "standard",
  icon: Icon = confirmationIcons[variant],
  iconTone = variant,
  onConfirm,
  onCancel,
  onClose,
  returnFocus,
}: Confirmation & { onClose: () => void }) {
  const [processing, setProcessing] = useState(false);
  const [error, setError] = useState("");
  const running = useRef(false);
  const cancelButton = useRef<HTMLButtonElement>(null);
  const processingStatus = useRef<HTMLParagraphElement>(null);
  const cancel = useCallback(() => {
    if (running.current) return;
    onClose();
    onCancel?.();
  }, [onClose, onCancel]);
  useLayoutEffect(() => {
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.isComposing) return;
      // Handle Escape before Radix's document listeners for the underlying dialogs.
      event.preventDefault();
      event.stopPropagation();
      cancel();
    };
    window.addEventListener("keydown", handleEscape, true);
    return () => window.removeEventListener("keydown", handleEscape, true);
  }, [cancel]);
  const confirm = async () => {
    if (running.current) return;
    running.current = true;
    setError("");
    setProcessing(true);
    processingStatus.current?.focus();
    try {
      const result = await onConfirm();
      if (result && !result.ok) {
        setError(result.error);
        return;
      }
      onClose();
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "The action could not be completed. Try again.",
      );
    } finally {
      running.current = false;
      setProcessing(false);
    }
  };
  return (
    <Dialog open onOpenChange={(open) => !open && cancel()}>
      <DialogContent
        role="alertdialog"
        aria-modal="true"
        className="confirmation-dialog"
        overlayClassName="confirmation-overlay"
        showCloseButton={false}
        onInteractOutside={(event) => event.preventDefault()}
        onEscapeKeyDown={(event) => event.preventDefault()}
        onOpenAutoFocus={(event) => {
          event.preventDefault();
          cancelButton.current?.focus({ preventScroll: true });
        }}
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          if (returnFocus?.isConnected && returnFocus.getClientRects().length) {
            returnFocus.focus();
            if (document.activeElement === returnFocus) return;
          }
          const openDialogs = document.querySelectorAll<HTMLElement>(
            '[data-slot="dialog-content"][data-state="open"]',
          );
          (
            openDialogs[openDialogs.length - 1] ??
            document.querySelector<HTMLElement>("#main-content")
          )?.focus();
        }}
      >
        <div className="confirmation-heading">
          <span className="confirmation-icon" data-tone={iconTone}>
            <Icon size={20} aria-hidden="true" />
          </span>
          <div>
            <DialogTitle>{title}</DialogTitle>
            <DialogDescription>{description}</DialogDescription>
          </div>
        </div>
        {error && (
          <p className="confirmation-error" role="alert">
            {error}
          </p>
        )}
        <p
          className="sr-only"
          role="status"
          ref={processingStatus}
          tabIndex={-1}
        >
          {processing ? "Processing…" : ""}
        </p>
        <div className="confirmation-actions">
          <Button
            type="button"
            variant="outline"
            onClick={cancel}
            disabled={processing}
            ref={cancelButton}
          >
            {cancelLabel}
          </Button>
          <Button
            type="button"
            variant={
              variant === "destructive" ? "destructive-solid" : "default"
            }
            onClick={confirm}
            disabled={processing}
          >
            {processing && (
              <LoaderCircle
                aria-hidden="true"
                className="motion-safe:animate-spin"
              />
            )}
            {processing ? "Processing…" : confirmLabel}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

const ConfirmationContext = createContext<{
  requestConfirmation: (options: Confirmation) => void;
  isConfirming: () => boolean;
} | null>(null);

export function ConfirmationProvider({ children }: { children: ReactNode }) {
  const [pending, setPending] = useState<Confirmation | null>(null);
  const busy = useRef(false);
  const value = useMemo(
    () => ({
      requestConfirmation: (options: Confirmation) => {
        if (busy.current) return;
        busy.current = true;
        setPending({
          ...options,
          returnFocus:
            options.returnFocus ??
            (document.activeElement instanceof HTMLElement
              ? document.activeElement
              : null),
        });
      },
      isConfirming: () => busy.current,
    }),
    [],
  );
  const close = useCallback(() => {
    busy.current = false;
    setPending(null);
  }, []);
  return (
    <ConfirmationContext.Provider value={value}>
      {children}
      {pending && <Confirm {...pending} onClose={close} />}
    </ConfirmationContext.Provider>
  );
}

export function useConfirmation() {
  const context = useContext(ConfirmationContext);
  if (!context) throw new Error("ConfirmationProvider is required.");
  return context;
}

export function demoResetConfirmation(
  onConfirm: ConfirmAction,
  recovery = false,
): Confirmation {
  return {
    title: "Reset all demo data?",
    description:
      (recovery ? "You can download a backup first. " : "") +
      "This permanently replaces the demo data saved in this browser with a fresh fictional dataset.",
    icon: RotateCcw,
    variant: "destructive",
    confirmLabel: "Reset data",
    onConfirm,
  };
}
export function FloatingBulkActionBar({
  label,
  selectedCount,
  onClear,
  children,
}: {
  label: string;
  selectedCount: number;
  onClear: () => void;
  children: ReactNode;
}) {
  const visible = selectedCount > 0;
  return (
    <div
      className="floating-bulk-actions"
      data-visible={visible}
      inert={!visible}
    >
      <div className="floating-bulk-card" role="group" aria-label={label}>
        <div className="floating-bulk-selection">
          <span className="floating-bulk-count" role="status">
            {selectedCount} selected
          </span>
          <IconBtn label="Clear selection" onClick={onClear}>
            <X size={16} />
          </IconBtn>
        </div>
        <div className="floating-bulk-controls">{children}</div>
      </div>
    </div>
  );
}
export interface Col<T> {
  key: string;
  label: string;
  value?: (row: T) => string | number;
  render?: (row: T) => ReactNode;
  hidden?: boolean;
}
export function DataTable<T extends { id: string }>({
  data,
  columns,
  onRow,
  selectable = false,
  selectionScopeKey,
  renderSelectionActions,
  searchPlaceholder = "Search records…",
  pageSize = 10,
  toolbar,
  exportRowsRef,
  controlledSearch,
  renderLayout,
}: {
  data: T[];
  columns: Col<T>[];
  onRow?: (row: T) => void;
  selectable?: boolean;
  selectionScopeKey?: string;
  renderSelectionActions?: (selection: {
    selectedIds: string[];
    clearSelection: () => void;
  }) => ReactNode;
  searchPlaceholder?: string;
  pageSize?: number;
  toolbar?: ReactNode;
  exportRowsRef?: RefObject<(() => T[]) | null>;
  controlledSearch?: { value: string; onChange: (value: string) => void };
  renderLayout?: (parts: {
    searchField: ReactNode;
    columnSettings: ReactNode;
    tableBody: ReactNode;
    matchedRows: T[];
  }) => ReactNode;
}) {
  const [internalSearch, setInternalSearch] = useState("");
  const search = controlledSearch?.value ?? internalSearch;
  const [sorting, setSorting] = useState<SortingState>([]);
  const [visibility, setVisibility] = useState<VisibilityState>(() =>
    Object.fromEntries(
      columns.filter((c) => c.hidden).map((c) => [c.key, false]),
    ),
  );
  const [selection, setSelection] = useState<RowSelectionState>({});
  const [previousSelectionScopeKey, setPreviousSelectionScopeKey] =
    useState(selectionScopeKey);
  const defs = useMemo<ColumnDef<T>[]>(
    () => [
      ...(selectable
        ? [
            {
              id: "select",
              header: ({
                table,
              }: {
                table: ReturnType<typeof useReactTable<T>>;
              }) => (
                <input
                  type="checkbox"
                  aria-label="Select all visible rows"
                  checked={table.getIsAllPageRowsSelected()}
                  onChange={table.getToggleAllPageRowsSelectedHandler()}
                  ref={(input) => {
                    if (input)
                      input.indeterminate = table.getIsSomePageRowsSelected();
                  }}
                />
              ),
              cell: ({
                row,
              }: {
                row: {
                  id: string;
                  getIsSelected: () => boolean;
                  getToggleSelectedHandler: () => (e: unknown) => void;
                };
              }) => (
                <input
                  type="checkbox"
                  aria-label={"Select " + row.id}
                  checked={row.getIsSelected()}
                  onChange={row.getToggleSelectedHandler()}
                />
              ),
              enableSorting: false,
              enableHiding: false,
            } as ColumnDef<T>,
          ]
        : []),
      ...columns.map((c) => ({
        id: c.key,
        accessorFn: (row: T) =>
          c.value
            ? c.value(row)
            : String((row as Record<string, unknown>)[c.key] ?? ""),
        header: c.label,
        enableSorting: c.key !== "actions",
        enableHiding: c.key !== "actions",
        cell: ({ row }: { row: { original: T } }) =>
          c.render
            ? c.render(row.original)
            : String(
                c.value
                  ? c.value(row.original)
                  : ((row.original as Record<string, unknown>)[c.key] ?? ""),
              ),
      })),
    ],
    [columns, selectable],
  );
  // TanStack manages its own row model; this component intentionally stays outside React Compiler memoization.
  // eslint-disable-next-line react-hooks/incompatible-library
  const table = useReactTable({
    data,
    columns: defs,
    state: {
      globalFilter: search,
      sorting,
      columnVisibility: visibility,
      rowSelection: selection,
    },
    onSortingChange: setSorting,
    onColumnVisibilityChange: setVisibility,
    enableRowSelection: selectable,
    onRowSelectionChange: setSelection,
    getRowId: (row) => row.id,
    getCoreRowModel: getCoreRowModel(),
    getFilteredRowModel: getFilteredRowModel(),
    getSortedRowModel: getSortedRowModel(),
    getPaginationRowModel: getPaginationRowModel(),
    initialState: { pagination: { pageSize } },
    autoResetPageIndex: true,
  });
  const selectionSize = Object.keys(selection).length;
  const selectedIds =
    selectable && selectionSize > 0
      ? table.getFilteredSelectedRowModel().flatRows.map((row) => row.id)
      : [];
  if (previousSelectionScopeKey !== selectionScopeKey) {
    setPreviousSelectionScopeKey(selectionScopeKey);
    if (selectionSize > 0) setSelection({});
  } else if (selectedIds.length !== selectionSize) {
    // A refreshed result set can invalidate a selection even with the same filters.
    setSelection({});
  }
  const updateSearch = (value: string) => {
    if (controlledSearch) controlledSearch.onChange(value);
    else setInternalSearch(value);
    if (selectionSize > 0) setSelection({});
  };
  useEffect(() => {
    if (exportRowsRef)
      exportRowsRef.current = () =>
        table.getSortedRowModel().rows.map((row) => row.original);
    return () => {
      if (exportRowsRef) exportRowsRef.current = null;
    };
  }, [exportRowsRef, table]);
  const searchField = (
    <label className="search-field">
      <Search size={15} aria-hidden="true" />
      <input
        aria-label={searchPlaceholder}
        placeholder={searchPlaceholder}
        value={search}
        onChange={(e) => updateSearch(e.target.value)}
      />
      {search && (
        <button
          type="button"
          aria-label="Clear search"
          onClick={() => updateSearch("")}
        >
          <X size={13} aria-hidden="true" />
        </button>
      )}
    </label>
  );
  const columnTrigger = (
    <DropdownMenuTrigger asChild>
      <Btn aria-label={renderLayout ? "Columns" : undefined}>
        <Columns3 size={14} aria-hidden="true" />
        <span className="hide-mobile">Columns</span>
      </Btn>
    </DropdownMenuTrigger>
  );
  const columnSettings = (
    <DropdownMenu>
      {renderLayout ? (
        <ControlTooltip label="Column visibility">
          {columnTrigger}
        </ControlTooltip>
      ) : (
        columnTrigger
      )}
      <DropdownMenuContent align="end">
        {table
          .getAllLeafColumns()
          .filter((c) => c.getCanHide())
          .map((c) => (
            <DropdownMenuCheckboxItem
              key={c.id}
              checked={c.getIsVisible()}
              onCheckedChange={(v) => c.toggleVisibility(v)}
            >
              {columns.find((x) => x.key === c.id)?.label || c.id}
            </DropdownMenuCheckboxItem>
          ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
  const tableBody = (
    <>
      <div className="table-scroll">
        <table>
          <thead>
            {table.getHeaderGroups().map((g) => (
              <tr key={g.id}>
                {g.headers.map((h) => (
                  <th key={h.id}>
                    {h.isPlaceholder ? null : h.column.getCanSort() ? (
                      <button onClick={h.column.getToggleSortingHandler()}>
                        {flexRender(h.column.columnDef.header, h.getContext())}
                        <ArrowUpDown size={11} />
                        {h.column.getIsSorted() === "asc"
                          ? " ↑"
                          : h.column.getIsSorted() === "desc"
                            ? " ↓"
                            : ""}
                      </button>
                    ) : (
                      flexRender(h.column.columnDef.header, h.getContext())
                    )}
                  </th>
                ))}
              </tr>
            ))}
          </thead>
          <tbody>
            {table.getRowModel().rows.map((row) => (
              <tr
                key={row.id}
                className={cn(
                  onRow && "interactive-row",
                  row.getIsSelected() && "selected",
                )}
                tabIndex={onRow ? 0 : undefined}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && e.target === e.currentTarget)
                    onRow?.(row.original);
                }}
                onClick={(e) => {
                  if (
                    !(e.target as HTMLElement).closest("button,input,a,select")
                  )
                    onRow?.(row.original);
                }}
              >
                {row.getVisibleCells().map((cell) => (
                  <td key={cell.id}>
                    {flexRender(cell.column.columnDef.cell, cell.getContext())}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
        {!table.getRowModel().rows.length && <Empty />}
      </div>
      <div className="table-footer">
        <span>
          {!renderSelectionActions && selectedIds.length > 0
            ? selectedIds.length + " selected"
            : "Showing " +
              table.getRowModel().rows.length +
              " of " +
              table.getFilteredRowModel().rows.length}
        </span>
        <div className="row">
          <label className="page-size">
            Rows{" "}
            <select
              value={table.getState().pagination.pageSize}
              onChange={(e) => table.setPageSize(Number(e.target.value))}
            >
              {[10, 20, 50].map((n) => (
                <option key={n}>{n}</option>
              ))}
            </select>
          </label>
          {table.getFilteredRowModel().rows.length >
            table.getState().pagination.pageSize && (
            <>
              <IconBtn
                label="Previous page"
                disabled={!table.getCanPreviousPage()}
                onClick={() => table.previousPage()}
              >
                <ChevronLeft size={15} />
              </IconBtn>
              <span>
                {table.getState().pagination.pageIndex + 1} /{" "}
                {table.getPageCount()}
              </span>
              <IconBtn
                label="Next page"
                disabled={!table.getCanNextPage()}
                onClick={() => table.nextPage()}
              >
                <ChevronRight size={15} />
              </IconBtn>
            </>
          )}
        </div>
      </div>
      {selectable &&
        renderSelectionActions?.({
          selectedIds,
          clearSelection: () => table.resetRowSelection(true),
        })}
    </>
  );
  if (renderLayout) {
    return (
      <div className="data-table">
        {renderLayout({
          searchField,
          columnSettings,
          tableBody,
          matchedRows: table
            .getSortedRowModel()
            .rows.map((row) => row.original),
        })}
      </div>
    );
  }
  return (
    <div className="data-table">
      <div className="table-toolbar">
        {searchField}
        <div className="toolbar-right">
          {toolbar}
          <span className="record-count">
            {table.getFilteredRowModel().rows.length} records
          </span>
          {columnSettings}
        </div>
      </div>
      {tableBody}
    </div>
  );
}
export function Progress({
  value,
  tone = "blue",
}: {
  value: number;
  tone?: string;
}) {
  return (
    <div
      className="progress"
      role="meter"
      aria-valuenow={Math.round(value)}
      aria-valuemin={0}
      aria-valuemax={Math.max(100, Math.round(value))}
    >
      <span
        className={tone}
        style={{ width: Math.max(0, Math.min(100, value)) + "%" }}
      />
    </div>
  );
}
export function SavedMark() {
  return (
    <span className="saved-mark">
      <Check size={12} /> Local demo saved
    </span>
  );
}

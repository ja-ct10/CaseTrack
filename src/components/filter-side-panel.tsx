"use client";

import {
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
  type RefObject,
} from "react";
import { Search, X } from "lucide-react";
import { Btn, ControlTooltip } from "./shared";
import { Sheet, SheetContent, SheetTitle } from "./ui/sheet";

const desktop = "(min-width: 900px)";
function subscribeToLayout(listener: () => void) {
  const media = window.matchMedia(desktop);
  media.addEventListener("change", listener);
  return () => media.removeEventListener("change", listener);
}
const isDesktop = () => window.matchMedia(desktop).matches;

export function FilterSidePanel({
  id,
  open,
  onClose,
  triggerRef,
  matchCount,
  onClear,
  children,
}: {
  id: string;
  open: boolean;
  onClose: () => void;
  triggerRef: RefObject<HTMLButtonElement | null>;
  matchCount: number;
  onClear: () => void;
  children: (query: string) => ReactNode;
}) {
  const wide = useSyncExternalStore(subscribeToLayout, isDesktop, () => false);
  const [query, setQuery] = useState("");
  const sheetHeading = useRef<HTMLHeadingElement>(null);
  if (wide && !open) return null;

  const headingId = id + "-heading";
  const close = () => {
    onClose();
    if (wide) triggerRef.current?.focus();
  };
  const content = (
    <>
      <header className="filter-panel-header">
        {wide ? (
          <h2 id={headingId}>Filter by</h2>
        ) : (
          <SheetTitle ref={sheetHeading} tabIndex={-1}>
            Filter by
          </SheetTitle>
        )}
        <ControlTooltip label="Close filters">
          <Btn
            className="cases-icon-button"
            variant="ghost"
            aria-label="Close filters"
            onClick={close}
          >
            <X aria-hidden="true" />
          </Btn>
        </ControlTooltip>
      </header>
      <label className="search-field filter-panel-search">
        <Search size={15} aria-hidden="true" />
        <input
          aria-label="Search filters"
          placeholder="Search filters..."
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
      </label>
      <div className="filter-panel-options">
        {children(query.trim().toLowerCase())}
      </div>
      <footer className="filter-panel-footer">
        <span role="status">
          {matchCount} matching {matchCount === 1 ? "case" : "cases"}
        </span>
        <Btn
          className="filter-panel-clear"
          variant="ghost"
          onClick={() => {
            setQuery("");
            onClear();
          }}
        >
          Clear filters
        </Btn>
      </footer>
    </>
  );

  return wide ? (
    <aside
      id={id}
      aria-labelledby={headingId}
      className="filter-side-panel filter-side-panel-inline"
      onKeyDown={(event) => {
        if (event.key === "Escape") close();
      }}
    >
      {content}
    </aside>
  ) : (
    <Sheet
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
    >
      <SheetContent
        id={id}
        side="left"
        showCloseButton={false}
        aria-describedby={undefined}
        className="filter-side-panel filter-side-panel-sheet"
        onOpenAutoFocus={(event) => {
          if (sheetHeading.current) {
            event.preventDefault();
            sheetHeading.current.focus();
          }
        }}
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          triggerRef.current?.focus();
        }}
      >
        {content}
      </SheetContent>
    </Sheet>
  );
}

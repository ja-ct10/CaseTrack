"use client";

import { ChevronDown } from "lucide-react";
import {
  PRIORITIES,
  STATUSES,
  type AppState,
  type CaseFilterField,
  type CaseFilterSelections,
  type DateRange,
  type ReceivedDatePreset,
} from "@/lib/types";
import { validRange } from "@/lib/dates";
import { Field, Select } from "./shared";

const DATE_OPTIONS: { value: ReceivedDatePreset; label: string }[] = [
  { value: "any", label: "Any date" },
  { value: "today", label: "Today" },
  { value: "yesterday", label: "Yesterday" },
  { value: "week", label: "This week" },
  { value: "month", label: "This month" },
  { value: "year", label: "This year" },
  { value: "custom", label: "Custom date range" },
];
const DATE_LABEL = "Case received date";

type Option = { value: string; label: string };
type Group = { field: CaseFilterField; label: string; options: Option[] };
const toOptions = (values: readonly string[]) =>
  values.map((value) => ({ value, label: value }));

export type CasePanelFilters = {
  selections: CaseFilterSelections;
  date: ReceivedDatePreset;
  custom: DateRange;
};
export const EMPTY_CASE_PANEL_FILTERS: CasePanelFilters = {
  selections: {},
  date: "any",
  custom: { from: "", to: "" },
};

export function CaseFilterOptions({
  state,
  filters,
  onChange,
  query,
}: {
  state: AppState;
  filters: CasePanelFilters;
  onChange: (filters: CasePanelFilters) => void;
  query: string;
}) {
  const groups: Group[] = [
    { field: "status", label: "Status", options: toOptions(STATUSES) },
    { field: "priority", label: "Priority", options: toOptions(PRIORITIES) },
    {
      field: "category",
      label: "Category",
      options: toOptions(state.categories),
    },
    {
      field: "departmentId",
      label: "Department",
      options: state.departments.map(({ id, name }) => ({
        value: id,
        label: name,
      })),
    },
    {
      field: "agentId",
      label: "Assigned agent",
      options: state.employees
        .filter((employee) => employee.role === "CCR Agent")
        .map(({ id, name }) => ({ value: id, label: name })),
    },
  ];
  const matches = (label: string) => label.toLowerCase().includes(query);
  const showDate =
    matches(DATE_LABEL) || DATE_OPTIONS.some((option) => matches(option.label));
  const visibleGroups = groups
    .map((group) =>
      matches(group.label)
        ? group
        : {
            ...group,
            options: group.options.filter((option) => matches(option.label)),
          },
    )
    .filter((group) => group.options.length > 0);

  return (
    <>
      {showDate && (
        <section className="filter-panel-date">
          <Field label={DATE_LABEL}>
            <Select
              value={filters.date}
              options={DATE_OPTIONS}
              placeholder=""
              onChange={(date) =>
                onChange({ ...filters, date: date as ReceivedDatePreset })
              }
            />
          </Field>
          {filters.date === "custom" && (
            <div className="filter-date-range">
              <Field label="Received from">
                <input
                  className="input"
                  type="date"
                  value={filters.custom.from}
                  onChange={(event) =>
                    onChange({
                      ...filters,
                      custom: { ...filters.custom, from: event.target.value },
                    })
                  }
                />
              </Field>
              <Field
                label="Received through"
                error={
                  filters.custom.from &&
                  filters.custom.to &&
                  !validRange(filters.custom.from, filters.custom.to)
                    ? "Choose an end date on or after the start date."
                    : undefined
                }
              >
                <input
                  className="input"
                  type="date"
                  value={filters.custom.to}
                  onChange={(event) =>
                    onChange({
                      ...filters,
                      custom: { ...filters.custom, to: event.target.value },
                    })
                  }
                />
              </Field>
            </div>
          )}
        </section>
      )}
      {visibleGroups.length > 0 && (
        <section aria-label="Filter by fields" className="filter-panel-fields">
          <h3>Filter by fields</h3>
          {visibleGroups.map(({ field, label, options }) => {
            const selected = filters.selections[field] ?? [];
            return (
              <details
                key={field + query}
                open={Boolean(query) || field === "status"}
              >
                <summary>
                  {label}
                  <ChevronDown size={13} aria-hidden="true" />
                </summary>
                <div className="filter-checkboxes">
                  {options.map((option) => (
                    <label key={option.value}>
                      <input
                        type="checkbox"
                        checked={selected.includes(option.value)}
                        onChange={(event) =>
                          onChange({
                            ...filters,
                            selections: {
                              ...filters.selections,
                              [field]: event.target.checked
                                ? [...selected, option.value]
                                : selected.filter(
                                    (value) => value !== option.value,
                                  ),
                            },
                          })
                        }
                      />
                      {option.label}
                    </label>
                  ))}
                </div>
              </details>
            );
          })}
        </section>
      )}
      {!showDate && !visibleGroups.length && (
        <p className="filter-panel-empty">No filters found.</p>
      )}
    </>
  );
}

import {
  CASE_FILTER_FIELDS,
  type CaseFilterSelections,
  type Filters,
} from "./types";
import { validRange } from "./dates";

type Query = { get: (name: string) => string | null };

export function readFilters(query: Query): Filters {
  const from = query.get("from") || "",
    to = query.get("to") || "";
  const valid = validRange(from, to);
  return {
    from: valid ? from : "",
    to: valid ? to : "",
    departmentId: query.get("department") || "",
    agentId: query.get("agent") || "",
    category: query.get("category") || "",
    status: query.get("status") || "",
    priority: query.get("priority") || "",
  };
}

export function readCasesQuery(query: Query) {
  const filters = readFilters(query);
  const selections: CaseFilterSelections = {};
  for (const field of CASE_FILTER_FIELDS) {
    const value = filters[field];
    if (value) selections[field] = [value];
  }
  return {
    from: filters.from,
    to: filters.to,
    bucket: query.get("bucket") || "",
    selections,
  };
}

export function moduleLink(
  module: string,
  filters: Partial<Filters> = {},
  extra: Record<string, string> = {},
) {
  const query = new URLSearchParams();
  const values = {
    from: filters.from,
    to: filters.to,
    department: filters.departmentId,
    agent: filters.agentId,
    category: filters.category,
    status: filters.status,
    priority: filters.priority,
    ...extra,
  };
  Object.entries(values).forEach(([key, value]) => {
    if (value) query.set(key, value);
  });
  return "/" + module + (query.size ? "?" + query.toString() : "");
}

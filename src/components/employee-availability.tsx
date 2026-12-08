"use client";
import { useState } from "react";
import { useData } from "@/lib/store";
import { Btn, Field, Select } from "./shared";
import { useUnsavedDraft } from "./workflow-builder/workflow-navigation";
export function EmployeeAvailability({
  employee,
}: {
  employee: import("@/lib/types").Employee;
}) {
  const { commit } = useData();
  const [v, setV] = useState({
    availability: employee.availability,
    capacity: employee.capacity,
    schedule: employee.schedule,
  });
  const { clearDraft } = useUnsavedDraft(
    v.availability !== employee.availability ||
      v.capacity !== employee.capacity ||
      v.schedule !== employee.schedule,
    `availability for ${employee.name}`,
    undefined,
    "availability",
  );
  return (
    <form
      className="form-stack"
      onSubmit={(e) => {
        e.preventDefault();
        if (commit({ type: "employee.update", id: employee.id, patch: v }).ok)
          clearDraft();
      }}
    >
      <Field label="Update availability">
        <Select
          value={v.availability}
          onChange={(availability) =>
            setV({ ...v, availability: availability as typeof v.availability })
          }
          options={["Available", "Busy", "On Leave"]}
          placeholder=""
        />
      </Field>
      <Field label="Daily case capacity">
        <input
          className="input"
          type="number"
          min={1}
          value={v.capacity}
          onChange={(e) => setV({ ...v, capacity: Number(e.target.value) })}
        />
      </Field>
      <Field label="Availability schedule">
        <input
          className="input"
          value={v.schedule}
          placeholder="e.g. Monday–Friday, 8 AM–5 PM"
          onChange={(e) => setV({ ...v, schedule: e.target.value })}
        />
      </Field>
      <Btn type="submit" variant="primary">
        Save availability
      </Btn>
    </form>
  );
}

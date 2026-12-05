"use client";
import { useState } from "react";
import { useData } from "@/lib/store";
import { Btn, Field, Select } from "./shared";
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
  return (
    <form
      className="form-stack"
      onSubmit={(e) => {
        e.preventDefault();
        commit({ type: "employee.update", id: employee.id, patch: v });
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

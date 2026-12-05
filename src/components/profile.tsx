"use client";
import { useState } from "react";
import { useData } from "@/lib/store";
import { currentUser, departmentName } from "@/lib/selectors";
import { Avatar, Btn, Field } from "./shared";

export function Profile() {
  const { state: s, commit } = useData();
  const user = currentUser(s);
  const [name, setName] = useState(user.name);
  const [email, setEmail] = useState(user.email);
  return (
    <form
      className="form-stack"
      onSubmit={(e) => {
        e.preventDefault();
        commit({ type: "profile.update", name, email });
      }}
    >
      <div className="row">
        <Avatar name={user.name} size="lg" />
        <div>
          <h2>{user.name}</h2>
          <p className="muted">
            {user.role} · {departmentName(s, user.departmentId)}
          </p>
        </div>
      </div>
      <Field label="Full name" required>
        <input
          className="input"
          value={name}
          placeholder="Enter full name"
          onChange={(e) => setName(e.target.value)}
          required
        />
      </Field>
      <Field label="Email" required>
        <input
          className="input"
          type="email"
          value={email}
          placeholder="name@example.com"
          onChange={(e) => setEmail(e.target.value)}
          required
        />
      </Field>
      <p className="muted">{user.schedule} · Asia/Manila</p>
      <Btn variant="primary" type="submit">
        Save profile
      </Btn>
    </form>
  );
}

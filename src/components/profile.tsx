"use client";
import { useState, type ReactNode } from "react";
import { useData } from "@/lib/store";
import { currentUser, departmentName } from "@/lib/selectors";
import { Avatar, Btn, Field, Modal } from "./shared";
import { useUnsavedDraft } from "./workflow-builder/workflow-navigation";

export function Profile({
  onClose,
  children,
}: {
  onClose?: () => void;
  children?: ReactNode;
}) {
  const { state: s, commit } = useData();
  const user = currentUser(s);
  const [name, setName] = useState(user.name);
  const [email, setEmail] = useState(user.email);
  const { dismiss, clearDraft } = useUnsavedDraft(
    name !== user.name || email !== user.email,
    "your profile",
    () => {
      setName(user.name);
      setEmail(user.email);
    },
    "profile",
  );
  const form = (
    <form
      className="form-stack"
      onSubmit={(e) => {
        e.preventDefault();
        if (commit({ type: "profile.update", name, email }).ok) {
          clearDraft();
          setName(name.trim());
          setEmail(email.trim());
        }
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
  if (!onClose) return form;
  return (
    <Modal
      open
      onClose={() => dismiss(onClose)}
      title="Your demo profile"
      description="Use the role switcher to experience other employee perspectives."
    >
      {form}
      {children}
    </Modal>
  );
}

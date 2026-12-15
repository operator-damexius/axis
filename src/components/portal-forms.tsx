"use client";

import { useActionState, useState } from "react";
import {
  changeMemberAccess,
  createAssignment,
  deleteAssignment,
  savePerk,
  updateAssignment,
  type ActionState,
} from "@/app/actions";

function Feedback({ state }: { state: ActionState }) {
  if (!state) return null;
  return (
    <p
      className={`form-message ${state.status === "error" ? "form-message-error" : "form-message-success"}`}
      role="status"
    >
      {state.message}
    </p>
  );
}

function AssignmentForm({
  action,
  members,
  assignment,
}: {
  action: (
    state: ActionState,
    formData: FormData,
  ) => Promise<ActionState>;
  members: { id: string; name: string; username: string | null }[];
  assignment?: {
    id: string;
    assignedTo: string;
    title: string;
    description: string;
    startTime: Date;
    endTime: Date;
    status: "pending" | "in_progress" | "completed";
  };
}) {
  const [state, formAction, pending] = useActionState(action, null);
  const [dateError, setDateError] = useState("");

  function toLocalInput(date?: Date) {
    if (!date) return "";
    const local = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
    return local.toISOString().slice(0, 16);
  }

  function prepareDateTimes(event: React.FormEvent<HTMLFormElement>) {
    setDateError("");
    const form = event.currentTarget;
    const startLocal = form.elements.namedItem("startTimeLocal");
    const endLocal = form.elements.namedItem("endTimeLocal");
    const startUtc = form.elements.namedItem("startTime");
    const endUtc = form.elements.namedItem("endTime");
    if (
      !(startLocal instanceof HTMLInputElement) ||
      !(endLocal instanceof HTMLInputElement) ||
      !(startUtc instanceof HTMLInputElement) ||
      !(endUtc instanceof HTMLInputElement)
    ) {
      setDateError("The schedule fields could not be read. Reload and try again.");
      event.preventDefault();
      return;
    }

    const start = new Date(startLocal.value);
    const end = new Date(endLocal.value);
    if (
      !startLocal.value ||
      !endLocal.value ||
      Number.isNaN(start.getTime()) ||
      Number.isNaN(end.getTime()) ||
      end <= start
    ) {
      setDateError("Choose valid times, with the end after the start.");
      event.preventDefault();
      return;
    }
    startUtc.value = start.toISOString();
    endUtc.value = end.toISOString();
  }

  return (
    <form action={formAction} className="form-stack" onSubmit={prepareDateTimes}>
      {assignment ? <input type="hidden" name="id" value={assignment.id} /> : null}
      <input type="hidden" name="startTime" />
      <input type="hidden" name="endTime" />
      <label>
        Assignee
        <select name="assignedTo" defaultValue={assignment?.assignedTo} required>
          <option value="">Choose a member</option>
          {members.map((member) => (
            <option value={member.id} key={member.id}>
              {member.username ? `@${member.username}` : member.name}
            </option>
          ))}
        </select>
      </label>
      <label>
        Assignment
        <input
          name="title"
          defaultValue={assignment?.title}
          maxLength={160}
          required
        />
      </label>
      <label>
        Details
        <textarea
          name="description"
          defaultValue={assignment?.description}
          rows={2}
          maxLength={4000}
        />
      </label>
      <div className="form-row">
        <label>
          Starts
          <input
            name="startTimeLocal"
            type="datetime-local"
            defaultValue={toLocalInput(assignment?.startTime)}
            required
          />
        </label>
        <label>
          Ends
          <input
            name="endTimeLocal"
            type="datetime-local"
            defaultValue={toLocalInput(assignment?.endTime)}
            required
          />
        </label>
      </div>
      <label>
        Status
        <select name="status" defaultValue={assignment?.status ?? "pending"}>
          <option value="pending">Pending</option>
          <option value="in_progress">In progress</option>
          <option value="completed">Completed</option>
        </select>
      </label>
      {dateError ? <p className="form-message form-message-error" role="alert">{dateError}</p> : null}
      <button className="button button-primary" disabled={pending}>
        {pending ? "Saving…" : assignment ? "Save assignment" : "Create assignment"}
      </button>
      <Feedback state={state} />
    </form>
  );
}

export function CreateAssignmentForm({
  members,
}: {
  members: { id: string; name: string; username: string | null }[];
}) {
  return <AssignmentForm action={createAssignment} members={members} />;
}

export function EditAssignmentForm({
  members,
  assignment,
}: {
  members: { id: string; name: string; username: string | null }[];
  assignment: NonNullable<Parameters<typeof AssignmentForm>[0]["assignment"]>;
}) {
  return (
    <details className="admin-details">
      <summary>Edit assignment</summary>
      <AssignmentForm
        action={updateAssignment}
        assignment={assignment}
        members={members}
      />
    </details>
  );
}

export function DeleteAssignmentForm({ id }: { id: string }) {
  const [state, formAction, pending] = useActionState(deleteAssignment, null);
  return (
    <form action={formAction} className="inline-form">
      <input type="hidden" name="id" value={id} />
      <button className="text-button text-button-danger" disabled={pending}>
        {pending ? "Deleting…" : "Delete"}
      </button>
      <Feedback state={state} />
    </form>
  );
}

export function PerkForm({
  perk,
}: {
  perk?: {
    id: string;
    title: string;
    description: string;
    redeemCodeOrUrl: string;
    minRole: "member" | "admin" | "owner";
    isActive: boolean;
  };
}) {
  const [state, formAction, pending] = useActionState(savePerk, null);
  return (
    <form action={formAction} className="form-stack">
      {perk ? <input type="hidden" name="id" value={perk.id} /> : null}
      <label>
        Perk title
        <input name="title" defaultValue={perk?.title} maxLength={140} required />
      </label>
      <label>
        Description
        <textarea
          name="description"
          defaultValue={perk?.description}
          rows={2}
          maxLength={2000}
          required
        />
      </label>
      <label>
        Redeem code or URL
        <input
          name="redeemCodeOrUrl"
          defaultValue={perk?.redeemCodeOrUrl}
          maxLength={1000}
          required
        />
      </label>
      <label>
        Minimum access
        <select name="minRole" defaultValue={perk?.minRole ?? "member"}>
          <option value="member">Member</option>
          <option value="admin">Admin</option>
          <option value="owner">Owner</option>
        </select>
      </label>
      <label className="check-label">
        <input name="isActive" type="checkbox" defaultChecked={perk?.isActive ?? true} />
        Active in the vault
      </label>
      <button className="button button-primary" disabled={pending}>
        {pending ? "Saving…" : perk ? "Save changes" : "Add perk"}
      </button>
      <Feedback state={state} />
    </form>
  );
}

export function ChangeMemberAccessForm({ targetId }: { targetId: string }) {
  const [state, formAction, pending] = useActionState(changeMemberAccess, null);
  return (
    <form action={formAction} className="inline-form">
      <input type="hidden" name="targetId" value={targetId} />
      <select aria-label="Access change" name="change" defaultValue="make-member">
        <option value="make-member">Set member</option>
        <option value="make-admin">Make admin</option>
        <option value="make-owner">Make owner</option>
      </select>
      <button className="button button-small button-outline" disabled={pending}>
        {pending ? "Saving…" : "Apply"}
      </button>
      <Feedback state={state} />
    </form>
  );
}

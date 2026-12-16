"use client";

import { useActionState, useState } from "react";
import { deletePersonalEvent, savePersonalEvent } from "./actions";
import type { ActionState } from "@/app/actions";

type Event = { id: string; title: string; startTime: Date; endTime: Date };

function Feedback({ state }: { state: ActionState }) {
  return state ? (
    <p className={`form-message form-message-${state.status}`} role="status">{state.message}</p>
  ) : null;
}

export function EventForm({ actorId, event }: { actorId: string; event?: Event }) {
  const [title, setTitle] = useState(event?.title ?? "");
  const [startTime, setStartTime] = useState(event?.startTime.toISOString().slice(0, 16) ?? "");
  const [endTime, setEndTime] = useState(event?.endTime.toISOString().slice(0, 16) ?? "");
  const [state, action, pending] = useActionState(async (previous: ActionState, data: FormData) => {
    const result = await savePersonalEvent(previous, data);
    if (result?.status === "success" && !event) {
      setTitle("");
      setStartTime("");
      setEndTime("");
    }
    return result;
  }, null);

  return (
    <form action={action} className="form-stack">
      <input type="hidden" name="actor" value={actorId} />
      {event && <input type="hidden" name="id" value={event.id} />}
      <label>Event title
        <input name="title" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={160} required />
      </label>
      <div className="form-row">
        <label>Starts (UTC)
          <input name="startTime" type="datetime-local" value={startTime} onChange={(e) => setStartTime(e.target.value)} required />
        </label>
        <label>Ends (UTC)
          <input name="endTime" type="datetime-local" value={endTime} onChange={(e) => setEndTime(e.target.value)} required />
        </label>
      </div>
      <button className="button button-primary" disabled={pending}>{pending ? "Saving…" : event ? "Save changes" : "Add event"}</button>
      <Feedback state={state} />
    </form>
  );
}

export function DeleteEventForm({ actorId, id }: { actorId: string; id: string }) {
  const [state, action, pending] = useActionState(deletePersonalEvent, null);
  return (
    <form action={action}>
      <input type="hidden" name="actor" value={actorId} />
      <input type="hidden" name="id" value={id} />
      <button className="text-button text-button-danger" disabled={pending}>Confirm delete</button>
      <Feedback state={state} />
    </form>
  );
}

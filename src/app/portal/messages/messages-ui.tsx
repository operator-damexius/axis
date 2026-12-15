"use client";

import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { useFormStatus } from "react-dom";
import { sendMessage, startGroup } from "./actions";
import type { ChatMember } from "@/lib/chat-store";

export function PendingButton({
  children,
  pendingLabel,
  sendIcon = false,
}: {
  children: ReactNode;
  pendingLabel: string;
  sendIcon?: boolean;
}) {
  const { pending } = useFormStatus();
  return (
    <button className="button button-primary messages-submit" disabled={pending} type="submit">
      <span>{pending ? pendingLabel : children}</span>
      {sendIcon && !pending && (
        <svg aria-hidden="true" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <path d="m22 2-7 20-4-9-9-4Z" />
          <path d="M22 2 11 13" />
        </svg>
      )}
    </button>
  );
}

export function MessageHistory({
  conversationId,
  latestMessageId,
  children,
}: {
  conversationId: string;
  latestMessageId?: string;
  children: ReactNode;
}) {
  const container = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const element = container.current;
    if (element) element.scrollTop = element.scrollHeight;
  }, [conversationId, latestMessageId]);

  return <div className="messages-history" ref={container}>{children}</div>;
}

export function GroupForm({ actorId, members }: { actorId: string; members: ChatMember[] }) {
  const [error, setError] = useState("");

  function validate(event: FormEvent<HTMLFormElement>) {
    const count = new FormData(event.currentTarget).getAll("members").length;
    if (count < 1 || count > 25) {
      event.preventDefault();
      setError(count < 1 ? "Choose at least one other member." : "Choose no more than 25 members.");
      return;
    }

    setError("");
  }

  return (
    <form action={startGroup} onSubmit={validate}>
      <input type="hidden" name="actor" value={actorId} />
      <label htmlFor="group-title">Group name</label>
      <input id="group-title" name="title" maxLength={120} required placeholder="Name your group" />
      <fieldset aria-describedby={error ? "group-member-help group-member-error" : "group-member-help"}>
        <legend>Choose members</legend>
        <p id="group-member-help" className="messages-hint">Select up to 25 people from the current results.</p>
        {members.map((member) => (
          <label className="messages-checkbox" key={member.id}>
            <input type="checkbox" name="members" value={member.id} onChange={() => setError("")} />
            {member.name}
          </label>
        ))}
      </fieldset>
      {error && <p id="group-member-error" className="messages-error" role="alert">{error}</p>}
      <PendingButton pendingLabel="Creating group...">Create group</PendingButton>
    </form>
  );
}

export function MessageComposer({ actorId, conversationId }: { actorId: string; conversationId: string }) {
  const [error, setError] = useState("");

  function validate(event: FormEvent<HTMLFormElement>) {
    const body = new FormData(event.currentTarget).get("body");
    if (typeof body !== "string" || !body.trim()) {
      event.preventDefault();
      setError("Write a message before sending.");
      return;
    }
    setError("");
  }

  return (
    <form action={sendMessage} className="messages-composer" onSubmit={validate}>
      <input type="hidden" name="actor" value={actorId} />
      <input type="hidden" name="conversation" value={conversationId} />
      <label htmlFor="message-body">Your message</label>
      <textarea
        id="message-body"
        name="body"
        maxLength={8000}
        rows={2}
        placeholder="Write a message..."
        required
        aria-invalid={Boolean(error)}
        aria-describedby={error ? "message-error" : undefined}
        onChange={() => setError("")}
      />
      {error && <p id="message-error" className="messages-error" role="alert">{error}</p>}
      <div className="messages-composer-footer">
        <span>Only members of this conversation can see messages.</span>
        <PendingButton pendingLabel="Sending..." sendIcon>Send message</PendingButton>
      </div>
    </form>
  );
}

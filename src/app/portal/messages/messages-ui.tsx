"use client";

import { useActionState, useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { useFormStatus } from "react-dom";
import { blockMember, deleteDirect, deleteMessage, editMessage, removeGroup, reportMember, sendMessage, startDirect, startGroup, unblockMember } from "./actions";
import type { ChatConversation, ChatMember, ConversationMember } from "@/lib/chat-store";

const dateLabel = new Intl.DateTimeFormat("en", {
  month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZone: "UTC",
});

export function DirectForm({ actorId, member }: { actorId: string; member: ChatMember }) {
  const [result, formAction, pending] = useActionState(startDirect, "");
  return (
    <form action={formAction}>
      <input type="hidden" name="actor" value={actorId} />
      <input type="hidden" name="member" value={member.id} />
      <button className="messages-member" type="submit" disabled={pending}>
        <span>{member.name}</span>
        {member.username && <small>@{member.username}</small>}
      </button>
      {result && <p className="messages-error" role="alert">{result}</p>}
    </form>
  );
}

function SafetyForm({ action, actorId, memberId, conversationId, label }: {
  action: "block" | "unblock";
  actorId: string;
  memberId: string;
  conversationId?: string;
  label: string;
}) {
  const [result, formAction, pending] = useActionState(async (_previous: string, data: FormData) => {
    try {
      if (action === "block") await blockMember(data);
      else await unblockMember(data);
      return "";
    } catch (error) {
      console.error("Could not update chat blocking", error);
      return "Could not update this setting. Refresh and try again.";
    }
  }, "");
  return (
    <form action={formAction}>
      <input type="hidden" name="actor" value={actorId} />
      <input type="hidden" name="member" value={memberId} />
      {conversationId && <input type="hidden" name="conversation" value={conversationId} />}
      <button className="text-button" disabled={pending}>{pending ? "Saving..." : label}</button>
      {result && <p className="messages-error" role="alert">{result}</p>}
    </form>
  );
}

export function BlockedMembers({ actorId, members }: { actorId: string; members: ChatMember[] }) {
  if (!members.length) return null;
  return (
    <details className="messages-blocked">
      <summary>Blocked members ({members.length})</summary>
      <p>Direct messages are blocked. Shared groups still work.</p>
      {members.map((member) => (
        <div className="messages-blocked-member" key={member.id}>
          <span>{member.name}</span>
          <SafetyForm action="unblock" actorId={actorId} memberId={member.id} label="Unblock" />
        </div>
      ))}
    </details>
  );
}

export function ConversationMenu({ actorId, conversation, members, blocked }: {
  actorId: string;
  conversation: ChatConversation;
  members: ConversationMember[];
  blocked: ChatMember[];
}) {
  const others = members.filter((member) => member.id !== actorId);
  const other = conversation.type === "direct" ? others[0] : undefined;
  const isBlocked = other && blocked.some((member) => member.id === other.id);
  const [reason, setReason] = useState("");
  const [result, reportAction, pending] = useActionState(async (_previous: { message: string; error: boolean }, data: FormData) => {
    if (!reason.trim()) return { message: "Enter a reason for your report.", error: true };
    try {
      await reportMember(data);
      setReason("");
      return { message: "Report sent to admins and owners.", error: false };
    } catch (error) {
      console.error("Could not submit chat report", error);
      return { message: "Could not submit your report. Your reason is preserved; check with an admin before retrying.", error: true };
    }
  }, { message: "", error: false });
  return (
    <details className="conversation-menu">
      <summary aria-label={`Options for ${conversation.title}`} title="Conversation options">
        <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="currentColor">
          <circle cx="5" cy="12" r="1.8" /><circle cx="12" cy="12" r="1.8" /><circle cx="19" cy="12" r="1.8" />
        </svg>
      </summary>
      <div className="conversation-menu-panel">
        <details>
          <summary>Conversation details &amp; profiles</summary>
          <p>{conversation.type === "direct" ? "Direct conversation" : "Group conversation"} · {members.length} members</p>
          {members.map((member) => (
            <div className="conversation-profile" key={member.id}>
              <strong>{member.name}{member.id === actorId ? " (you)" : ""}</strong>
              {member.username && <span>@{member.username}</span>}
              {member.bio && <p>{member.bio}</p>}
            </div>
          ))}
        </details>
        {other && (isBlocked ? (
          <SafetyForm action="unblock" actorId={actorId} memberId={other.id} label="Unblock direct messages" />
        ) : (
          <details>
            <summary>Block direct messages</summary>
            <p>Neither of you can send direct messages or start a new direct chat. Shared groups still work.</p>
            <SafetyForm action="block" actorId={actorId} memberId={other.id} conversationId={conversation.id} label="Confirm block" />
          </details>
        ))}
        {others.length > 0 && (
          <details>
            <summary>Report a member</summary>
            <p>Admins and owners can review your report. Message history is not included.</p>
            <form action={reportAction} className="conversation-report">
              <input type="hidden" name="actor" value={actorId} />
              <input type="hidden" name="conversation" value={conversation.id} />
              <label>Member
                <select name="member" required defaultValue={others[0].id}>
                  {others.map((member) => <option key={member.id} value={member.id}>{member.name}</option>)}
                </select>
              </label>
              <label>Reason
                <textarea name="reason" required maxLength={1000} rows={3} value={reason} onChange={(event) => setReason(event.target.value)} disabled={pending} />
              </label>
              <button className="text-button" disabled={pending}>{pending ? "Sending..." : "Submit report"}</button>
              {result.message && <p className={result.error ? "messages-error" : undefined} role={result.error ? "alert" : "status"}>{result.message}</p>}
            </form>
          </details>
        )}
        <details>
          <summary>{conversation.type === "direct" || conversation.createdBy === actorId ? "Delete conversation" : "Leave group"}</summary>
          <p>{conversation.type === "direct" || conversation.createdBy === actorId
            ? "This permanently deletes the conversation and its messages for everyone."
            : "You will no longer have access to this group."}</p>
          <form action={conversation.type === "direct" ? deleteDirect : removeGroup}>
            <input type="hidden" name="actor" value={actorId} />
            <input type="hidden" name="conversation" value={conversation.id} />
            {conversation.type === "group" && <input type="hidden" name="operation" value={conversation.createdBy === actorId ? "delete" : "leave"} />}
            <button className="text-button text-button-danger">{conversation.type === "direct" || conversation.createdBy === actorId ? "Confirm delete for everyone" : "Confirm leave"}</button>
          </form>
        </details>
      </div>
    </details>
  );
}

export function MessageItem({
  actorId, conversationId, id, authorId, authorName, body, createdAt,
}: {
  actorId: string;
  conversationId: string;
  id: string;
  authorId: string;
  authorName: string;
  body: string;
  createdAt: Date;
}) {
  const [editing, setEditing] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [draft, setDraft] = useState(body);
  const [editResult, editAction, editPending] = useActionState(async (_previous: string, data: FormData) => {
    if (!draft.trim()) return "Write a message before saving.";
    try {
      await editMessage(data);
      setEditing(false);
      return "";
    } catch (error) {
      console.error("Could not confirm message edit", error);
      return "Could not confirm the edit. Your draft is preserved; refresh before retrying.";
    }
  }, "");
  const [deleteResult, deleteAction, deletePending] = useActionState(async () => {
    try {
      const data = new FormData();
      data.set("actor", actorId);
      data.set("conversation", conversationId);
      data.set("message", id);
      await deleteMessage(data);
      return "";
    } catch (error) {
      console.error("Could not confirm message deletion", error);
      return "Could not confirm deletion. Refresh before retrying.";
    }
  }, "");
  const own = authorId === actorId;
  return (
    <article className={`message ${own ? "is-own" : ""}`}>
      <div className="message-meta">
        <strong>{own ? "You" : authorName}</strong>
        <time dateTime={createdAt.toISOString()}>{dateLabel.format(createdAt)} UTC</time>
      </div>
      {editing ? (
        <form action={editAction} className="message-edit">
          <input type="hidden" name="actor" value={actorId} />
          <input type="hidden" name="conversation" value={conversationId} />
          <input type="hidden" name="message" value={id} />
          <label htmlFor={`edit-${id}`}>Edit your message</label>
          <textarea id={`edit-${id}`} name="body" value={draft} onChange={(event) => setDraft(event.target.value)} maxLength={8000} required disabled={editPending} />
          {editResult && <span className="messages-error" role="alert">{editResult}</span>}
          <div className="message-actions">
            <button type="submit" className="text-button" disabled={editPending}>{editPending ? "Saving…" : "Save"}</button>
            <button type="button" className="text-button" disabled={editPending} onClick={() => { setEditing(false); setDraft(body); }}>Cancel</button>
          </div>
        </form>
      ) : <p>{body}</p>}
      {own && !editing && (
        <div className="message-actions">
          {!confirming ? (
            <>
              <button type="button" className="text-button" onClick={() => { setDraft(body); setEditing(true); }}>Edit</button>
              <button type="button" className="text-button" onClick={() => setConfirming(true)}>Delete</button>
            </>
          ) : (
            <form action={deleteAction}>
              <span>Delete for everyone?</span>{" "}
              <button type="submit" className="text-button text-button-danger" disabled={deletePending}>{deletePending ? "Deleting…" : "Confirm delete"}</button>{" "}
              <button type="button" className="text-button" disabled={deletePending} onClick={() => setConfirming(false)}>Cancel</button>
              {deleteResult && <span className="messages-error" role="alert">{deleteResult}</span>}
            </form>
          )}
        </div>
      )}
    </article>
  );
}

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
  const [body, setBody] = useState("");
  const [result, formAction, pending] = useActionState(async (_previous: string, data: FormData) => {
    try {
      await sendMessage(data);
      setBody("");
      return "";
    } catch (sendError) {
      console.error("Could not confirm chat message delivery", sendError);
      return "Could not confirm delivery. Your draft is preserved; check the conversation before retrying.";
    }
  }, "");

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
    <form action={formAction} className="messages-composer" onSubmit={validate}>
      <input type="hidden" name="actor" value={actorId} />
      <input type="hidden" name="conversation" value={conversationId} />
      <label htmlFor="message-body">Your message</label>
      <textarea
        id="message-body"
        name="body"
        maxLength={8000}
        value={body}
        disabled={pending}
        rows={2}
        placeholder="Write a message..."
        required
        aria-invalid={Boolean(error || result)}
        aria-describedby={error || result ? "message-error" : undefined}
        onChange={(event) => { setBody(event.target.value); setError(""); }}
      />
      {(error || result) && <p id="message-error" className="messages-error" role="alert">{error || result}</p>}
      <div className="messages-composer-footer">
        <span>Only members of this conversation can see messages.</span>
        <PendingButton pendingLabel="Sending..." sendIcon>Send message</PendingButton>
      </div>
    </form>
  );
}

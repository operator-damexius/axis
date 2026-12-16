import Link from "next/link";
import { notFound } from "next/navigation";
import { removeGroup } from "./actions";
import { BlockedMembers, ConversationMenu, DirectForm, GroupForm, MessageComposer, MessageHistory, MessageItem } from "./messages-ui";
import { LiveHistory } from "./live-history";
import { chat } from "@/lib/chat";
import { requireActor } from "@/lib/session";
import "./messages.css";

type Props = {
  searchParams: Promise<{ conversation?: string; q?: string }>;
};

function initials(name: string) {
  return name.trim().split(/\s+/).slice(0, 2).map((part) => part[0]).join("").toUpperCase();
}

export default async function MessagesPage({ searchParams }: Props) {
  if (process.env.CHAT_ENABLED !== "true") notFound();
  const actor = await requireActor();
  const params = await searchParams;
  const search = typeof params.q === "string" ? params.q.slice(0, 100) : "";
  const [conversations, members, blocked] = await Promise.all([
    chat.listConversations(actor.id),
    chat.listMembers(actor.id, search),
    chat.listBlocked(actor.id),
  ]);
  const active = conversations.find((item) => item.id === params.conversation);
  const [messages, activeMembers] = active ? await Promise.all([
    chat.listMessages(actor.id, active.id),
    chat.listConversationMembers(actor.id, active.id),
  ]) : [[], []];
  const realtimeUrl = process.env.CHAT_REALTIME_ENABLED === "true" ? process.env.NEON_REALTIME_URL : undefined;
  if (process.env.CHAT_REALTIME_ENABLED === "true" && (!realtimeUrl || !process.env.NEON_REALTIME_SECRET)) {
    throw new Error("Chat Realtime is enabled but not configured.");
  }

  return (
    <div className="portal-content messages-page">
      <div className="page-heading">
        <div>
          <h1>Messages</h1>
          <p className="page-subtitle">Private conversations with your fellow members.</p>
        </div>
      </div>
      <div className="messages-notice">
        <p>{realtimeUrl ? "Preview mode / Live messages in the selected conversation." : "Preview mode / Refresh to see new messages."}</p>
        <a href={active ? `/portal/messages?conversation=${encodeURIComponent(active.id)}` : "/portal/messages"}>Refresh messages</a>
      </div>
      <div className="messages-layout">
        <aside className="messages-sidebar" aria-label="Conversations">
          <div className="messages-sidebar-heading">
            <h2>Conversations</h2>
            <span>Recent</span>
          </div>
          <div className="messages-list">
            {conversations.length === 0 && <p className="messages-muted">Start a conversation below.</p>}
            {conversations.map((item) => (
              <div className={`messages-conversation-row ${active?.id === item.id ? "is-active" : ""}`} key={item.id}>
                <Link
                  href={`/portal/messages?conversation=${encodeURIComponent(item.id)}`}
                  className={`messages-conversation ${active?.id === item.id ? "is-active" : ""}`}
                  aria-current={active?.id === item.id ? "page" : undefined}
                >
                  <span className="messages-avatar" aria-hidden="true">{initials(item.title)}</span>
                  <span className="messages-conversation-copy">
                    <strong>{item.title}</strong>
                    <span>{item.lastBody ?? (item.type === "group" ? "Group conversation" : "Start a conversation")}</span>
                  </span>
                </Link>
                {active?.id === item.id && <ConversationMenu key={item.id} actorId={actor.id} conversation={item} members={activeMembers} blocked={blocked} />}
              </div>
            ))}
          </div>
          {conversations.length === 100 && <p className="messages-muted">Showing the latest 100 conversations.</p>}
          <BlockedMembers actorId={actor.id} members={blocked} />
          <details className="messages-start" open={Boolean(search)}>
            <summary><svg aria-hidden="true" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M12 5v14M5 12h14" /></svg> New conversation</summary>
            <form action="/portal/messages" className="messages-search">
              <label htmlFor="member-search">Find a member</label>
              {active && <input type="hidden" name="conversation" value={active.id} />}
              <input id="member-search" name="q" defaultValue={search} maxLength={100} placeholder="Search by name or username" />
              <button className="button button-small button-outline">Search</button>
            </form>
            {members.length === 0 ? <p className="messages-muted">No members found.</p> : (
              <div className="messages-member-list">
                {members.map((member) => (
                  <DirectForm key={member.id} actorId={actor.id} member={member} />
                ))}
              </div>
            )}
            {members.length === 100 && <p className="messages-muted">Showing the first 100 matches. Refine your search to find other members.</p>}
            <details className="messages-group">
              <summary>Create a group</summary>
              <GroupForm actorId={actor.id} members={members} />
            </details>
          </details>
        </aside>
        <section className="messages-thread" aria-label="Selected conversation">
          {active ? (
            <>
              <div className="messages-thread-header">
                <div className="messages-thread-person">
                  <span className="messages-avatar messages-avatar-large" aria-hidden="true">{initials(active.title)}</span>
                  <div>
                    <h2>{active.title}</h2>
                    <p>{active.type === "group" ? "Group conversation" : "Direct message"}</p>
                  </div>
                </div>
                {active.type === "group" && (
                  <details className="messages-manage">
                    <summary>Manage group</summary>
                    <p>{active.createdBy === actor.id ? "Deleting removes this group for everyone." : "You will no longer have access to this group."}</p>
                    <form action={removeGroup}>
                      <input type="hidden" name="actor" value={actor.id} />
                      <input type="hidden" name="conversation" value={active.id} />
                      <input type="hidden" name="operation" value={active.createdBy === actor.id ? "delete" : "leave"} />
                      <button className="text-button">{active.createdBy === actor.id ? "Confirm delete" : "Confirm leave"}</button>
                    </form>
                  </details>
                )}
              </div>
              {realtimeUrl ? (
                <LiveHistory key={`${actor.id}:${active.id}`} actorId={actor.id} conversationId={active.id} url={realtimeUrl} />
              ) : <MessageHistory conversationId={active.id} latestMessageId={messages[0]?.id}>
                {messages.length === 50 && <p className="messages-muted">Showing the latest 50 messages.</p>}
                {messages.length === 0 ? <p className="messages-muted">No messages yet. Say hello to get started.</p> :
                  [...messages].reverse().map((message) => (
                    <MessageItem key={message.id} id={message.id} actorId={actor.id} conversationId={active.id}
                      authorId={message.authorId} authorName={message.authorName} body={message.body} createdAt={message.createdAt} />
                  ))}
              </MessageHistory>}
              <MessageComposer actorId={actor.id} conversationId={active.id} />
            </>
          ) : (
            <div className="messages-empty">
              <span className="messages-empty-icon" aria-hidden="true"><svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5"><path d="M5 18.5 3 21v-4a7 7 0 0 1-1-3.5C2 8.8 6.5 5 12 5s10 3.8 10 8.5S17.5 22 12 22c-2.7 0-5.2-.9-7-2.5Z" /></svg></span>
              <h2>Your conversations</h2>
              <p>Choose a conversation, or start a new one from the list.</p>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

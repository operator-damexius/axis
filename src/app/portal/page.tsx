import Image from "next/image";
import Link from "next/link";
import { and, asc, desc, eq, gte, inArray, ne } from "drizzle-orm";
import { createReply, createThread, setThreadPinned } from "@/app/actions";
import { db } from "@/db";
import {
  assignments,
  forumReplies,
  forumThreads,
  perks,
  users,
} from "@/db/schema";
import { getCurrentActor } from "@/lib/session";
import { sanitizeBody } from "@/lib/content";

const roleRank = { member: 0, admin: 1, owner: 2 } as const;
const dateLabel = new Intl.DateTimeFormat("en", {
  month: "short",
  day: "numeric",
  hour: "numeric",
  minute: "2-digit",
  timeZone: "UTC",
});

export default async function PortalHome({
  searchParams,
}: {
  searchParams: Promise<{ calendar?: string }>;
}) {
  const actor = await getCurrentActor();
  if (!actor) return null;
  const { calendar } = await searchParams;
  const calendarMessages: Record<string, string> = {
    connected: "Calendar connected. New or updated assignments can now sync.",
    cancelled: "Calendar connection was cancelled.",
    denied: "Google did not confirm the required Calendar permission. Please try again.",
    missing_refresh_token: "Google did not provide the token needed for ongoing Calendar sync. Contact an administrator.",
    invalid: "Calendar connection expired. Please try again.",
    unavailable: "Calendar connection is not configured yet. Contact an administrator.",
    failed: "Calendar connection failed. Please try again or contact an administrator.",
  };

  const [threads, upcomingAssignments, availablePerks] = await Promise.all([
    db
      .select({
        id: forumThreads.id,
        title: forumThreads.title,
        body: forumThreads.body,
        category: forumThreads.category,
        isPinned: forumThreads.isPinned,
        createdAt: forumThreads.createdAt,
        authorName: users.name,
        authorUsername: users.username,
      })
      .from(forumThreads)
      .innerJoin(users, eq(forumThreads.authorId, users.id))
      .orderBy(desc(forumThreads.isPinned), desc(forumThreads.createdAt))
      .limit(15),
    db
      .select({
        id: assignments.id,
        title: assignments.title,
        description: assignments.description,
        startTime: assignments.startTime,
        endTime: assignments.endTime,
        status: assignments.status,
        googleEventId: assignments.googleEventId,
      })
      .from(assignments)
      .where(
        and(
          eq(assignments.assignedTo, actor.id),
          gte(assignments.startTime, new Date()),
          ne(assignments.status, "completed"),
        ),
      )
      .orderBy(asc(assignments.startTime))
      .limit(5),
    db.select().from(perks).where(eq(perks.isActive, true)),
  ]);

  const replies =
    threads.length > 0
      ? await db
          .select({
            id: forumReplies.id,
            threadId: forumReplies.threadId,
            body: forumReplies.body,
            createdAt: forumReplies.createdAt,
            authorName: users.name,
          })
          .from(forumReplies)
          .innerJoin(users, eq(forumReplies.authorId, users.id))
          .where(inArray(forumReplies.threadId, threads.map((thread) => thread.id)))
          .orderBy(asc(forumReplies.createdAt))
          .limit(60)
      : [];
  const repliesByThread = new Map<string, typeof replies>();
  for (const reply of replies) {
    const items = repliesByThread.get(reply.threadId) ?? [];
    items.push(reply);
    repliesByThread.set(reply.threadId, items);
  }
  const visiblePerks = availablePerks.filter(
    (perk) => roleRank[actor.role] >= roleRank[perk.minRole],
  );

  return (
    <div className="portal-content">
      <div className="page-heading">
        <div>
          <h1>Forum</h1>
          <p className="page-subtitle">Share updates, ask questions, and keep the conversation moving.</p>
        </div>
      </div>

      <div className="forum-layout">
        <section className="forum-feed" aria-label="Forum discussions">
          <div className="feed-toolbar">
            <span>Latest conversations</span>
            <span>Showing {threads.length} {threads.length === 1 ? "thread" : "threads"}</span>
          </div>

          <details className="composer">
            <summary><span className="composer-plus">+</span> Start a discussion</summary>
            <form action={createThread} className="form-stack composer-form">
              <label>
                Category
                <select name="category" defaultValue="field-notes">
                  <option value="announcements">Announcements</option>
                  <option value="field-notes">Field notes</option>
                  <option value="questions">Questions</option>
                  <option value="resources">Resources</option>
                </select>
              </label>
              <label>
                Title
                <input name="title" minLength={4} maxLength={140} required />
              </label>
              <label>
                Message
                <textarea name="body" rows={4} maxLength={12000} required />
              </label>
              <button className="button button-primary">Post discussion</button>
            </form>
          </details>

          {threads.length === 0 ? (
            <div className="empty-state">
              <span className="empty-glyph" aria-hidden="true">+</span>
              <h2>Start the first conversation.</h2>
              <p>Share a question, a useful resource, or a note from the field.</p>
            </div>
          ) : (
            <div className="thread-list">
              {threads.map((thread) => {
                const threadReplies = repliesByThread.get(thread.id) ?? [];
                return (
                  <article className="thread" key={thread.id}>
                    <div className="thread-meta">
                      <span className={`category-tag category-${thread.category}`}>
                        {thread.category.replace("-", " ")}
                      </span>
                      {thread.isPinned ? <span className="pinned-tag">Pinned</span> : null}
                      <time dateTime={thread.createdAt.toISOString()}>
                        {dateLabel.format(thread.createdAt)} UTC
                      </time>
                    </div>
                    <h2>{thread.title}</h2>
                    <p className="thread-author">
                      {thread.authorUsername ? `@${thread.authorUsername}` : thread.authorName}
                    </p>
                    <div
                      className="rich-body"
                      dangerouslySetInnerHTML={{ __html: sanitizeBody(thread.body) }}
                    />
                    {threadReplies.length ? (
                      <div className="reply-list">
                        {threadReplies.map((reply) => (
                          <div className="reply" key={reply.id}>
                            <span className="reply-author">{reply.authorName}</span>
                            <div
                              className="rich-body"
                              dangerouslySetInnerHTML={{ __html: sanitizeBody(reply.body) }}
                            />
                          </div>
                        ))}
                      </div>
                    ) : null}
                    <div className="thread-actions">
                      <span>{threadReplies.length} {threadReplies.length === 1 ? "reply" : "replies"}</span>
                      {actor.role !== "member" ? (
                        <form action={setThreadPinned}>
                          <input type="hidden" name="threadId" value={thread.id} />
                          <input type="hidden" name="pinned" value={String(!thread.isPinned)} />
                          <button className="text-button">
                            {thread.isPinned ? "Unpin" : "Pin"}
                          </button>
                        </form>
                      ) : null}
                    </div>
                    <form action={createReply} className="reply-composer">
                      <input type="hidden" name="threadId" value={thread.id} />
                      <label className="sr-only" htmlFor={`reply-${thread.id}`}>Write a reply</label>
                      <input
                        id={`reply-${thread.id}`}
                        name="body"
                        placeholder="Add to the conversation"
                        maxLength={8000}
                        required
                      />
                      <button className="button button-small button-outline">Reply</button>
                    </form>
                  </article>
                );
              })}
            </div>
          )}
        </section>

        <aside className="right-rail" aria-label="Your schedule and perks">
          <section className="rail-section">
            <div className="rail-heading">
              <h2>Coming up</h2>
              <Link href="/portal/schedule">All tasks</Link>
            </div>
            {upcomingAssignments.length ? (
              <ul className="rail-list">
                {upcomingAssignments.map((assignment) => (
                  <li className="task-preview" key={assignment.id}>
                    <span className="task-date">{dateLabel.format(assignment.startTime)} UTC</span>
                    <strong>{assignment.title}</strong>
                    <span className="task-status">{assignment.status.replace("_", " ")}</span>
                    {assignment.googleEventId ? (
                      <span className="calendar-badge">
                        <Image
                          alt=""
                          className="calendar-logo"
                          height={16}
                          src="/google-calendar.svg"
                          unoptimized
                          width={16}
                        />
                        Google Calendar synced
                      </span>
                    ) : null}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="rail-empty">No upcoming assignments. You’re clear for now.</p>
            )}
            <div className={`connection-note ${actor.calendarConnected ? "is-connected" : ""}`}>
              {actor.calendarConnected ? (
                <Image
                  alt=""
                  className="calendar-logo"
                  height={16}
                  src="/google-calendar.svg"
                  unoptimized
                  width={16}
                />
              ) : (
                <span className="connection-indicator" />
              )}
              {actor.calendarConnected ? "Google Calendar connected" : "Google Calendar not connected"}
            </div>
            {!actor.calendarConnected ? (
              <form action="/api/calendar/connect" method="post" className="calendar-connect">
                <p>Google will ask for access to view, change, and delete events on calendars you own. Axis uses it to sync assignments.</p>
                <button className="button button-outline" type="submit">Connect Google Calendar</button>
              </form>
            ) : null}
            {calendar && calendarMessages[calendar] ? (
              <p className="calendar-message" role="status">{calendarMessages[calendar]}</p>
            ) : null}
          </section>

          <section className="rail-section rail-perks">
            <div className="rail-heading">
              <h2>In the vault</h2>
              <Link href="/portal/perks">Explore</Link>
            </div>
            {visiblePerks.length ? (
              visiblePerks.slice(0, 3).map((perk) => (
                <Link className="rail-perk" href="/portal/perks" key={perk.id}>
                  <span className="perk-mark">+</span>
                  <span><strong>{perk.title}</strong><small>{perk.minRole} access</small></span>
                </Link>
              ))
            ) : (
              <p className="rail-empty">New member benefits will appear here.</p>
            )}
          </section>

          <div className="rail-footnote">
            <span className="footnote-line" />
            <p>Member schedules are private to you. Only admins can change an assignment.</p>
          </div>
        </aside>
      </div>
    </div>
  );
}

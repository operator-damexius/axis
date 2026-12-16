import Link from "next/link";
import { and, asc, eq, gte, lt } from "drizzle-orm";
import { db } from "@/db";
import { assignments, personalCalendarEvents } from "@/db/schema";
import { calendarMonth } from "@/lib/personal-calendar";
import { getCurrentActor } from "@/lib/session";
import { DeleteEventForm, EventForm } from "./event-forms";

const dateLabel = new Intl.DateTimeFormat("en", {
  weekday: "short", month: "short", day: "numeric",
  hour: "numeric", minute: "2-digit", timeZone: "UTC",
});
const monthLabel = new Intl.DateTimeFormat("en", {
  month: "long", year: "numeric", timeZone: "UTC",
});

export default async function SchedulePage({
  searchParams,
}: {
  searchParams: Promise<{ month?: string }>;
}) {
  const actor = await getCurrentActor();
  if (!actor) return null;
  const params = await searchParams;
  const { year, month } = calendarMonth(typeof params.month === "string" ? params.month : undefined);
  const start = new Date(Date.UTC(year, month - 1, 1));
  const end = new Date(Date.UTC(year, month, 1));
  const previous = new Date(Date.UTC(year, month - 2, 1)).toISOString().slice(0, 7);
  const next = end.toISOString().slice(0, 7);

  const [tasks, events] = await Promise.all([
    db.select().from(assignments).where(and(
      eq(assignments.assignedTo, actor.id),
      gte(assignments.startTime, start),
      lt(assignments.startTime, end),
    )).orderBy(asc(assignments.startTime)),
    db.select().from(personalCalendarEvents).where(and(
      eq(personalCalendarEvents.userId, actor.id),
      gte(personalCalendarEvents.startTime, start),
      lt(personalCalendarEvents.startTime, end),
    )).orderBy(asc(personalCalendarEvents.startTime)),
  ]);
  const entries = [
    ...tasks.map((task) => ({ kind: "assignment" as const, ...task })),
    ...events.map((event) => ({ kind: "personal" as const, ...event })),
  ].sort((a, b) => a.startTime.getTime() - b.startTime.getTime() || a.id.localeCompare(b.id));
  const days = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const firstDay = start.getUTCDay();

  return (
    <div className="portal-content narrow-content">
      <div className="page-heading">
        <div>
          <p className="eyebrow">Only visible to you</p>
          <h1>My calendar</h1>
          <p className="page-subtitle">Your personal events and assignments. All times are UTC.</p>
        </div>
      </div>
      {actor.role !== "member" ? (
        <details className="calendar-create">
          <summary>Add a personal event</summary>
          <p>Enter the event details in UTC. Your event is private to your account.</p>
          <EventForm actorId={actor.id} />
        </details>
      ) : (
        <p className="field-note">Your calendar is read-only. Assignments are managed by admins and owners.</p>
      )}
      <section aria-label="Calendar">
        <div className="calendar-month-heading">
          {year > 1900 || month > 1 ? <Link href={`/portal/schedule?month=${previous}`}>Previous</Link> : <span />}
          <h2>{monthLabel.format(start)}</h2>
          {year < 2100 || month < 12 ? <Link href={`/portal/schedule?month=${next}`}>Next</Link> : <span />}
        </div>
        <div className="calendar-grid" aria-label={`${monthLabel.format(start)} in UTC`}>
          {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((day) => <strong key={day}>{day}</strong>)}
          {Array.from({ length: firstDay }, (_, index) => <span key={`blank-${index}`} />)}
          {Array.from({ length: days }, (_, index) => {
            const day = index + 1;
            const count = entries.filter((entry) => entry.startTime.getUTCDate() === day).length;
            return (
              <div className="calendar-day" key={day}>
                <span>{day}</span>
                {count > 0 && <small>{count} {count === 1 ? "item" : "items"}</small>}
              </div>
            );
          })}
        </div>
      </section>
      <section aria-label="Events and assignments">
        <h2 className="calendar-list-heading">Events and assignments</h2>
        {entries.length ? (
          <div className="schedule-list">
            {entries.map((entry) => (
              <article className="schedule-item" key={`${entry.kind}-${entry.id}`}>
                <div className="schedule-date">
                  <time dateTime={entry.startTime.toISOString()}>{dateLabel.format(entry.startTime)} UTC</time>
                  <span>to {dateLabel.format(entry.endTime)} UTC</span>
                </div>
                <div className="schedule-detail">
                  <h2>{entry.title}</h2>
                  {entry.kind === "assignment" && entry.description ? <p>{entry.description}</p> : null}
                  <span className="status-pill">{entry.kind === "assignment" ? `Assignment · ${entry.status.replace("_", " ")}` : "Personal event"}</span>
                </div>
                {entry.kind === "personal" && actor.role !== "member" && (
                  <details>
                    <summary>Manage event</summary>
                    <EventForm actorId={actor.id} event={entry} />
                    <DeleteEventForm actorId={actor.id} id={entry.id} />
                  </details>
                )}
              </article>
            ))}
          </div>
        ) : <p className="rail-empty">No events or assignments start this month.</p>}
      </section>
    </div>
  );
}

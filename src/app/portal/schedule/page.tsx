import Image from "next/image";
import { asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { assignments } from "@/db/schema";
import { getCurrentActor } from "@/lib/session";

const dateLabel = new Intl.DateTimeFormat("en", {
  weekday: "short",
  month: "long",
  day: "numeric",
  hour: "numeric",
  minute: "2-digit",
  timeZone: "UTC",
});

export default async function SchedulePage() {
  const actor = await getCurrentActor();
  if (!actor) return null;
  const tasks = await db
    .select()
    .from(assignments)
    .where(eq(assignments.assignedTo, actor.id))
    .orderBy(asc(assignments.startTime));

  return (
    <div className="portal-content narrow-content">
      <div className="page-heading">
        <div>
          <p className="eyebrow">Only visible to you</p>
          <h1>My schedule</h1>
          <p className="page-subtitle">Assignments from the Pivot Protocol team. Times shown in UTC.</p>
        </div>
        <span className="read-only-stamp">Read only</span>
      </div>
      {tasks.length ? (
        <div className="schedule-list">
          {tasks.map((task) => (
            <article className="schedule-item" key={task.id}>
              <div className="schedule-date">
                <time dateTime={task.startTime.toISOString()}>{dateLabel.format(task.startTime)} UTC</time>
                <span>to {dateLabel.format(task.endTime)} UTC</span>
              </div>
              <div className="schedule-detail">
                <h2>{task.title}</h2>
                {task.description ? <p>{task.description}</p> : null}
                <span className={`status-pill status-${task.status}`}>
                  {task.status.replace("_", " ")}
                </span>
              </div>
              <div className="schedule-sync">
                {task.googleEventId ? (
                  <Image
                    alt=""
                    className="calendar-logo"
                    height={18}
                    src="/google-calendar.svg"
                    unoptimized
                    width={18}
                  />
                ) : (
                  <span className="sync-mark" />
                )}
                {task.googleEventId ? "On Google Calendar" : "Not synced"}
              </div>
            </article>
          ))}
        </div>
      ) : (
        <div className="empty-state">
          <span className="empty-glyph">↗</span>
          <h2>No assignments yet.</h2>
          <p>When the team assigns work to you, it will appear here.</p>
        </div>
      )}
    </div>
  );
}

import { asc, desc, eq } from "drizzle-orm";
import { redirect } from "next/navigation";
import {
  assignments,
  auditLogs,
  perks,
  users,
} from "@/db/schema";
import { db } from "@/db";
import {
  ChangeMemberAccessForm,
  CreateAssignmentForm,
  DeleteAssignmentForm,
  EditAssignmentForm,
  PerkForm,
} from "@/components/portal-forms";
import { getCurrentActor } from "@/lib/session";

const dateLabel = new Intl.DateTimeFormat("en", {
  month: "short",
  day: "numeric",
  hour: "numeric",
  minute: "2-digit",
  timeZone: "UTC",
});

export default async function AdminPage() {
  const actor = await getCurrentActor();
  if (!actor) redirect("/");
  if (actor.role === "member") redirect("/portal");

  const [members, assignmentRows, perkRows, history] = await Promise.all([
    db
      .select({
        id: users.id,
        name: users.name,
        email: users.email,
        username: users.username,
        role: users.role,
      })
      .from(users)
      .orderBy(asc(users.name)),
    db
      .select({
        id: assignments.id,
        assignedTo: assignments.assignedTo,
        assignedBy: assignments.assignedBy,
        title: assignments.title,
        description: assignments.description,
        startTime: assignments.startTime,
        endTime: assignments.endTime,
        status: assignments.status,
        createdAt: assignments.createdAt,
        assigneeName: users.name,
        assigneeUsername: users.username,
      })
      .from(assignments)
      .innerJoin(users, eq(assignments.assignedTo, users.id))
      .orderBy(asc(assignments.startTime)),
    db.select().from(perks).orderBy(asc(perks.title)),
    db
      .select({
        id: auditLogs.id,
        actorName: users.name,
        action: auditLogs.action,
        targetId: auditLogs.targetId,
        createdAt: auditLogs.createdAt,
      })
      .from(auditLogs)
      .innerJoin(users, eq(auditLogs.actorId, users.id))
      .orderBy(desc(auditLogs.createdAt))
      .limit(30),
  ]);
  const memberOptions = members.map(({ id, name, username }) => ({
    id,
    name,
    username,
  }));

  return (
    <div className="portal-content narrow-content admin-content">
      <div className="page-heading">
        <div>
          <h1>Command center</h1>
          <p className="page-subtitle">Manage assignments, member access, and the perks vault.</p>
        </div>
        <span className="owner-stamp">Changes are audited</span>
      </div>

      <section className="admin-section">
        <div className="section-title-row">
          <div>
            <h2>Access roster</h2>
          </div>
          <span>{members.length} {members.length === 1 ? "account" : "accounts"}</span>
        </div>
        <div className="member-roster">
          {members.map((member) => (
            <article className="member-row" key={member.id}>
              <div>
                <strong>{member.username ? `@${member.username}` : member.name}</strong>
                <span>{member.email}</span>
              </div>
              <span className={`role-chip role-${member.role}`}>{member.role}</span>
              {actor.role === "owner" ? (
                <ChangeMemberAccessForm targetId={member.id} />
              ) : null}
            </article>
          ))}
        </div>
        {actor.role !== "owner" ? (
          <p className="field-note">Only an owner can change member access.</p>
        ) : null}
      </section>

      <section className="admin-section">
        <div className="section-title-row">
          <div>
            <h2>Assignments</h2>
          </div>
          <span>Member-visible and read-only</span>
        </div>
        <details className="admin-create">
          <summary><span className="composer-plus">+</span> Create assignment</summary>
          <CreateAssignmentForm members={memberOptions} />
        </details>
        {assignmentRows.length ? (
          <div className="admin-list">
            {assignmentRows.map((assignment) => (
              <article className="admin-record" key={assignment.id}>
                <div className="admin-record-heading">
                  <div>
                    <h3>{assignment.title}</h3>
                    <p>
                      {assignment.assigneeUsername
                        ? `@${assignment.assigneeUsername}`
                        : assignment.assigneeName}
                      {" · "}{dateLabel.format(assignment.startTime)} UTC
                    </p>
                  </div>
                  <span className={`status-pill status-${assignment.status}`}>
                    {assignment.status.replace("_", " ")}
                  </span>
                </div>
                <div className="admin-record-actions">
                  <EditAssignmentForm
                    members={memberOptions}
                    assignment={assignment}
                  />
                  <DeleteAssignmentForm id={assignment.id} />
                </div>
              </article>
            ))}
          </div>
        ) : (
          <p className="rail-empty">No assignments have been created.</p>
        )}
      </section>

      <section className="admin-section">
        <div className="section-title-row">
          <div>
            <h2>Perks vault</h2>
          </div>
          <span>Every save is recorded</span>
        </div>
        <details className="admin-create">
          <summary><span className="composer-plus">+</span> Add a perk</summary>
          <PerkForm />
        </details>
        <div className="admin-list">
          {perkRows.map((perk) => (
            <article className="admin-record" key={perk.id}>
              <div className="admin-record-heading">
                <div>
                  <h3>{perk.title}</h3>
                  <p>{perk.minRole} access · {perk.isActive ? "Active" : "Inactive"}</p>
                </div>
              </div>
              <details className="admin-details">
                <summary>Edit perk</summary>
                <PerkForm perk={perk} />
              </details>
            </article>
          ))}
          {perkRows.length === 0 ? <p className="rail-empty">No perks yet.</p> : null}
        </div>
      </section>

      <section className="admin-section audit-section">
        <div className="section-title-row">
          <div>
            <h2>Recent audit log</h2>
          </div>
          <span>Latest 30 entries · UTC</span>
        </div>
        {history.length ? (
          <div className="audit-list">
            {history.map((entry) => (
              <div className="audit-row" key={entry.id}>
                <span className="audit-action">{entry.action.replaceAll(".", " ")}</span>
                <span>{entry.actorName}</span>
                <code>{entry.targetId.slice(0, 8)}</code>
                <time dateTime={entry.createdAt.toISOString()}>
                  {dateLabel.format(entry.createdAt)}
                </time>
              </div>
            ))}
          </div>
        ) : (
          <p className="rail-empty">Audited changes will appear here.</p>
        )}
      </section>
    </div>
  );
}

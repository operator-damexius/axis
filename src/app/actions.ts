"use server";

import { eq, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/db";
import {
  assignments,
  auditLogs,
  forumReplies,
  forumThreads,
  perks,
  roleEnum,
  users,
  type Role,
} from "@/db/schema";
import { deleteCalendarAssignment, upsertCalendarAssignment } from "@/lib/calendar";
import { sanitizeBody } from "@/lib/content";
import { requireActor, requireRole } from "@/lib/session";

export type ActionState =
  | { status: "success" | "error"; message: string }
  | null;

function textField(formData: FormData, name: string) {
  const value = formData.get(name);
  return typeof value === "string" ? value : "";
}

function invalidInput(message: string): never {
  throw new Error(message);
}

const threadSchema = z.object({
  category: z.enum(["announcements", "field-notes", "questions", "resources"]),
  title: z.string().trim().min(4).max(140),
  body: z.string().trim().min(1).max(12000),
});

export async function createThread(formData: FormData) {
  const actor = await requireActor();
  const parsed = threadSchema.safeParse({
    category: textField(formData, "category"),
    title: textField(formData, "title"),
    body: textField(formData, "body"),
  });
  if (!parsed.success) invalidInput("Add a category, a short title, and a message.");

  const body = sanitizeBody(parsed.data.body);
  if (!body) invalidInput("The message is empty after unsafe markup was removed.");

  await db.insert(forumThreads).values({
    id: crypto.randomUUID(),
    authorId: actor.id,
    category: parsed.data.category,
    title: parsed.data.title,
    body,
  });

  revalidatePath("/portal");
}

export async function createReply(formData: FormData) {
  const actor = await requireActor();
  const parsed = z
    .object({
      threadId: z.string().uuid(),
      body: z.string().trim().min(1).max(8000),
    })
    .safeParse({
      threadId: textField(formData, "threadId"),
      body: textField(formData, "body"),
    });
  if (!parsed.success) invalidInput("Enter a reply before posting.");

  const [thread] = await db
    .select({ id: forumThreads.id })
    .from(forumThreads)
    .where(eq(forumThreads.id, parsed.data.threadId))
    .limit(1);
  if (!thread) invalidInput("That discussion no longer exists.");

  const body = sanitizeBody(parsed.data.body);
  if (!body) invalidInput("The reply is empty after unsafe markup was removed.");

  await db.insert(forumReplies).values({
    id: crypto.randomUUID(),
    threadId: thread.id,
    authorId: actor.id,
    body,
  });
  revalidatePath("/portal");
}

export async function updateProfile(formData: FormData) {
  const actor = await requireActor();
  const parsed = z
    .object({
      username: z
        .string()
        .trim()
        .min(3)
        .max(24)
        .regex(/^[a-zA-Z0-9_]+$/),
      bio: z.string().trim().max(280),
    })
    .safeParse({
      username: textField(formData, "username"),
      bio: textField(formData, "bio"),
    });
  if (!parsed.success) {
    invalidInput("Use a 3–24 character username and keep your bio under 280 characters.");
  }

  await db
    .update(users)
    .set({
      username: parsed.data.username,
      bio: parsed.data.bio,
      updatedAt: new Date(),
    })
    .where(eq(users.id, actor.id));
  revalidatePath("/portal/profile");
  revalidatePath("/portal");
}

const assignmentSchema = z
  .object({
    id: z.string().uuid().optional(),
    assignedTo: z.string().trim().min(1).max(255),
    title: z.string().trim().min(3).max(160),
    description: z.string().trim().max(4000),
    startTime: z.string().datetime(),
    endTime: z.string().datetime(),
    status: z.enum(["pending", "in_progress", "completed"]),
  })
  .refine((value) => new Date(value.endTime) > new Date(value.startTime), {
    message: "The end time must be after the start time.",
    path: ["endTime"],
  });

function parseAssignment(formData: FormData) {
  const rawId = textField(formData, "id");
  const parsed = assignmentSchema.safeParse({
    id: rawId || undefined,
    assignedTo: textField(formData, "assignedTo"),
    title: textField(formData, "title"),
    description: textField(formData, "description"),
    startTime: textField(formData, "startTime"),
    endTime: textField(formData, "endTime"),
    status: textField(formData, "status") || "pending",
  });
  if (!parsed.success) {
    invalidInput("Check the assignee, title, and schedule dates, then try again.");
  }
  return parsed.data;
}

async function syncCalendar(
  assignment: typeof assignments.$inferSelect,
): Promise<ActionState> {
  try {
    const result = await upsertCalendarAssignment(assignment);
    if (!result.connected) {
      return {
        status: "success",
        message: "Saved. The assignee has not connected Google Calendar, so no event was pushed.",
      };
    }

    await db
      .update(assignments)
      .set({ googleEventId: result.eventId, updatedAt: new Date() })
      .where(eq(assignments.id, assignment.id));
    return { status: "success", message: "Saved and synced to the assignee’s Google Calendar." };
  } catch (error) {
    console.error(
      "Axis Google Calendar sync failed",
      error instanceof Error ? error.name : "UnknownError",
    );
    return {
      status: "error",
      message: "The assignment was saved, but Calendar sync failed. Check the assignee’s Google connection and retry.",
    };
  }
}

export async function createAssignment(
  _previous: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const actor = await requireRole("admin", "owner");
  const value = parseAssignment(formData);
  const [assignee] = await db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.id, value.assignedTo))
    .limit(1);
  if (!assignee) invalidInput("Choose an existing member.");

  const id = crypto.randomUUID();
  const [created] = await db.batch([
    db.insert(assignments)
      .values({
        id,
        assignedTo: value.assignedTo,
        assignedBy: actor.id,
        title: value.title,
        description: value.description,
        startTime: new Date(value.startTime),
        endTime: new Date(value.endTime),
        status: value.status,
      })
      .returning(),
    db.insert(auditLogs).values({
      id: crypto.randomUUID(),
      actorId: actor.id,
      action: "assignment.created",
      targetId: id,
      details: { assignedTo: value.assignedTo, title: value.title },
    }),
  ]);
  const assignment = created[0];

  const result = await syncCalendar(assignment);
  revalidatePath("/portal");
  revalidatePath("/portal/schedule");
  revalidatePath("/portal/admin");
  return result;
}

export async function updateAssignment(
  _previous: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const actor = await requireRole("admin", "owner");
  const value = parseAssignment(formData);
  if (!value.id) invalidInput("An assignment ID is required.");

  const [existing] = await db
    .select()
    .from(assignments)
    .where(eq(assignments.id, value.id))
    .limit(1);
  if (!existing) invalidInput("That assignment no longer exists.");

  const [rows] = await db.batch([
    db.update(assignments)
      .set({
        assignedTo: value.assignedTo,
        title: value.title,
        description: value.description,
        startTime: new Date(value.startTime),
        endTime: new Date(value.endTime),
        status: value.status,
        googleEventId: existing.assignedTo === value.assignedTo ? existing.googleEventId : null,
        updatedAt: new Date(),
      })
      .where(eq(assignments.id, value.id!))
      .returning(),
    db.insert(auditLogs).values({
      id: crypto.randomUUID(),
      actorId: actor.id,
      action: "assignment.updated",
      targetId: value.id!,
      details: {
        previousAssignee: existing.assignedTo,
        assignedTo: value.assignedTo,
        title: value.title,
        status: value.status,
      },
    }),
  ]);
  const updated = rows[0];

  if (
    existing.assignedTo !== updated.assignedTo &&
    existing.googleEventId
  ) {
    try {
      const removal = await deleteCalendarAssignment(existing.assignedTo, existing.googleEventId);
      if (!removal.connected) throw new Error("Previous assignee is not connected to Calendar.");
    } catch (error) {
      console.error(
        "Axis previous Google Calendar event removal failed",
        error instanceof Error ? error.name : "UnknownError",
      );
      revalidatePath("/portal/admin");
      return {
        status: "error",
        message: "The assignment changed, but its old Calendar event could not be removed.",
      };
    }
  }

  const syncTarget = {
    ...updated,
    googleEventId:
      existing.assignedTo === updated.assignedTo ? existing.googleEventId : null,
  };
  const result = await syncCalendar(syncTarget);
  revalidatePath("/portal");
  revalidatePath("/portal/schedule");
  revalidatePath("/portal/admin");
  return result;
}

export async function deleteAssignment(
  _previous: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const actor = await requireRole("admin", "owner");
  const id = z.string().uuid().safeParse(textField(formData, "id"));
  if (!id.success) invalidInput("A valid assignment ID is required.");

  const [existing] = await db
    .select()
    .from(assignments)
    .where(eq(assignments.id, id.data))
    .limit(1);
  if (!existing) invalidInput("That assignment no longer exists.");

  await db.batch([
    db.delete(assignments).where(eq(assignments.id, existing.id)),
    db.insert(auditLogs).values({
      id: crypto.randomUUID(),
      actorId: actor.id,
      action: "assignment.deleted",
      targetId: existing.id,
      details: { assignedTo: existing.assignedTo, title: existing.title },
    }),
  ]);

  let result: ActionState = { status: "success", message: "Assignment deleted." };
  try {
    const calendarResult = await deleteCalendarAssignment(
      existing.assignedTo,
      existing.googleEventId,
    );
    if (calendarResult.connected) {
      result = {
        status: "success",
        message: "Assignment and its Google Calendar event were deleted.",
      };
    } else if (existing.googleEventId) {
      result = {
        status: "error",
        message: "The assignment was deleted, but its Calendar event could not be removed because the assignee is disconnected.",
      };
    }
  } catch (error) {
    console.error(
      "Axis Google Calendar event deletion failed",
      error instanceof Error ? error.name : "UnknownError",
    );
    result = {
      status: "error",
      message: "The assignment was deleted, but its Google Calendar event could not be removed.",
    };
  }

  revalidatePath("/portal");
  revalidatePath("/portal/schedule");
  revalidatePath("/portal/admin");
  return result;
}

const perkSchema = z.object({
  id: z.string().uuid().optional(),
  title: z.string().trim().min(3).max(140),
  description: z.string().trim().min(1).max(2000),
  redeemCodeOrUrl: z.string().trim().min(1).max(1000),
  minRole: z.enum(roleEnum.enumValues),
  isActive: z.boolean(),
});

export async function savePerk(
  _previous: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const actor = await requireRole("admin", "owner");
  const rawId = textField(formData, "id");
  const parsed = perkSchema.safeParse({
    id: rawId || undefined,
    title: textField(formData, "title"),
    description: textField(formData, "description"),
    redeemCodeOrUrl: textField(formData, "redeemCodeOrUrl"),
    minRole: textField(formData, "minRole"),
    isActive: textField(formData, "isActive") === "on",
  });
  if (!parsed.success) invalidInput("Complete all perk details before saving.");

  const id = parsed.data.id ?? crypto.randomUUID();
  const previous = parsed.data.id
    ? await db.select({ id: perks.id }).from(perks).where(eq(perks.id, id)).limit(1)
    : [];
  if (parsed.data.id && !previous[0]) invalidInput("That perk no longer exists.");

  await db.transaction(async (tx) => {
    if (parsed.data.id) {
      await tx
        .update(perks)
        .set({
          title: parsed.data.title,
          description: parsed.data.description,
          redeemCodeOrUrl: parsed.data.redeemCodeOrUrl,
          minRole: parsed.data.minRole,
          isActive: parsed.data.isActive,
          updatedAt: new Date(),
        })
        .where(eq(perks.id, id));
    } else {
      await tx.insert(perks).values({
        id,
        title: parsed.data.title,
        description: parsed.data.description,
        redeemCodeOrUrl: parsed.data.redeemCodeOrUrl,
        minRole: parsed.data.minRole,
        isActive: parsed.data.isActive,
      });
    }

    await tx.insert(auditLogs).values({
      id: crypto.randomUUID(),
      actorId: actor.id,
      action: parsed.data.id ? "perk.updated" : "perk.created",
      targetId: id,
      details: {
        title: parsed.data.title,
        minRole: parsed.data.minRole,
        isActive: parsed.data.isActive,
      },
    });
  });

  revalidatePath("/portal");
  revalidatePath("/portal/perks");
  revalidatePath("/portal/admin");
  return { status: "success", message: "Perk saved and recorded in the audit log." };
}

const roleChangeMap: Record<string, Role> = {
  "make-member": "member",
  "make-admin": "admin",
  "make-owner": "owner",
};

export async function changeMemberAccess(
  _previous: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const actor = await requireRole("owner");
  const parsed = z
    .object({
      targetId: z.string().uuid(),
      change: z.enum(["make-member", "make-admin", "make-owner"]),
    })
    .safeParse({
      targetId: textField(formData, "targetId"),
      change: textField(formData, "change"),
    });
  if (!parsed.success) invalidInput("Choose a member and a valid access change.");

  const nextRole = roleChangeMap[parsed.data.change];
  if (parsed.data.targetId === actor.id && nextRole !== "owner") {
    invalidInput("You cannot remove your own owner access.");
  }

  const [target] = await db
    .select({ id: users.id, role: users.role })
    .from(users)
    .where(eq(users.id, parsed.data.targetId))
    .limit(1);
  if (!target) invalidInput("That member no longer exists.");
  if (target.role === nextRole) invalidInput("That member already has this access level.");

  await db.transaction(async (tx) => {
    if (target.role === "owner" && nextRole !== "owner") {
      const [ownerCount] = await tx
        .select({ count: sql<number>`count(*)::int` })
        .from(users)
        .where(eq(users.role, "owner"));
      if (ownerCount.count < 2) {
        invalidInput("Axis must keep at least one owner.");
      }
    }

    await tx
      .update(users)
      .set({ role: nextRole, updatedAt: new Date() })
      .where(eq(users.id, target.id));
    await tx.insert(auditLogs).values({
      id: crypto.randomUUID(),
      actorId: actor.id,
      action: "role.changed",
      targetId: target.id,
      details: { from: target.role, to: nextRole },
    });
  });

  revalidatePath("/portal");
  revalidatePath("/portal/admin");
  return { status: "success", message: "Member access updated and recorded in the audit log." };
}

export async function setThreadPinned(formData: FormData) {
  await requireRole("admin", "owner");
  const parsed = z
    .object({ threadId: z.string().uuid(), pinned: z.enum(["true", "false"]) })
    .safeParse({
      threadId: textField(formData, "threadId"),
      pinned: textField(formData, "pinned"),
    });
  if (!parsed.success) invalidInput("Choose a valid discussion.");

  await db
    .update(forumThreads)
    .set({ isPinned: parsed.data.pinned === "true", updatedAt: new Date() })
    .where(eq(forumThreads.id, parsed.data.threadId));
  revalidatePath("/portal");
}

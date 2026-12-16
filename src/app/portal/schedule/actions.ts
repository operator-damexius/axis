"use server";

import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/db";
import { personalCalendarEvents } from "@/db/schema";
import { personalEventInput } from "@/lib/personal-calendar";
import { requireRole } from "@/lib/session";
import type { ActionState } from "@/app/actions";

export async function savePersonalEvent(_previous: ActionState, data: FormData): Promise<ActionState> {
  const actor = await requireRole("admin", "owner");
  if (data.get("actor") !== actor.id) {
    return { status: "error", message: "Your account changed. Reload the page before saving." };
  }
  const parsed = personalEventInput.safeParse({
    title: data.get("title"),
    startTime: data.get("startTime"),
    endTime: data.get("endTime"),
  });
  if (!parsed.success) {
    return { status: "error", message: "Enter a title and valid UTC times, with the end after the start." };
  }
  const rawId = data.get("id");
  const values = {
    title: parsed.data.title,
    startTime: new Date(parsed.data.startTime),
    endTime: new Date(parsed.data.endTime),
  };
  if (rawId) {
    const id = z.string().uuid().safeParse(rawId);
    if (!id.success) return { status: "error", message: "Invalid event." };
    const updated = await db.update(personalCalendarEvents)
      .set({ ...values, updatedAt: new Date() })
      .where(and(eq(personalCalendarEvents.id, id.data), eq(personalCalendarEvents.userId, actor.id)))
      .returning({ id: personalCalendarEvents.id });
    if (!updated.length) return { status: "error", message: "Event not found or access denied." };
  } else {
    await db.insert(personalCalendarEvents).values({
      id: crypto.randomUUID(),
      userId: actor.id,
      ...values,
    });
  }
  revalidatePath("/portal/schedule");
  return { status: "success", message: "Event saved to your Axis calendar." };
}

export async function deletePersonalEvent(_previous: ActionState, data: FormData): Promise<ActionState> {
  const actor = await requireRole("admin", "owner");
  if (data.get("actor") !== actor.id) {
    return { status: "error", message: "Your account changed. Reload the page before deleting." };
  }
  const id = z.string().uuid().safeParse(data.get("id"));
  if (!id.success) return { status: "error", message: "Invalid event." };
  const deleted = await db.delete(personalCalendarEvents)
    .where(and(eq(personalCalendarEvents.id, id.data), eq(personalCalendarEvents.userId, actor.id)))
    .returning({ id: personalCalendarEvents.id });
  if (!deleted.length) return { status: "error", message: "Event not found or access denied." };
  revalidatePath("/portal/schedule");
  return { status: "success", message: "Event deleted." };
}

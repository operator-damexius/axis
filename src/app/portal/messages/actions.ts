"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { chat } from "@/lib/chat";
import { ChatAccessError } from "@/lib/chat-store";

function field(data: FormData, name: string) {
  const value = data.get(name);
  if (typeof value !== "string") throw new Error(`Missing ${name}.`);
  return value;
}

function ensureEnabled() {
  if (process.env.CHAT_ENABLED !== "true") throw new Error("Chat is not enabled.");
}

export async function startDirect(_previous: string, data: FormData) {
  ensureEnabled();
  let conversationId: string;
  try {
    conversationId = await chat.createDirect(field(data, "actor"), field(data, "member"));
  } catch (error) {
    if (error instanceof ChatAccessError) return "This direct conversation is unavailable.";
    throw error;
  }
  redirect(`/portal/messages?conversation=${encodeURIComponent(conversationId)}`);
}

export async function startGroup(data: FormData) {
  ensureEnabled();
  const members = data.getAll("members");
  if (!members.every((member) => typeof member === "string")) {
    throw new Error("Choose valid members.");
  }
  const conversationId = await chat.createGroup(field(data, "actor"), field(data, "title"), members);
  redirect(`/portal/messages?conversation=${encodeURIComponent(conversationId)}`);
}

export async function sendMessage(data: FormData) {
  ensureEnabled();
  const conversationId = field(data, "conversation");
  await chat.sendMessage(field(data, "actor"), conversationId, field(data, "body"));
  revalidatePath("/portal/messages");
}

export async function editMessage(data: FormData) {
  ensureEnabled();
  await chat.editMessage(field(data, "actor"), field(data, "conversation"), field(data, "message"), field(data, "body"));
  revalidatePath("/portal/messages");
}

export async function deleteMessage(data: FormData) {
  ensureEnabled();
  await chat.deleteMessage(field(data, "actor"), field(data, "conversation"), field(data, "message"));
  revalidatePath("/portal/messages");
}

export async function blockMember(data: FormData) {
  ensureEnabled();
  await chat.blockMember(field(data, "actor"), field(data, "conversation"), field(data, "member"));
  revalidatePath("/portal/messages");
}

export async function unblockMember(data: FormData) {
  ensureEnabled();
  await chat.unblockMember(field(data, "actor"), field(data, "member"));
  revalidatePath("/portal/messages");
}

export async function reportMember(data: FormData) {
  ensureEnabled();
  await chat.reportMember(field(data, "actor"), field(data, "conversation"), field(data, "member"), field(data, "reason"));
  revalidatePath("/portal/admin");
}

export async function deleteDirect(data: FormData) {
  ensureEnabled();
  await chat.deleteDirect(field(data, "actor"), field(data, "conversation"));
  redirect("/portal/messages");
}

export async function removeGroup(data: FormData) {
  ensureEnabled();
  const actor = field(data, "actor");
  const conversationId = field(data, "conversation");
  if (field(data, "operation") === "delete") {
    await chat.deleteGroup(actor, conversationId);
  } else {
    await chat.leaveGroup(actor, conversationId);
  }
  redirect("/portal/messages");
}

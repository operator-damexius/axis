"use server";

import { redirect } from "next/navigation";
import { chat } from "@/lib/chat";

function field(data: FormData, name: string) {
  const value = data.get(name);
  if (typeof value !== "string") throw new Error(`Missing ${name}.`);
  return value;
}

function ensureEnabled() {
  if (process.env.CHAT_ENABLED !== "true") throw new Error("Chat is not enabled.");
}

export async function startDirect(data: FormData) {
  ensureEnabled();
  const conversationId = await chat.createDirect(field(data, "actor"), field(data, "member"));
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
  redirect(`/portal/messages?conversation=${encodeURIComponent(conversationId)}`);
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

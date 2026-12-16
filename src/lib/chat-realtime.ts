import "server-only";

import { createRealtime } from "@neon/realtime/server";
import { chatMessagesQuery } from "./chat-realtime-query";

export function sealChatMessages(actorId: string, conversationId: string) {
  const secret = process.env.NEON_REALTIME_SECRET;
  const databaseUrl = process.env.DATABASE_URL;
  if (!secret || !databaseUrl) throw new Error("Chat Realtime is not configured.");
  const database = decodeURIComponent(new URL(databaseUrl).pathname.slice(1));
  if (!database) throw new Error("Chat database name is missing.");

  return createRealtime({ secret, db: database }).seal({ query: chatMessagesQuery(actorId, conversationId) });
}

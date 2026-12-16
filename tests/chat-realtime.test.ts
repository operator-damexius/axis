import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { createRealtime } from "@neon/realtime/server";
import { createRealtimeClient } from "@neon/realtime/client";
import pg from "pg";
import { chatMessagesQuery } from "../src/lib/chat-realtime-query.ts";
import { createChatStore } from "../src/lib/chat-store.ts";

const databaseUrl = process.env.TEST_CHAT_DATABASE_URL;
const realtimeUrl = process.env.TEST_CHAT_REALTIME_URL;
const realtimeSecret = process.env.TEST_CHAT_REALTIME_SECRET;

test("live messages update only for members and disappear when membership is revoked", {
  skip: !(databaseUrl && realtimeUrl && realtimeSecret) && "Set isolated chat database and Realtime test variables",
  timeout: 90_000,
}, async () => {
  if (!databaseUrl || !realtimeUrl || !realtimeSecret) throw new Error("Missing isolated test settings.");
  const database = decodeURIComponent(new URL(databaseUrl).pathname.slice(1));
  const db = new pg.Client({ connectionString: databaseUrl });
  const realtime = createRealtime({ secret: realtimeSecret, db: database });
  const client = createRealtimeClient({ url: realtimeUrl });
  const store = createChatStore({ query: (text, values) => db.query(text, values) });
  const prefix = randomUUID();
  const owner = `${prefix}-owner`;
  const member = `${prefix}-member`;
  const outsider = `${prefix}-outsider`;
  const conversation = randomUUID();
  let subscribed = false;
  await db.connect();
  try {
    await db.query(
      "INSERT INTO users (id, name, email) VALUES ($1, 'Owner', $2), ($3, 'Member', $4), ($5, 'Outsider', $6)",
      [owner, `${owner}@example.invalid`, member, `${member}@example.invalid`, outsider, `${outsider}@example.invalid`],
    );
    await db.query(
      "INSERT INTO chat_conversations (id, type, title, created_by) VALUES ($1, 'group', 'Realtime test', $2)",
      [conversation, owner],
    );
    await db.query("INSERT INTO chat_members (conversation_id, user_id) VALUES ($1, $2), ($1, $3)", [conversation, owner, member]);
    const [memberSeal, outsiderSeal] = await Promise.all([
      realtime.seal({ query: chatMessagesQuery(member, conversation) }),
      realtime.seal({ query: chatMessagesQuery(outsider, conversation) }),
    ]);
    const memberSubscription = client.subscribe(memberSeal);
    const outsiderSubscription = client.subscribe(outsiderSeal);
    subscribed = true;
    await Promise.all([
      memberSubscription.awaitRows((rows) => rows.length === 0, 30_000),
      outsiderSubscription.awaitRows((rows) => rows.length === 0, 30_000),
    ]);
    const message = await store.sendMessage({ actorId: owner, conversationId: conversation, body: "Test live update" });
    await memberSubscription.awaitRows((rows) => rows.length === 1 && rows[0].body === "Test live update", 30_000);
    assert.deepEqual(outsiderSubscription.getSnapshot().data, []);
    await store.editMessage({ actorId: owner, conversationId: conversation, messageId: message.id, body: "Edited live update" });
    await memberSubscription.awaitRows((rows) => rows.length === 1 && rows[0].body === "Edited live update", 30_000);
    await store.deleteMessage({ actorId: owner, conversationId: conversation, messageId: message.id });
    await memberSubscription.awaitRows((rows) => rows.length === 0, 30_000);
    await store.sendMessage({ actorId: owner, conversationId: conversation, body: "Before revocation" });
    await memberSubscription.awaitRows((rows) => rows.length === 1, 30_000);
    await db.query("DELETE FROM chat_members WHERE conversation_id = $1 AND user_id = $2", [conversation, member]);
    await memberSubscription.awaitRows((rows) => rows.length === 0, 30_000);
    memberSubscription.unsubscribe();
    outsiderSubscription.unsubscribe();
  } finally {
    if (subscribed) client.close();
    await db.query("DELETE FROM users WHERE id = ANY($1::text[])", [[owner, member, outsider]]);
    await db.end();
  }
});

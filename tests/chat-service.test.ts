import assert from "node:assert/strict";
import test from "node:test";
import { createChatService } from "../src/lib/chat-service.ts";
import { createChatStore } from "../src/lib/chat-store.ts";

test("each chat operation checks the current session before accessing data", async () => {
  let actor = "first-user";
  let checks = 0;
  let queries = 0;
  const store = createChatStore({
    async query() {
      queries++;
      throw new Error("Unexpected database access");
    },
  });
  const chat = createChatService(store, async () => {
    checks++;
    return { id: actor };
  });
  const actions = [
    () => chat.listMembers("first-user", ""),
    () => chat.listConversations("first-user"),
    () => chat.createDirect("first-user", "other"),
    () => chat.createGroup("first-user", "Group", ["other"]),
    () => chat.listMessages("first-user", "conversation"),
    () => chat.listConversationMembers("first-user", "conversation"),
    () => chat.listBlocked("first-user"),
    () => chat.sendMessage("first-user", "conversation", "Hello"),
    () => chat.editMessage("first-user", "conversation", "message", "Edited"),
    () => chat.deleteMessage("first-user", "conversation", "message"),
    () => chat.blockMember("first-user", "conversation", "other"),
    () => chat.unblockMember("first-user", "other"),
    () => chat.reportMember("first-user", "conversation", "other", "Reason"),
    () => chat.deleteDirect("first-user", "conversation"),
    () => chat.deleteGroup("first-user", "conversation"),
    () => chat.leaveGroup("first-user", "conversation"),
  ];

  actor = "second-user";
  for (const action of actions) {
    await assert.rejects(action(), /account changed/i);
  }
  assert.equal(checks, actions.length);
  assert.equal(queries, 0);

  actor = "first-user";
  await assert.rejects(chat.listMessages("first-user", "conversation"), /Unexpected database access/);
  assert.equal(checks, actions.length + 1);
  assert.equal(queries, 1);
});

test("session lookup failures stop chat operations", async () => {
  let queries = 0;
  const store = createChatStore({
    async query() {
      queries++;
      throw new Error("Unexpected database access");
    },
  });
  const chat = createChatService(store, async () => {
    throw new Error("Sign in is required");
  });
  await assert.rejects(chat.sendMessage("first-user", "conversation", "Hello"), /Sign in is required/);
  assert.equal(queries, 0);
});

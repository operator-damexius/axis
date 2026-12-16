import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { neon } from "@neondatabase/serverless";
import pg, { type QueryResultRow } from "pg";
import { createNeonChatStore } from "../src/lib/chat-neon-store.ts";
import { createChatService } from "../src/lib/chat-service.ts";
import { ChatAccessError, createChatStore } from "../src/lib/chat-store.ts";

const connectionString = process.env.TEST_CHAT_DATABASE_URL;

test("chat operations enforce membership and group ownership", {
  skip: !connectionString && "Set TEST_CHAT_DATABASE_URL to an isolated test branch",
}, async () => {
  const client = new pg.Client({ connectionString });
  await client.connect();
  const store = createChatStore({
    async query<T extends QueryResultRow>(text: string, values: unknown[]) {
      return client.query<T>(text, values);
    },
  });

  const prefix = randomUUID();
  const [alice, bob, outsider] = ["a", "b", "c"].map((suffix) => `${prefix}-${suffix}`);

  try {
    await client.query("BEGIN");
    for (const id of [alice, bob, outsider]) {
      await client.query(
        "INSERT INTO users (id, name, email) VALUES ($1, 'Test', $2)",
        [id, `${id}@example.invalid`],
      );
    }

    const directId = await store.createDirect({ actorId: alice, otherId: bob });
    assert.equal(await store.createDirect({ actorId: bob, otherId: alice }), directId);
    assert.equal((await store.listConversationMembers({ actorId: alice, conversationId: directId })).length, 2);
    await assert.rejects(store.listConversationMembers({ actorId: outsider, conversationId: directId }), ChatAccessError);
    await assert.rejects(store.blockMember({ actorId: outsider, conversationId: directId, memberId: alice }), ChatAccessError);
    await assert.rejects(store.reportMember({ actorId: outsider, conversationId: directId, memberId: alice, reason: "No" }), ChatAccessError);
    await assert.rejects(store.reportMember({ actorId: alice, conversationId: directId, memberId: alice, reason: "No" }), ChatAccessError);
    await assert.rejects(store.reportMember({ actorId: alice, conversationId: directId, memberId: bob, reason: " " }));
    await store.reportMember({ actorId: alice, conversationId: directId, memberId: bob, reason: " Test report " });
    const reports = await client.query("SELECT reason FROM chat_reports WHERE reporter_id = $1 AND reported_id = $2", [alice, bob]);
    assert.equal(reports.rows[0].reason, "Test report");
    assert.deepEqual(await store.listConversations(outsider), []);
    assert.deepEqual(await store.listMessages({ actorId: alice, conversationId: directId }), []);
    await assert.rejects(store.listMessages({ actorId: outsider, conversationId: directId }), ChatAccessError);
    await assert.rejects(store.sendMessage({ actorId: outsider, conversationId: directId, body: "No" }), ChatAccessError);
    const sent = await store.sendMessage({ actorId: alice, conversationId: directId, body: " Hello " });
    const messages = await store.listMessages({ actorId: bob, conversationId: directId });
    assert.equal(messages.length, 1);
    assert.equal(messages[0].body, "Hello");
    assert.equal(messages[0].authorId, alice);
    await assert.rejects(store.editMessage({ actorId: bob, conversationId: directId, messageId: sent.id, body: "No" }), ChatAccessError);
    await assert.rejects(store.deleteMessage({ actorId: bob, conversationId: directId, messageId: sent.id }), ChatAccessError);
    await assert.rejects(store.editMessage({ actorId: outsider, conversationId: directId, messageId: sent.id, body: "No" }), ChatAccessError);
    await assert.rejects(store.deleteMessage({ actorId: outsider, conversationId: directId, messageId: sent.id }), ChatAccessError);
    await assert.rejects(store.editMessage({ actorId: alice, conversationId: directId, messageId: sent.id, body: " " }));
    await assert.rejects(store.editMessage({ actorId: alice, conversationId: directId, messageId: sent.id, body: "x".repeat(8001) }));
    await store.editMessage({ actorId: alice, conversationId: directId, messageId: sent.id, body: " Fixed " });
    assert.equal((await store.listMessages({ actorId: bob, conversationId: directId }))[0].body, "Fixed");
    await store.deleteMessage({ actorId: alice, conversationId: directId, messageId: sent.id });
    assert.deepEqual(await store.listMessages({ actorId: bob, conversationId: directId }), []);
    await assert.rejects(store.deleteMessage({ actorId: alice, conversationId: directId, messageId: sent.id }), ChatAccessError);
    await assert.rejects(store.deleteGroup({ actorId: alice, conversationId: directId }), ChatAccessError);

    await store.sendMessage({ actorId: bob, conversationId: directId, body: "Will be deleted for both" });
    await assert.rejects(store.createGroup({ actorId: alice, title: "Test", memberIds: ["missing"] }), /could not be found/);
    const groupId = await store.createGroup({ actorId: alice, title: "Group", memberIds: [bob] });
    await store.blockMember({ actorId: alice, conversationId: directId, memberId: bob });
    assert.deepEqual((await store.listBlocked(alice)).map((member) => member.id), [bob]);
    assert.deepEqual(await store.listBlocked(bob), []);
    await assert.rejects(store.sendMessage({ actorId: bob, conversationId: directId, body: "Blocked" }), ChatAccessError);
    await assert.rejects(store.sendMessage({ actorId: alice, conversationId: directId, body: "Blocked" }), ChatAccessError);
    await assert.rejects(store.createDirect({ actorId: bob, otherId: alice }), ChatAccessError);
    await store.blockMember({ actorId: bob, conversationId: directId, memberId: alice });
    await store.unblockMember({ actorId: alice, otherId: bob });
    await assert.rejects(store.sendMessage({ actorId: alice, conversationId: directId, body: "Still blocked" }), ChatAccessError);
    await store.blockMember({ actorId: alice, conversationId: directId, memberId: bob });
    await store.unblockMember({ actorId: bob, otherId: alice });
    await assert.rejects(store.deleteDirect({ actorId: outsider, conversationId: directId }), ChatAccessError);
    await assert.rejects(store.deleteDirect({ actorId: alice, conversationId: groupId }), ChatAccessError);
    await store.deleteDirect({ actorId: bob, conversationId: directId });
    await assert.rejects(store.listMessages({ actorId: alice, conversationId: directId }), ChatAccessError);
    assert.equal((await client.query("SELECT count(*)::int AS count FROM chat_messages WHERE conversation_id = $1", [directId])).rows[0].count, 0);
    await assert.rejects(store.createDirect({ actorId: alice, otherId: bob }), ChatAccessError);
    const groupMessage = await store.sendMessage({ actorId: bob, conversationId: groupId, body: "Before leaving" });
    await store.unblockMember({ actorId: alice, otherId: bob });
    const newDirectId = await store.createDirect({ actorId: alice, otherId: bob });
    assert.notEqual(newDirectId, directId);
    assert.deepEqual(await store.listMessages({ actorId: bob, conversationId: newDirectId }), []);
    await assert.rejects(store.editMessage({ actorId: bob, conversationId: newDirectId, messageId: groupMessage.id, body: "No" }), ChatAccessError);
    await assert.rejects(store.deleteMessage({ actorId: bob, conversationId: newDirectId, messageId: groupMessage.id }), ChatAccessError);
    await assert.rejects(store.deleteGroup({ actorId: bob, conversationId: groupId }), ChatAccessError);
    await assert.rejects(store.leaveGroup({ actorId: alice, conversationId: groupId }), ChatAccessError);
    await store.leaveGroup({ actorId: bob, conversationId: groupId });
    await assert.rejects(store.editMessage({ actorId: bob, conversationId: groupId, messageId: groupMessage.id, body: "No" }), ChatAccessError);
    await assert.rejects(store.deleteMessage({ actorId: bob, conversationId: groupId, messageId: groupMessage.id }), ChatAccessError);
    await assert.rejects(store.listMessages({ actorId: bob, conversationId: groupId }), ChatAccessError);
    await assert.rejects(store.sendMessage({ actorId: bob, conversationId: groupId, body: "No" }), ChatAccessError);
    await store.deleteGroup({ actorId: alice, conversationId: groupId });
    await assert.rejects(store.listMessages({ actorId: alice, conversationId: groupId }), ChatAccessError);
  } finally {
    await client.query("ROLLBACK");
    await client.end();
  }
});

test("concurrent direct creation and group departure remain safe", {
  skip: !connectionString && "Set TEST_CHAT_DATABASE_URL to an isolated test branch",
}, async () => {
  const first = new pg.Client({ connectionString });
  const second = new pg.Client({ connectionString });
  await first.connect();
  await second.connect();
  const store = (client: pg.Client) => createChatStore({
    async query<T extends QueryResultRow>(text: string, values: unknown[]) {
      return client.query<T>(text, values);
    },
  });

  const prefix = randomUUID();
  const owner = `${prefix}-owner`;
  const member = `${prefix}-member`;
  let transactionOpen = false;
  try {
    const pid = await second.query<{ pid: number }>("SELECT pg_backend_pid() AS pid");
    await first.query(
      "INSERT INTO users (id, name, email) VALUES ($1, 'Test', $2), ($3, 'Test', $4)",
      [owner, `${owner}@example.invalid`, member, `${member}@example.invalid`],
    );
    const [firstDirect, secondDirect] = await Promise.all([
      store(first).createDirect({ actorId: owner, otherId: member }),
      store(second).createDirect({ actorId: member, otherId: owner }),
    ]);
    assert.equal(firstDirect, secondDirect);
    const conversationId = await store(first).createGroup({
      actorId: owner, title: "Race test", memberIds: [member],
    });
    await first.query("BEGIN");
    transactionOpen = true;
    await store(first).blockMember({ actorId: owner, conversationId: firstDirect, memberId: member });
    const blockedSend = store(second).sendMessage({ actorId: member, conversationId: firstDirect, body: "Too late" })
      .then(() => null, (error: unknown) => error);
    let blockWaiting = false;
    for (let attempt = 0; attempt < 50 && !blockWaiting; attempt++) {
      const state = await first.query<{ blocked: boolean }>(
        "SELECT cardinality(pg_blocking_pids($1)) > 0 AS blocked", [pid.rows[0].pid],
      );
      blockWaiting = state.rows[0].blocked;
      if (!blockWaiting) await new Promise((resolve) => setTimeout(resolve, 50));
    }
    assert.ok(blockWaiting, "send should wait for the pending block");
    await first.query("COMMIT");
    transactionOpen = false;
    assert.ok(await blockedSend instanceof ChatAccessError);
    await store(first).unblockMember({ actorId: owner, otherId: member });
    await first.query("BEGIN");
    transactionOpen = true;
    await store(first).blockMember({ actorId: owner, conversationId: firstDirect, memberId: member });
    const blockedCreate = store(second).createDirect({ actorId: member, otherId: owner })
      .then(() => null, (error: unknown) => error);
    let createWaiting = false;
    for (let attempt = 0; attempt < 50 && !createWaiting; attempt++) {
      const state = await first.query<{ blocked: boolean }>(
        "SELECT cardinality(pg_blocking_pids($1)) > 0 AS blocked", [pid.rows[0].pid],
      );
      createWaiting = state.rows[0].blocked;
      if (!createWaiting) await new Promise((resolve) => setTimeout(resolve, 50));
    }
    assert.ok(createWaiting, "direct creation should wait for the pending block");
    await first.query("COMMIT");
    transactionOpen = false;
    assert.ok(await blockedCreate instanceof ChatAccessError);
    await first.query("BEGIN");
    transactionOpen = true;
    await store(first).leaveGroup({ actorId: member, conversationId });
    const pending = store(second).sendMessage({ actorId: member, conversationId, body: "Too late" })
      .then(() => null, (error: unknown) => error);

    let blocked = false;
    for (let attempt = 0; attempt < 50 && !blocked; attempt++) {
      const result = await first.query<{ blocked: boolean }>(
        "SELECT cardinality(pg_blocking_pids($1)) > 0 AS blocked",
        [pid.rows[0].pid],
      );
      blocked = result.rows[0].blocked;
      if (!blocked) await new Promise((resolve) => setTimeout(resolve, 50));
    }
    assert.ok(blocked, "send should wait for the pending membership deletion");
    await first.query("COMMIT");
    transactionOpen = false;
    assert.ok(await pending instanceof ChatAccessError);
    assert.deepEqual(await store(first).listMessages({ actorId: owner, conversationId }), []);

    for (const operation of ["edit", "delete"] as const) {
      const group = await store(first).createGroup({ actorId: owner, title: "Mutation race", memberIds: [member] });
      const message = await store(first).sendMessage({ actorId: member, conversationId: group, body: "Original" });
      await first.query("BEGIN");
      transactionOpen = true;
      await store(first).leaveGroup({ actorId: member, conversationId: group });
      const change = operation === "edit"
        ? store(second).editMessage({ actorId: member, conversationId: group, messageId: message.id, body: "Changed" })
        : store(second).deleteMessage({ actorId: member, conversationId: group, messageId: message.id });
      const result = change.then(() => null, (error: unknown) => error);
      let mutationBlocked = false;
      for (let attempt = 0; attempt < 50 && !mutationBlocked; attempt++) {
        const state = await first.query<{ blocked: boolean }>(
          "SELECT cardinality(pg_blocking_pids($1)) > 0 AS blocked",
          [pid.rows[0].pid],
        );
        mutationBlocked = state.rows[0].blocked;
        if (!mutationBlocked) await new Promise((resolve) => setTimeout(resolve, 50));
      }
      assert.ok(mutationBlocked, `${operation} should wait for membership deletion`);
      await first.query("COMMIT");
      transactionOpen = false;
      assert.ok(await result instanceof ChatAccessError);
      assert.equal((await store(first).listMessages({ actorId: owner, conversationId: group }))[0].body, "Original");
    }
  } finally {
    if (transactionOpen) await first.query("ROLLBACK");
    await first.query("DELETE FROM users WHERE id = ANY($1::text[])", [[owner, member]]);
    await first.end();
    await second.end();
  }
});

test("session-bound chat works with the Neon HTTP driver", {
  skip: !connectionString && "Set TEST_CHAT_DATABASE_URL to an isolated test branch",
}, async () => {
  if (!connectionString) throw new Error("Missing test database URL");
  const client = new pg.Client({ connectionString });
  await client.connect();
  const prefix = randomUUID();
  const alice = `${prefix}-alice`;
  const bob = `${prefix}-bob`;
  let actorId = alice;
  const chat = createChatService(createNeonChatStore(neon(connectionString)), async () => ({ id: actorId }));
  try {
    await client.query(
      "INSERT INTO users (id, name, email) VALUES ($1, 'Test', $2), ($3, 'Test', $4)",
      [alice, `${alice}@example.invalid`, bob, `${bob}@example.invalid`],
    );
    const conversationId = await chat.createDirect(alice, bob);
    const inbox = await chat.listConversations(alice);
    assert.ok(inbox.some((item) => item.id === conversationId && item.type === "direct"));
    assert.ok((await chat.listMembers(alice, "Test")).some((member) => member.id === bob));
    const matches = await chat.listMembers(alice, `literal%${prefix}`);
    assert.equal(matches.length, 0);
    const sent = await chat.sendMessage(alice, conversationId, "Hello over HTTP");
    assert.equal(sent.authorId, alice);
    assert.ok(sent.createdAt instanceof Date);
    actorId = bob;
    await assert.rejects(chat.sendMessage(alice, conversationId, "Wrong account"), /account changed/i);
    const messages = await chat.listMessages(bob, conversationId);
    assert.equal(messages.length, 1);
    assert.equal(messages[0].body, "Hello over HTTP");
    assert.equal(messages[0].authorName, "Test");
    assert.ok(messages[0].createdAt instanceof Date);
    await chat.blockMember(bob, conversationId, alice);
    actorId = alice;
    await assert.rejects(chat.sendMessage(alice, conversationId, "Blocked over HTTP"), ChatAccessError);
    actorId = bob;
    await chat.unblockMember(bob, alice);
    actorId = alice;
    await chat.editMessage(alice, conversationId, sent.id, "Edited over HTTP");
    actorId = bob;
    assert.equal((await chat.listMessages(bob, conversationId))[0].body, "Edited over HTTP");
    actorId = alice;
    await chat.deleteMessage(alice, conversationId, sent.id);
    actorId = bob;
    assert.deepEqual(await chat.listMessages(bob, conversationId), []);
    actorId = alice;
    const groupId = await chat.createGroup(alice, "HTTP group", [bob]);
    actorId = bob;
    await chat.sendMessage(bob, groupId, "Group message");
    await chat.leaveGroup(bob, groupId);
    await assert.rejects(chat.listMessages(bob, groupId), ChatAccessError);
    actorId = alice;
    assert.equal((await chat.listMessages(alice, groupId))[0].body, "Group message");
    await chat.deleteGroup(alice, groupId);
  } finally {
    await client.query("DELETE FROM users WHERE id = ANY($1::text[])", [[alice, bob]]);
    await client.end();
  }
});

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
    assert.deepEqual(await store.listConversations(outsider), []);
    assert.deepEqual(await store.listMessages({ actorId: alice, conversationId: directId }), []);
    await assert.rejects(store.listMessages({ actorId: outsider, conversationId: directId }), ChatAccessError);
    await assert.rejects(store.sendMessage({ actorId: outsider, conversationId: directId, body: "No" }), ChatAccessError);
    await store.sendMessage({ actorId: alice, conversationId: directId, body: " Hello " });
    const messages = await store.listMessages({ actorId: bob, conversationId: directId });
    assert.equal(messages.length, 1);
    assert.equal(messages[0].body, "Hello");
    assert.equal(messages[0].authorId, alice);
    await assert.rejects(store.deleteGroup({ actorId: alice, conversationId: directId }), ChatAccessError);

    await assert.rejects(store.createGroup({ actorId: alice, title: "Test", memberIds: ["missing"] }), /could not be found/);
    const groupId = await store.createGroup({ actorId: alice, title: "Group", memberIds: [bob] });
    await assert.rejects(store.deleteGroup({ actorId: bob, conversationId: groupId }), ChatAccessError);
    await assert.rejects(store.leaveGroup({ actorId: alice, conversationId: groupId }), ChatAccessError);
    await store.leaveGroup({ actorId: bob, conversationId: groupId });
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

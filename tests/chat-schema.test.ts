import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import pg from "pg";

const connectionString = process.env.TEST_CHAT_DATABASE_URL;

test("chat schema enforces conversation and message invariants", {
  skip: !connectionString && "Set TEST_CHAT_DATABASE_URL to an isolated test branch",
}, async () => {
  const client = new pg.Client({ connectionString });
  await client.connect();
  const prefix = randomUUID();
  const first = `${prefix}-a`;
  const second = `${prefix}-b`;
  const direct = `${prefix}-direct`;
  const group = `${prefix}-group`;

  async function expectConstraintFailure(query: string, values: unknown[]) {
    await client.query("SAVEPOINT constraint_check");
    try {
      await assert.rejects(client.query(query, values), (error: unknown) => {
        return error instanceof Error && "code" in error &&
          (error.code === "23505" || error.code === "23514");
      });
    } finally {
      await client.query("ROLLBACK TO SAVEPOINT constraint_check");
      await client.query("RELEASE SAVEPOINT constraint_check");
    }
  }

  try {
    await client.query("BEGIN");
    await client.query(
      "INSERT INTO users (id, name, email) VALUES ($1, 'Test', $2), ($3, 'Test', $4)",
      [first, `${first}@example.invalid`, second, `${second}@example.invalid`],
    );
    await client.query(
      "INSERT INTO chat_conversations (id, type, created_by, direct_user_low, direct_user_high) VALUES ($1, 'direct', $2, $2, $3)",
      [direct, first, second],
    );
    await expectConstraintFailure(
      "INSERT INTO chat_conversations (id, type, created_by, direct_user_low, direct_user_high) VALUES ($1, 'direct', $2, $2, $3)",
      [`${prefix}-duplicate`, first, second],
    );
    await expectConstraintFailure(
      "INSERT INTO chat_conversations (id, type, created_by, direct_user_low, direct_user_high) VALUES ($1, 'direct', $2, $3, $2)",
      [`${prefix}-reversed`, first, second],
    );
    await expectConstraintFailure(
      "INSERT INTO chat_conversations (id, type, title, created_by) VALUES ($1, 'group', '   ', $2)",
      [group, first],
    );
    await client.query(
      "INSERT INTO chat_conversations (id, type, title, created_by) VALUES ($1, 'group', 'Test group', $2)",
      [group, first],
    );
    await client.query(
      "INSERT INTO chat_members (conversation_id, user_id) VALUES ($1, $2)",
      [group, first],
    );
    await expectConstraintFailure(
      "UPDATE chat_members SET last_read_at = now() WHERE conversation_id = $1 AND user_id = $2",
      [group, first],
    );
    await expectConstraintFailure(
      "INSERT INTO chat_messages (id, conversation_id, author_id, body) VALUES ($1, $2, $3, '   ')",
      [`${prefix}-blank`, group, first],
    );
    await client.query(
      "INSERT INTO chat_messages (id, conversation_id, author_id, body) VALUES ($1, $2, $3, 'Hello')",
      [`${prefix}-message`, group, first],
    );
    await client.query("DELETE FROM chat_conversations WHERE id = $1", [group]);
    const remaining = await client.query(
      "SELECT (SELECT count(*) FROM chat_members WHERE conversation_id = $1)::int AS members, (SELECT count(*) FROM chat_messages WHERE conversation_id = $1)::int AS messages",
      [group],
    );
    assert.deepEqual(remaining.rows[0], { members: 0, messages: 0 });
  } finally {
    await client.query("ROLLBACK");
    await client.end();
  }
});

import { randomUUID } from "node:crypto";
import { z } from "zod";

type Database = {
  query: (text: string, values: unknown[]) => Promise<{ rows: unknown[] }>;
};

const conversationIdRow = z.object({ id: z.string() });
const databaseDate = z.union([z.date(), z.string().pipe(z.coerce.date())]);
const chatMessageRow = z.object({
  id: z.string(),
  conversationId: z.string(),
  authorId: z.string(),
  body: z.string(),
  createdAt: databaseDate,
});
const nullableChatMessageRow = z.object({
  id: z.string().nullable(),
  conversationId: z.string().nullable(),
  authorId: z.string().nullable(),
  body: z.string().nullable(),
  createdAt: databaseDate.nullable(),
  authorName: z.string().nullable(),
});
const displayChatMessageRow = chatMessageRow.extend({ authorName: z.string() });
export type ChatMessage = z.infer<typeof chatMessageRow>;
const memberRow = z.object({
  id: z.string(),
  name: z.string(),
  username: z.string().nullable(),
});
const conversationRow = z.object({
  id: z.string(),
  type: z.enum(["direct", "group"]),
  title: z.string(),
  createdBy: z.string(),
  lastBody: z.string().nullable(),
  lastAt: databaseDate.nullable(),
});
export type ChatMember = z.infer<typeof memberRow>;
export type ChatConversation = z.infer<typeof conversationRow>;

const id = z.string().min(1).max(200);
const conversation = z.object({ actorId: id, conversationId: id }).strict();
const direct = z.object({ actorId: id, otherId: id }).strict();
const group = z.object({
  actorId: id,
  title: z.string().trim().min(1).max(120),
  memberIds: z.array(id).min(1).max(25),
}).strict();
const message = conversation.extend({
  body: z.string().trim().min(1).max(8000),
}).strict();

export class ChatAccessError extends Error {
  constructor() {
    super("Conversation not found or access denied.");
  }
}

export function createChatStore(db: Database) {
  return {
    async listMembers(actorId: string, search: string) {
      id.parse(actorId);
      const term = z.string().trim().max(100).parse(search);
      const { rows } = await db.query(
        `SELECT id, name, username FROM users
         WHERE id <> $1 AND (name ILIKE $2 ESCAPE '\\' OR username ILIKE $2 ESCAPE '\\')
         ORDER BY name, id LIMIT 100`,
        [actorId, `%${term.replace(/[\\%_]/g, "\\$&")}%`],
      );
      return z.array(memberRow).parse(rows);
    },

    async listConversations(actorId: string) {
      id.parse(actorId);
      const { rows } = await db.query(
        `SELECT c.id, c.type, c.created_by AS "createdBy",
                CASE WHEN c.type = 'group' THEN c.title ELSE other.name END AS title,
                latest.body AS "lastBody", latest.created_at AS "lastAt"
         FROM chat_members mine
         JOIN chat_conversations c ON c.id = mine.conversation_id
         LEFT JOIN users other ON other.id = CASE
           WHEN c.direct_user_low = $1 THEN c.direct_user_high
           ELSE c.direct_user_low END
         LEFT JOIN LATERAL (
           SELECT body, created_at FROM chat_messages
           WHERE conversation_id = c.id ORDER BY created_at DESC, id DESC LIMIT 1
         ) latest ON true
         WHERE mine.user_id = $1
         ORDER BY COALESCE(latest.created_at, c.created_at) DESC, c.id DESC
         LIMIT 100`,
        [actorId],
      );
      return z.array(conversationRow).parse(rows);
    },

    async createDirect(input: z.input<typeof direct>) {
      const { actorId, otherId } = direct.parse(input);
      if (actorId === otherId) throw new Error("Choose another member.");
      const { rows } = await db.query(
        `WITH pair AS (
           SELECT LEAST($1::text, $2::text) AS low, GREATEST($1::text, $2::text) AS high
           WHERE EXISTS (SELECT 1 FROM users WHERE id = $1)
             AND EXISTS (SELECT 1 FROM users WHERE id = $2)
         ), conversation AS (
           INSERT INTO chat_conversations (id, type, created_by, direct_user_low, direct_user_high)
           SELECT $3, 'direct', $1, low, high FROM pair
           ON CONFLICT (direct_user_low, direct_user_high)
           DO UPDATE SET direct_user_low = EXCLUDED.direct_user_low
           RETURNING id
         ), membership AS (
           INSERT INTO chat_members (conversation_id, user_id)
           SELECT conversation.id, member.user_id
           FROM conversation CROSS JOIN (VALUES ($1::text), ($2::text)) AS member(user_id)
           ON CONFLICT DO NOTHING
         )
         SELECT id FROM conversation`,
        [actorId, otherId, randomUUID()],
      );
      if (!rows[0]) throw new Error("Member not found.");
      return conversationIdRow.parse(rows[0]).id;
    },

    async createGroup(input: z.input<typeof group>) {
      const { actorId, title, memberIds } = group.parse(input);
      const participants = [...new Set([actorId, ...memberIds])];
      if (participants.length < 2) throw new Error("Choose at least one other member.");
      const { rows } = await db.query(
        `WITH eligible AS (
           SELECT id FROM users WHERE id = ANY($3::text[])
         ), conversation AS (
           INSERT INTO chat_conversations (id, type, title, created_by)
           SELECT $4, 'group', $2, $1
           WHERE (SELECT count(*) FROM eligible) = cardinality($3::text[])
           RETURNING id
         ), membership AS (
           INSERT INTO chat_members (conversation_id, user_id)
           SELECT conversation.id, eligible.id FROM conversation CROSS JOIN eligible
         )
         SELECT id FROM conversation`,
        [actorId, title, participants, randomUUID()],
      );
      if (!rows[0]) throw new Error("One or more members could not be found.");
      return conversationIdRow.parse(rows[0]).id;
    },

    async listMessages(input: z.input<typeof conversation>) {
      const { actorId, conversationId } = conversation.parse(input);
      const { rows } = await db.query(
        `SELECT m.id, m.conversation_id AS "conversationId", m.author_id AS "authorId",
                m.body, m.created_at AS "createdAt", m.author_name AS "authorName"
         FROM chat_members member
         LEFT JOIN LATERAL (
           SELECT msg.id, msg.conversation_id, msg.author_id, msg.body, msg.created_at,
                  author.name AS author_name
           FROM chat_messages msg JOIN users author ON author.id = msg.author_id
           WHERE msg.conversation_id = member.conversation_id
           ORDER BY msg.created_at DESC, msg.id DESC LIMIT 50
         ) m ON true
         WHERE member.user_id = $1 AND member.conversation_id = $2
         ORDER BY m.created_at DESC, m.id DESC`,
        [actorId, conversationId],
      );
      if (!rows.length) throw new ChatAccessError();
      return rows.flatMap((value) => {
        const row = nullableChatMessageRow.parse(value);
        if (row.id === null) return [];
        return [displayChatMessageRow.parse(row)];
      });
    },

    async sendMessage(input: z.input<typeof message>) {
      const { actorId, conversationId, body } = message.parse(input);
      const { rows } = await db.query(
        `WITH authorized AS (
           SELECT conversation_id, user_id FROM chat_members
           WHERE user_id = $1 AND conversation_id = $2
           FOR UPDATE
         )
         INSERT INTO chat_messages (id, conversation_id, author_id, body)
         SELECT $3, authorized.conversation_id, authorized.user_id, $4
         FROM authorized
         RETURNING id, conversation_id AS "conversationId", author_id AS "authorId",
                   body, created_at AS "createdAt"`,
        [actorId, conversationId, randomUUID(), body],
      );
      if (!rows[0]) throw new ChatAccessError();
      return chatMessageRow.parse(rows[0]);
    },

    async deleteGroup(input: z.input<typeof conversation>) {
      const { actorId, conversationId } = conversation.parse(input);
      const { rows } = await db.query(
        `DELETE FROM chat_conversations c
         WHERE c.id = $2 AND c.type = 'group' AND c.created_by = $1
           AND EXISTS (
             SELECT 1 FROM chat_members m
             WHERE m.conversation_id = c.id AND m.user_id = $1
           )
         RETURNING c.id`,
        [actorId, conversationId],
      );
      if (!rows[0]) throw new ChatAccessError();
    },

    async leaveGroup(input: z.input<typeof conversation>) {
      const { actorId, conversationId } = conversation.parse(input);
      const { rows } = await db.query(
        `DELETE FROM chat_members m USING chat_conversations c
         WHERE m.conversation_id = c.id AND c.id = $2 AND m.user_id = $1
           AND c.type = 'group' AND c.created_by <> $1
         RETURNING m.conversation_id AS id`,
        [actorId, conversationId],
      );
      if (!rows[0]) throw new ChatAccessError();
    },
  };
}

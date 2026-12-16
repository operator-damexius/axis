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
const conversationMemberRow = memberRow.extend({ bio: z.string().nullable() });
export type ConversationMember = z.infer<typeof conversationMemberRow>;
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
const messageTarget = conversation.extend({ messageId: id }).strict();
const messageEdit = messageTarget.extend({ body: message.shape.body }).strict();
const target = conversation.extend({ memberId: id }).strict();
const report = target.extend({ reason: z.string().trim().min(1).max(1000) }).strict();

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
         ), allowed AS (
           INSERT INTO chat_direct_blocks (user_low, user_high)
           SELECT low, high FROM pair
           ON CONFLICT (user_low, user_high) DO UPDATE
           SET low_blocked = chat_direct_blocks.low_blocked
           WHERE NOT chat_direct_blocks.low_blocked AND NOT chat_direct_blocks.high_blocked
           RETURNING user_low AS low, user_high AS high
         ), conversation AS (
           INSERT INTO chat_conversations (id, type, created_by, direct_user_low, direct_user_high)
           SELECT $3, 'direct', $1, low, high FROM allowed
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
      if (!rows[0]) throw new ChatAccessError();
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

    async listConversationMembers(input: z.input<typeof conversation>) {
      const { actorId, conversationId } = conversation.parse(input);
      const { rows } = await db.query(
        `SELECT u.id, u.name, u.username, u.bio FROM chat_members mine
         JOIN chat_members member ON member.conversation_id = mine.conversation_id
         JOIN users u ON u.id = member.user_id
         WHERE mine.user_id = $1 AND mine.conversation_id = $2
         ORDER BY u.name, u.id`,
        [actorId, conversationId],
      );
      if (!rows.length) throw new ChatAccessError();
      return z.array(conversationMemberRow).parse(rows);
    },

    async listBlocked(actorId: string) {
      id.parse(actorId);
      const { rows } = await db.query(
        `SELECT u.id, u.name, u.username FROM chat_direct_blocks b
         JOIN users u ON u.id = CASE WHEN b.user_low = $1 THEN b.user_high ELSE b.user_low END
         WHERE (b.user_low = $1 AND b.low_blocked) OR (b.user_high = $1 AND b.high_blocked)
         ORDER BY u.name, u.id`,
        [actorId],
      );
      return z.array(memberRow).parse(rows);
    },

    async sendMessage(input: z.input<typeof message>) {
      const { actorId, conversationId, body } = message.parse(input);
      const { rows } = await db.query(
        `WITH authorized AS (
           SELECT conversation_id, user_id FROM chat_members
           WHERE user_id = $1 AND conversation_id = $2
           FOR UPDATE
         ), direct_pair AS (
           SELECT c.direct_user_low AS low, c.direct_user_high AS high
           FROM authorized a JOIN chat_conversations c ON c.id = a.conversation_id
           WHERE c.type = 'direct'
         ), allowed AS (
           INSERT INTO chat_direct_blocks (user_low, user_high)
           SELECT low, high FROM direct_pair
           ON CONFLICT (user_low, user_high) DO UPDATE
           SET low_blocked = chat_direct_blocks.low_blocked
           WHERE NOT chat_direct_blocks.low_blocked AND NOT chat_direct_blocks.high_blocked
           RETURNING user_low
         )
         INSERT INTO chat_messages (id, conversation_id, author_id, body)
         SELECT $3, authorized.conversation_id, authorized.user_id, $4
         FROM authorized JOIN chat_conversations c ON c.id = authorized.conversation_id
         WHERE c.type = 'group' OR EXISTS (SELECT 1 FROM allowed)
         RETURNING id, conversation_id AS "conversationId", author_id AS "authorId",
                   body, created_at AS "createdAt"`,
        [actorId, conversationId, randomUUID(), body],
      );
      if (!rows[0]) throw new ChatAccessError();
      return chatMessageRow.parse(rows[0]);
    },

    async blockMember(input: z.input<typeof target>) {
      const { actorId, conversationId, memberId } = target.parse(input);
      const { rows } = await db.query(
        `INSERT INTO chat_direct_blocks (user_low, user_high, low_blocked, high_blocked)
         SELECT LEAST($1::text, $3::text), GREATEST($1::text, $3::text),
                $1::text < $3::text, $1::text > $3::text
         FROM chat_conversations c
         JOIN chat_members mine ON mine.conversation_id = c.id AND mine.user_id = $1
         JOIN chat_members other ON other.conversation_id = c.id AND other.user_id = $3
         WHERE c.id = $2 AND c.type = 'direct' AND $1 <> $3
         ON CONFLICT (user_low, user_high) DO UPDATE
         SET low_blocked = chat_direct_blocks.low_blocked OR EXCLUDED.low_blocked,
             high_blocked = chat_direct_blocks.high_blocked OR EXCLUDED.high_blocked
         RETURNING user_low`,
        [actorId, conversationId, memberId],
      );
      if (!rows[0]) throw new ChatAccessError();
    },

    async unblockMember(input: z.input<typeof direct>) {
      const { actorId, otherId } = direct.parse(input);
      const { rows } = await db.query(
        `UPDATE chat_direct_blocks
         SET low_blocked = CASE WHEN user_low = $1 THEN false ELSE low_blocked END,
             high_blocked = CASE WHEN user_high = $1 THEN false ELSE high_blocked END
         WHERE user_low = LEAST($1::text, $2::text) AND user_high = GREATEST($1::text, $2::text)
           AND ((user_low = $1 AND low_blocked) OR (user_high = $1 AND high_blocked))
         RETURNING user_low`,
        [actorId, otherId],
      );
      if (!rows[0]) throw new ChatAccessError();
    },

    async reportMember(input: z.input<typeof report>) {
      const { actorId, conversationId, memberId, reason } = report.parse(input);
      const { rows } = await db.query(
        `INSERT INTO chat_reports (id, reporter_id, reported_id, reason)
         SELECT $4, mine.user_id, other.user_id, $5
         FROM chat_members mine
         JOIN chat_members other ON other.conversation_id = mine.conversation_id
         WHERE mine.user_id = $1 AND mine.conversation_id = $2
           AND other.user_id = $3 AND mine.user_id <> other.user_id
         RETURNING id`,
        [actorId, conversationId, memberId, randomUUID(), reason],
      );
      if (!rows[0]) throw new ChatAccessError();
    },

    async deleteDirect(input: z.input<typeof conversation>) {
      const { actorId, conversationId } = conversation.parse(input);
      const { rows } = await db.query(
        `DELETE FROM chat_conversations c
         WHERE c.id = $2 AND c.type = 'direct'
           AND EXISTS (SELECT 1 FROM chat_members m WHERE m.conversation_id = c.id AND m.user_id = $1)
         RETURNING c.id`,
        [actorId, conversationId],
      );
      if (!rows[0]) throw new ChatAccessError();
    },

    async editMessage(input: z.input<typeof messageEdit>) {
      const { actorId, conversationId, messageId, body } = messageEdit.parse(input);
      const { rows } = await db.query(
        `WITH authorized AS MATERIALIZED (
           SELECT conversation_id, user_id FROM chat_members
           WHERE user_id = $1 AND conversation_id = $2
           FOR UPDATE
         )
         UPDATE chat_messages msg SET body = $4
         FROM authorized
         WHERE msg.id = $3 AND msg.conversation_id = authorized.conversation_id
           AND msg.author_id = authorized.user_id
         RETURNING msg.id`,
        [actorId, conversationId, messageId, body],
      );
      if (!rows[0]) throw new ChatAccessError();
    },

    async deleteMessage(input: z.input<typeof messageTarget>) {
      const { actorId, conversationId, messageId } = messageTarget.parse(input);
      const { rows } = await db.query(
        `WITH authorized AS MATERIALIZED (
           SELECT conversation_id, user_id FROM chat_members
           WHERE user_id = $1 AND conversation_id = $2
           FOR UPDATE
         )
         DELETE FROM chat_messages msg USING authorized
         WHERE msg.id = $3 AND msg.conversation_id = authorized.conversation_id
           AND msg.author_id = authorized.user_id
         RETURNING msg.id`,
        [actorId, conversationId, messageId],
      );
      if (!rows[0]) throw new ChatAccessError();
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

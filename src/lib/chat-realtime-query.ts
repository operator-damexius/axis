import { rawSql } from "@neon/realtime/server";

export type LiveChatMessage = {
  id: string;
  conversation_id: string;
  author_id: string;
  body: string;
  created_at: Date;
  author_name: string;
};

export function chatMessagesQuery(actorId: string, conversationId: string) {
  return rawSql<LiveChatMessage>(
    `SELECT msg.id, msg.conversation_id, msg.author_id, msg.body, msg.created_at,
            author.name AS author_name
     FROM chat_messages msg
     JOIN chat_members member ON member.conversation_id = msg.conversation_id
     JOIN users author ON author.id = msg.author_id
     WHERE member.user_id = $1 AND msg.conversation_id = $2
     ORDER BY msg.created_at DESC, msg.id DESC LIMIT 50`,
    [actorId, conversationId],
  );
}

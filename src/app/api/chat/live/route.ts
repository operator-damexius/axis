import { z } from "zod";
import { chat } from "@/lib/chat";
import { ChatAccessError } from "@/lib/chat-store";
import { sealChatMessages } from "@/lib/chat-realtime";
import { getCurrentActor } from "@/lib/session";

export async function POST(request: Request) {
  if (process.env.CHAT_ENABLED !== "true" || process.env.CHAT_REALTIME_ENABLED !== "true") {
    return new Response("Not found", { status: 404 });
  }
  const actor = await getCurrentActor();
  if (!actor) return new Response("Sign in required", { status: 401 });
  let input: unknown;
  try {
    input = await request.json();
  } catch (error) {
    if (error instanceof SyntaxError) return new Response("Invalid request", { status: 400 });
    throw error;
  }
  const parsed = z.object({
    actorId: z.string().min(1).max(200),
    conversationId: z.string().min(1).max(200),
  }).strict().safeParse(input);
  if (!parsed.success) return new Response("Invalid request", { status: 400 });
  if (actor.id !== parsed.data.actorId) return new Response("Account changed", { status: 409 });
  try {
    await chat.listMessages(actor.id, parsed.data.conversationId);
  } catch (error) {
    if (error instanceof ChatAccessError) return new Response("Conversation unavailable", { status: 403 });
    throw error;
  }
  const sealed = await sealChatMessages(actor.id, parsed.data.conversationId);
  return Response.json(sealed, { headers: { "Cache-Control": "no-store" } });
}

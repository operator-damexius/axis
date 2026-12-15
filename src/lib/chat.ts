import "server-only";

import { client } from "@/db";
import { createNeonChatStore } from "@/lib/chat-neon-store";
import { createChatService } from "@/lib/chat-service";
import { requireActor } from "@/lib/session";

export const chat = createChatService(createNeonChatStore(client), requireActor);

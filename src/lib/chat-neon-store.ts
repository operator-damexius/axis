import type { NeonQueryFunction } from "@neondatabase/serverless";
import { createChatStore } from "./chat-store.ts";

export function createNeonChatStore(client: NeonQueryFunction<false, false>) {
  return createChatStore({
    async query(text, values) {
      const rows = await client.query(text, values);
      return { rows };
    },
  });
}

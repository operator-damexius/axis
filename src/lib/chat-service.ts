import type { createChatStore } from "./chat-store.ts";

type ChatStore = ReturnType<typeof createChatStore>;

export function createChatService(
  store: ChatStore,
  requireActor: () => Promise<{ id: string }>,
) {
  async function actorIdFor(expectedActorId: string) {
    const actor = await requireActor();
    if (actor.id !== expectedActorId) {
      throw new Error("Your account changed. Reload the page before using chat.");
    }
    return actor.id;
  }

  return {
    async listMembers(expectedActorId: string, search: string) {
      return store.listMembers(await actorIdFor(expectedActorId), search);
    },
    async listConversations(expectedActorId: string) {
      return store.listConversations(await actorIdFor(expectedActorId));
    },
    async createDirect(expectedActorId: string, otherId: string) {
      const actorId = await actorIdFor(expectedActorId);
      return store.createDirect({ actorId, otherId });
    },
    async createGroup(expectedActorId: string, title: string, memberIds: string[]) {
      const actorId = await actorIdFor(expectedActorId);
      return store.createGroup({ actorId, title, memberIds });
    },
    async listMessages(expectedActorId: string, conversationId: string) {
      const actorId = await actorIdFor(expectedActorId);
      return store.listMessages({ actorId, conversationId });
    },
    async sendMessage(expectedActorId: string, conversationId: string, body: string) {
      const actorId = await actorIdFor(expectedActorId);
      return store.sendMessage({ actorId, conversationId, body });
    },
    async deleteGroup(expectedActorId: string, conversationId: string) {
      const actorId = await actorIdFor(expectedActorId);
      return store.deleteGroup({ actorId, conversationId });
    },
    async leaveGroup(expectedActorId: string, conversationId: string) {
      const actorId = await actorIdFor(expectedActorId);
      return store.leaveGroup({ actorId, conversationId });
    },
  };
}

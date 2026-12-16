"use client";

import { createRealtimeClient, type SealedLiveQuery } from "@neon/realtime/client";
import { RealtimeProvider, useLiveQuery } from "@neon/realtime-react";
import { useCallback, useEffect, useState } from "react";
import type { LiveChatMessage } from "@/lib/chat-realtime-query";
import { MessageHistory, MessageItem } from "./messages-ui";

type Props = { actorId: string; conversationId: string; url: string };

function LiveRows({
  actorId, conversationId, sealed, refresh,
}: Props & {
  sealed: SealedLiveQuery<LiveChatMessage>;
  refresh: () => Promise<SealedLiveQuery<LiveChatMessage>>;
}) {
  const { data, status, error } = useLiveQuery(sealed, { refreshQuery: refresh });
  if (status === "error") return <p className="messages-error" role="alert">Live updates stopped: {error?.message ?? "connection failed"}. Refresh the page to retry.</p>;
  if (!data) return <p className="messages-muted" role="status">Connecting to live messages…</p>;
  return (
    <>
      {status !== "live" && <p className="messages-muted" role="status">Reconnecting to live messages…</p>}
      <MessageHistory conversationId={conversationId} latestMessageId={data[0]?.id}>
        {data.length === 50 && <p className="messages-muted">Showing the latest 50 messages.</p>}
        {data.length === 0 ? <p className="messages-muted">No messages yet. Say hello to get started.</p> :
          [...data].reverse().map((message) => (
            <MessageItem key={message.id} id={message.id} actorId={actorId} conversationId={conversationId}
              authorId={message.author_id} authorName={message.author_name} body={message.body} createdAt={message.created_at} />
          ))}
      </MessageHistory>
    </>
  );
}

export function LiveHistory({ actorId, conversationId, url }: Props) {
  const [client] = useState(() => createRealtimeClient({ url }));
  const [sealed, setSealed] = useState<SealedLiveQuery<LiveChatMessage>>();
  const [failure, setFailure] = useState("");

  const refresh = useCallback(async () => {
    const response = await fetch("/api/chat/live", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      cache: "no-store",
      body: JSON.stringify({ actorId, conversationId }),
    });
    if (response.status === 401 || response.status === 409) {
      window.location.reload();
      throw new Error("Your session changed.");
    }
    if (response.status === 403) {
      throw new Error("You no longer have access to this conversation.");
    }
    if (!response.ok) throw new Error("Could not connect to live messages.");
    return await response.json() as SealedLiveQuery<LiveChatMessage>;
  }, [actorId, conversationId]);

  useEffect(() => {
    let active = true;
    refresh().then(
      (query) => { if (active) setSealed(query); },
      (error: unknown) => { if (active) setFailure(error instanceof Error ? error.message : "Could not connect."); },
    );
    return () => { active = false; };
  }, [refresh]);

  useEffect(() => {
    const check = () => {
      refresh().catch((error: unknown) => {
        setFailure(error instanceof Error ? error.message : "Could not verify access.");
      });
    };
    const timer = window.setInterval(check, 30_000);
    window.addEventListener("focus", check);
    return () => { window.clearInterval(timer); window.removeEventListener("focus", check); };
  }, [refresh]);

  if (failure) return <p className="messages-error" role="alert">{failure} Refresh the page to retry.</p>;
  if (!sealed) return <p className="messages-muted" role="status">Connecting to live messages…</p>;
  return (
    <RealtimeProvider client={client}>
      <LiveRows actorId={actorId} conversationId={conversationId} url={url} sealed={sealed} refresh={refresh} />
    </RealtimeProvider>
  );
}

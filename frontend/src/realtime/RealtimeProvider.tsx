import { useQueryClient } from "@tanstack/react-query";
import { type ReactNode, useEffect, useState } from "react";
import { io, type Socket } from "socket.io-client";
import {
  allChannelMembersKey,
  channelMembersQuery,
  channelsQuery,
  refreshChannels,
  removeChannel,
} from "../api/channels";
import { applyMessage, applyUser } from "../api/messages";
import { membersQuery, workspaceKey, workspacesQuery } from "../api/workspaces";
import { useSetUser, useUser } from "../auth/auth-context";
import type { ClientToServerEvents, ServerToClientEvents } from "./events";

const RETRY_MS = 3000;

/** サーバーからの配信を受け取り、画面のデータに反映する */
export function RealtimeProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const userId = useUser().id;
  const setUser = useSetUser();
  const [offline, setOffline] = useState(false);

  useEffect(() => {
    const socket: Socket<ServerToClientEvents, ClientToServerEvents> = io({
      forceNew: true,
    });
    let timer: number | undefined;
    // サーバーが断ったり切ったりしたときは自動でつなぎ直さないため、間を空けて試す
    const retryLater = () => {
      timer = window.setTimeout(() => socket.connect(), RETRY_MS);
    };

    socket.on("ready", () => {
      setOffline(false);
      // つながっていなかった間の変更は届かないため、すべて取り直す
      void queryClient.invalidateQueries();
    });
    socket.on("disconnect", () => {
      setOffline(true);
      if (!socket.active) retryLater();
    });
    socket.on("connect_error", (error) => {
      if (error.message === "UNAUTHORIZED") {
        window.location.assign("/login");
        return;
      }
      setOffline(true);
      if (!socket.active) retryLater();
    });

    const refreshList = () =>
      queryClient.invalidateQueries({ queryKey: workspacesQuery.queryKey });
    socket.on("workspace:joined", refreshList);
    socket.on("workspace:removed", ({ workspaceId }) => {
      // 一覧から消すと、開いていた画面は選択画面へ移動する(WorkspaceLayout)
      queryClient.setQueryData(workspacesQuery.queryKey, (list) =>
        list?.filter(({ id }) => id !== workspaceId),
      );
      queryClient.removeQueries({ queryKey: workspaceKey(workspaceId) });
      void refreshList();
    });
    // キックでは、チャンネルの参加者と、DMで相手に送れるかも変わる
    socket.on("workspace:members-changed", ({ workspaceId }) => {
      for (const queryKey of [
        membersQuery(workspaceId).queryKey,
        allChannelMembersKey(workspaceId),
        channelsQuery(workspaceId).queryKey,
      ]) {
        void queryClient.invalidateQueries({ queryKey });
      }
    });
    socket.on("channel:created", ({ workspaceId }) =>
      refreshChannels(queryClient, workspaceId),
    );
    socket.on("channel:joined", ({ workspaceId }) => {
      refreshChannels(queryClient, workspaceId);
      // 再開したDMでは、開いたままの会話の参加者も変わっている
      void queryClient.invalidateQueries({
        queryKey: allChannelMembersKey(workspaceId),
      });
    });
    socket.on("channel:members-changed", ({ workspaceId, channelId }) =>
      queryClient.invalidateQueries({
        queryKey: channelMembersQuery(workspaceId, channelId).queryKey,
      }),
    );
    socket.on("channel:deleted", ({ workspaceId, channelId }) =>
      removeChannel(queryClient, workspaceId, channelId),
    );
    // 未読の件数は自分で計算せず、チャンネルの一覧ごと取り直す
    const refreshUnread = (workspaceId: string) =>
      void queryClient.invalidateQueries({
        queryKey: channelsQuery(workspaceId).queryKey,
      });
    socket.on("unread:changed", ({ workspaceId }) =>
      refreshUnread(workspaceId),
    );
    // メッセージは数が多いため、取り直さずに、届いた1件だけを反映する
    socket.on("message:created", ({ workspaceId, message }) => {
      applyMessage(queryClient, workspaceId, message, true);
      // 返信の中のメンションは、unread:changed で届く
      if (!message.parentId && message.author.id !== userId) {
        refreshUnread(workspaceId);
      }
    });
    socket.on("message:updated", ({ workspaceId, message }) =>
      applyMessage(queryClient, workspaceId, message, false),
    );
    socket.on("message:deleted", ({ workspaceId, message }) => {
      applyMessage(queryClient, workspaceId, message, false);
      refreshUnread(workspaceId);
    });
    // プロフィールの変更。一覧は取り直し、メッセージは書き換える
    socket.on("user:updated", ({ user }) => {
      if (user.id === userId) setUser(user);
      applyUser(queryClient, user);
      void queryClient.invalidateQueries({
        predicate: ({ queryKey }) =>
          queryKey[0] === "workspace" &&
          ["members", "channels", "channel-members"].includes(
            String(queryKey[2]),
          ),
      });
    });

    return () => {
      window.clearTimeout(timer);
      socket.off();
      socket.disconnect();
    };
  }, [queryClient, userId, setUser]);

  return (
    <>
      {offline && (
        <output className="fixed inset-x-0 top-0 z-50 bg-amber-100 py-1 text-center text-sm text-amber-900">
          再接続しています
        </output>
      )}
      {children}
    </>
  );
}

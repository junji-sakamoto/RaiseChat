import { useQueryClient } from "@tanstack/react-query";
import { type ReactNode, useEffect, useState } from "react";
import { io, type Socket } from "socket.io-client";
import {
  channelMembersQuery,
  refreshChannels,
  removeChannel,
} from "../api/channels";
import { workspaceKey, workspacesQuery } from "../api/workspaces";
import type { ClientToServerEvents, ServerToClientEvents } from "./events";

const RETRY_MS = 3000;

/** サーバーからの配信を受け取り、変わったデータを取り直す */
export function RealtimeProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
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
    // キックでは、チャンネルの参加者も変わる。中のデータをまとめて取り直す
    socket.on("workspace:members-changed", ({ workspaceId }) =>
      queryClient.invalidateQueries({ queryKey: workspaceKey(workspaceId) }),
    );
    for (const name of ["channel:created", "channel:joined"] as const) {
      socket.on(name, ({ workspaceId }) =>
        refreshChannels(queryClient, workspaceId),
      );
    }
    socket.on("channel:members-changed", ({ workspaceId, channelId }) =>
      queryClient.invalidateQueries({
        queryKey: channelMembersQuery(workspaceId, channelId).queryKey,
      }),
    );
    socket.on("channel:deleted", ({ workspaceId, channelId }) =>
      removeChannel(queryClient, workspaceId, channelId),
    );

    return () => {
      window.clearTimeout(timer);
      socket.off();
      socket.disconnect();
    };
  }, [queryClient]);

  return (
    <>
      {offline && (
        <output className="fixed inset-x-0 top-0 z-10 bg-amber-100 py-1 text-center text-sm text-amber-900">
          再接続しています
        </output>
      )}
      {children}
    </>
  );
}

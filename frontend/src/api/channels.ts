import { type QueryClient, queryOptions } from "@tanstack/react-query";
import type { CreateChannelInput } from "../channels/channel-schema";
import { request } from "./client";
import type { BrowseChannel, ChannelMember, ChannelSummary } from "./types";
import { workspaceKey } from "./workspaces";

/** 参加中のチャンネル */
export const channelsQuery = (workspaceId: string) =>
  queryOptions({
    queryKey: [...workspaceKey(workspaceId), "channels"],
    queryFn: () =>
      request<ChannelSummary[]>(`/api/workspaces/${workspaceId}/channels`),
  });

/** パブリックチャンネルの一覧 */
export const browseQuery = (workspaceId: string) =>
  queryOptions({
    queryKey: [...workspaceKey(workspaceId), "browse"],
    queryFn: () =>
      request<BrowseChannel[]>(
        `/api/workspaces/${workspaceId}/channels/browse`,
      ),
  });

/** ワークスペースの中の、すべてのチャンネルの参加者 */
export const allChannelMembersKey = (workspaceId: string) =>
  [...workspaceKey(workspaceId), "channel-members"] as const;

export const channelMembersQuery = (workspaceId: string, channelId: string) =>
  queryOptions({
    queryKey: [...allChannelMembersKey(workspaceId), channelId],
    queryFn: () =>
      request<ChannelMember[]>(`/api/channels/${channelId}/members`),
  });

export const channelsApi = {
  create: (workspaceId: string, body: CreateChannelInput) =>
    request<ChannelSummary>(`/api/workspaces/${workspaceId}/channels`, {
      method: "POST",
      body,
    }),
  delete: (channelId: string) =>
    request<void>(`/api/channels/${channelId}`, { method: "DELETE" }),
  join: (channelId: string) =>
    request<ChannelSummary>(`/api/channels/${channelId}/join`, {
      method: "POST",
    }),
  /** messageId まで読んだことにする。返信のIDなら、そのスレッドのメンションだけが既読になる */
  read: (channelId: string, messageId: string) =>
    request<void>(`/api/channels/${channelId}/read`, {
      method: "POST",
      body: { messageId },
    }),
  invite: (channelId: string, userId: string) =>
    request<void>(`/api/channels/${channelId}/members`, {
      method: "POST",
      body: { userId },
    }),
  /** DMを開く。なければ作られる */
  openDm: (workspaceId: string, userId: string) =>
    request<ChannelSummary>(`/api/workspaces/${workspaceId}/dms`, {
      method: "POST",
      body: { userId },
    }),
};

/** チャンネルの一覧(参加中と、探す画面)を取り直す */
export function refreshChannels(
  queryClient: QueryClient,
  workspaceId: string,
): void {
  for (const { queryKey } of [
    channelsQuery(workspaceId),
    browseQuery(workspaceId),
  ]) {
    void queryClient.invalidateQueries({ queryKey });
  }
}

/** 参加したチャンネルや開いたDMを一覧に加える。取り直しを待たずに、すぐ開けるようにする */
export async function addChannel(
  queryClient: QueryClient,
  workspaceId: string,
  channel: ChannelSummary,
): Promise<void> {
  const { queryKey } = channelsQuery(workspaceId);
  // 取得の途中だった古い一覧で、上書きされないようにする
  await queryClient.cancelQueries({ queryKey });
  queryClient.setQueryData(queryKey, (list = []) =>
    list.some(({ id }) => id === channel.id)
      ? // 再開したDMは、相手の状態が変わっている
        list.map((current) => (current.id === channel.id ? channel : current))
      : [...list, channel],
  );
  refreshChannels(queryClient, workspaceId);
}

/** 削除されたチャンネルを一覧から消す。開いていた画面は general へ移動する(ChannelPage) */
export function removeChannel(
  queryClient: QueryClient,
  workspaceId: string,
  channelId: string,
): void {
  queryClient.setQueryData(channelsQuery(workspaceId).queryKey, (list) =>
    list?.filter(({ id }) => id !== channelId),
  );
  refreshChannels(queryClient, workspaceId);
}

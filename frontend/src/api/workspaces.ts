import { queryOptions } from "@tanstack/react-query";
import type {
  CreateWorkspaceInput,
  InviteMemberInput,
} from "../workspaces/workspace-schema";
import { request } from "./client";
import type { ChannelSummary, WorkspaceMember, WorkspaceSummary } from "./types";

/**
 * 取得したデータの名札と取り方。
 * 名札は前から順に含む関係なので、["workspace", ID] を指定すると、その中のすべてが対象になる。
 */
export const workspacesQuery = queryOptions({
  queryKey: ["workspaces"],
  queryFn: () => request<WorkspaceSummary[]>("/api/workspaces"),
});

export const workspaceKey = (workspaceId: string) =>
  ["workspace", workspaceId] as const;

export const membersQuery = (workspaceId: string) =>
  queryOptions({
    queryKey: [...workspaceKey(workspaceId), "members"],
    queryFn: () =>
      request<WorkspaceMember[]>(`/api/workspaces/${workspaceId}/members`),
  });

export const channelsQuery = (workspaceId: string) =>
  queryOptions({
    queryKey: [...workspaceKey(workspaceId), "channels"],
    queryFn: () =>
      request<ChannelSummary[]>(`/api/workspaces/${workspaceId}/channels`),
  });

export const workspacesApi = {
  create: (body: CreateWorkspaceInput) =>
    request<WorkspaceSummary>("/api/workspaces", { method: "POST", body }),
  invite: (workspaceId: string, body: InviteMemberInput) =>
    request<{ id: string }>(`/api/workspaces/${workspaceId}/members`, {
      method: "POST",
      body,
    }),
  kick: (workspaceId: string, userId: string) =>
    request<void>(`/api/workspaces/${workspaceId}/members/${userId}`, {
      method: "DELETE",
    }),
};

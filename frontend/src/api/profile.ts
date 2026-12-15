import type { ProfileInput } from "../profile/profile-schema";
import { request } from "./client";
import type { Me } from "./types";

export const profileApi = {
  update: (body: ProfileInput) =>
    request<Me>("/api/me", { method: "PATCH", body }),
  setAvatar: (file: File) => {
    const body = new FormData();
    body.append("file", file);
    return request<Me>("/api/me/avatar", { method: "PUT", body });
  },
  removeAvatar: () => request<Me>("/api/me/avatar", { method: "DELETE" }),
};

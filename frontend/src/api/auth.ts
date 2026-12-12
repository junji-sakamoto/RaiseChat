import { request } from "./client";
import type { Me } from "./types";

type Account = { loginId: string; password: string };

export const authApi = {
  me: () => request<Me>("/api/me"),
  login: (body: Account) =>
    request<{ id: string }>("/api/auth/login", { method: "POST", body }),
  register: (body: Account) =>
    request<{ id: string }>("/api/auth/register", { method: "POST", body }),
  logout: () => request<void>("/api/auth/logout", { method: "POST" }),
};

import { createContext, useContext } from "react";
import type { Me } from "../api/types";

export type AuthState =
  | { status: "loading" }
  | { status: "error" }
  | { status: "ready"; user: Me | null };

export const AuthContext = createContext<AuthState | null>(null);

/** 本人の情報を書き換える。プロフィールを変えたときに使う */
export const SetUserContext = createContext<((user: Me) => void) | null>(null);

export function useAuth(): AuthState {
  const value = useContext(AuthContext);
  if (!value) throw new Error("useAuth は AuthProvider の中で使ってください");
  return value;
}

export function useSetUser(): (user: Me) => void {
  const value = useContext(SetUserContext);
  if (!value) throw new Error("useSetUser は AuthProvider の中で使ってください");
  return value;
}

/** ログインが必要な画面(RequireAuthの中)で、本人の情報を受け取る */
export function useUser(): Me {
  const auth = useAuth();
  if (auth.status !== "ready" || !auth.user) {
    throw new Error("useUser は RequireAuth の中で使ってください");
  }
  return auth.user;
}

import { type ReactNode, useCallback, useEffect, useState } from "react";
import { authApi } from "../api/auth";
import { ApiError } from "../api/client";
import type { Me } from "../api/types";
import { AuthContext, type AuthState, SetUserContext } from "./auth-context";

/**
 * 画面を開いたときに、ログイン中かをサーバーに確かめ、全画面に伝える。
 * ログインとログアウトの後はページごと読み込み直すので、ここで確かめ直す。
 */
export function AuthProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AuthState>({ status: "loading" });

  useEffect(() => {
    let ignore = false;
    authApi
      .me()
      .then((user): AuthState => ({ status: "ready", user }))
      .catch(
        (error: unknown): AuthState =>
          error instanceof ApiError && error.status === 401
            ? { status: "ready", user: null }
            : { status: "error" },
      )
      .then((next) => {
        if (!ignore) setState(next);
      });
    return () => {
      ignore = true;
    };
  }, []);

  // ログイン中のときだけ書き換える。別の人の情報が届いても使わない
  const setUser = useCallback(
    (user: Me) =>
      setState((current) =>
        current.status === "ready" && current.user?.id === user.id
          ? { status: "ready", user }
          : current,
      ),
    [],
  );

  return (
    <AuthContext value={state}>
      <SetUserContext value={setUser}>{children}</SetUserContext>
    </AuthContext>
  );
}

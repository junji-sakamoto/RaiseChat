import { type ReactNode, useEffect, useState } from "react";
import { authApi } from "../api/auth";
import { ApiError } from "../api/client";
import { AuthContext, type AuthState } from "./auth-context";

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

  return <AuthContext value={state}>{children}</AuthContext>;
}

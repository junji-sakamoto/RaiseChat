import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import type { Me } from "@/lib/api-types";
import { findSession, SESSION_COOKIE } from "@/server/auth/session";

/** 画面で使う。ログインしていなければ null */
export const getCurrentUser = cache(async (): Promise<Me | null> => {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  return (await findSession(token))?.user ?? null;
});

/** ログインが必要な画面で使う。ログインしていなければログイン画面へ移動する */
export async function requireUser(): Promise<Me> {
  return (await getCurrentUser()) ?? redirect("/login");
}

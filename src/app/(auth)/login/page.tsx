import type { Metadata } from "next";
import { AuthForm } from "@/components/auth-form";

export const metadata: Metadata = { title: "ログイン | RaiseChat" };

export default function LoginPage() {
  return <AuthForm mode="login" />;
}

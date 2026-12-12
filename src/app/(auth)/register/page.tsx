import type { Metadata } from "next";
import { AuthForm } from "@/components/auth-form";

export const metadata: Metadata = { title: "新規登録 | RaiseChat" };

export default function RegisterPage() {
  return <AuthForm mode="register" />;
}

"use client";

import Link from "next/link";
import { type FormEvent, useState } from "react";
import type { ApiErrorBody } from "@/lib/api-types";
import { loginSchema, registerSchema } from "@/lib/auth-schema";

const TEXT = {
  login: {
    title: "ログイン",
    submit: "ログイン",
    question: "アカウントがない場合は",
    link: { href: "/register", label: "新規登録" },
  },
  register: {
    title: "新規登録",
    submit: "登録する",
    question: "登録済みの場合は",
    link: { href: "/login", label: "ログイン" },
  },
} as const;

type Errors = { message?: string; fields?: Record<string, string> };

export function AuthForm({ mode }: { mode: keyof typeof TEXT }) {
  const [errors, setErrors] = useState<Errors>({});
  const [pending, setPending] = useState(false);
  const text = TEXT[mode];

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = Object.fromEntries(new FormData(event.currentTarget));

    // 同じルールをサーバーでも必ず確認する。ここでは早く知らせるために使う
    const schema = mode === "register" ? registerSchema : loginSchema;
    const result = schema.safeParse(values);
    if (!result.success) {
      const fields: Record<string, string> = {};
      for (const issue of result.error.issues) {
        fields[issue.path.join(".")] ??= issue.message;
      }
      setErrors({ fields });
      return;
    }

    setErrors({});
    setPending(true);
    try {
      const response = await fetch(`/api/auth/${mode}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(result.data),
      });
      if (response.ok) {
        // ページごと読み込み直し、ログイン前の表示を残さない
        // eslint-disable-next-line @next/next/no-location-assign-relative-destination
        window.location.assign("/workspaces");
        return;
      }
      const { error } = (await response.json()) as ApiErrorBody;
      setErrors(
        error.fields ? { fields: error.fields } : { message: error.message },
      );
    } catch {
      setErrors({
        message: "通信できませんでした。接続を確認して、もう一度試してください",
      });
    }
    setPending(false);
  }

  return (
    <>
      <h1 className="mt-2 text-center text-slate-600">{text.title}</h1>
      <form onSubmit={handleSubmit} noValidate className="mt-6 space-y-5">
        <Field
          name="loginId"
          label="ユーザーID"
          autoComplete="username"
          hint={
            mode === "register"
              ? "半角の英小文字、数字、_ で3〜20文字。後から変更できません"
              : undefined
          }
          error={errors.fields?.loginId}
        />
        <Field
          name="password"
          label="パスワード"
          type="password"
          autoComplete={mode === "register" ? "new-password" : "current-password"}
          hint={
            mode === "register" ? "半角の英数字と記号で8〜72文字" : undefined
          }
          error={errors.fields?.password}
        />
        {errors.message && (
          <p role="alert" className="text-sm text-red-700">
            {errors.message}
          </p>
        )}
        <button
          type="submit"
          disabled={pending}
          className="w-full rounded bg-slate-900 px-4 py-2 font-medium text-white hover:bg-slate-700 disabled:opacity-60"
        >
          {pending ? "送信中…" : text.submit}
        </button>
      </form>
      <p className="mt-6 text-center text-sm text-slate-600">
        {text.question}
        <Link href={text.link.href} className="ml-1 text-blue-700 underline">
          {text.link.label}
        </Link>
      </p>
    </>
  );
}

function Field({
  name,
  label,
  type = "text",
  autoComplete,
  hint,
  error,
}: {
  name: string;
  label: string;
  type?: "text" | "password";
  autoComplete: string;
  hint?: string;
  error?: string;
}) {
  return (
    <div>
      <label htmlFor={name} className="block text-sm font-medium">
        {label}
      </label>
      <input
        id={name}
        name={name}
        type={type}
        autoComplete={autoComplete}
        autoCapitalize="none"
        spellCheck={false}
        aria-invalid={Boolean(error)}
        aria-describedby={error || hint ? `${name}-note` : undefined}
        className="mt-1 w-full rounded border border-slate-300 px-3 py-2 aria-invalid:border-red-600"
      />
      {(error || hint) && (
        <p
          id={`${name}-note`}
          role={error ? "alert" : undefined}
          className={`mt-1 text-sm ${error ? "text-red-700" : "text-slate-500"}`}
        >
          {error ?? hint}
        </p>
      )}
    </div>
  );
}

import { Link } from "react-router";
import { authApi } from "../api/auth";
import { loginSchema, registerSchema } from "../auth/auth-schema";
import { announceSessionChange } from "../auth/session-sync";
import { Field } from "../forms/Field";
import { useFormSubmit } from "../forms/use-form-submit";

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

export function AuthForm({ mode }: { mode: keyof typeof TEXT }) {
  const text = TEXT[mode];
  const { errors, pending, handleSubmit } = useFormSubmit(
    mode === "register" ? registerSchema : loginSchema,
    async (values) => {
      await authApi[mode](values);
      // 開いている他のタブも、新しい人の表示に読み込み直させる
      announceSessionChange();
      // ページごと読み込み直し、ログイン前の表示を残さない
      window.location.assign("/workspaces");
      // 移動が終わるまで「送信中」のままにし、二重に送らせない
      await new Promise(() => {});
    },
  );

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
        <Link to={text.link.href} className="ml-1 text-blue-700 underline">
          {text.link.label}
        </Link>
      </p>
    </>
  );
}

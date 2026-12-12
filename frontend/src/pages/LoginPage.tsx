import { AuthForm } from "../components/AuthForm";

export function LoginPage() {
  return (
    <>
      <title>ログイン | RaiseChat</title>
      <AuthForm mode="login" />
    </>
  );
}

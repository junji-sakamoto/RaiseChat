/**
 * 送信元のサイトが、このアプリ自身かを確かめる。
 * 別のサイトが、ログイン中の利用者になりすまして送信するのを防ぐ。
 */
export function isSameOrigin(
  origin: string | null | undefined,
  host: string | null | undefined,
): boolean {
  if (!origin || !host || !URL.canParse(origin)) return false;
  return new URL(origin).host === host.toLowerCase();
}

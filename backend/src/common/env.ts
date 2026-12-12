import { z } from "zod";

const envSchema = z.object({
  DATABASE_URL: z.url({
    protocol: /^postgres(ql)?$/,
    error: "postgresql:// で始まる接続先を設定してください",
  }),
  // データベースの証明書の場所。backendフォルダからの相対パスでもよい
  DATABASE_CA_FILE: z.string().min(1).optional(),
  // 待ち受ける範囲。開発中は自分のPCからだけ、公開先では外からも受ける(0.0.0.0)
  HOST: z.string().min(1).default("127.0.0.1"),
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
});

export type Env = z.infer<typeof envSchema>;

/** 環境変数を検証する。値そのものは秘密の場合があるため、エラーには含めない。 */
export function parseEnv(source: Record<string, string | undefined>): Env {
  const result = envSchema.safeParse(source);
  if (!result.success) {
    const details = result.error.issues
      .map((issue) => `- ${issue.path.join(".")}: ${issue.message}`)
      .join("\n");
    throw new Error(
      `環境変数の設定に問題があります。.env.example を参考に .env を確認してください。\n${details}`,
    );
  }
  return result.data;
}

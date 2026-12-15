import { z } from "zod";

/**
 * 接続先の形の間違いを探し、直し方を返す。
 * 形が崩れたままPrismaに渡すと、パスワードがデータベース名の一部としてログに出ることがある。
 */
function findUrlMistake(value: string): string | null {
  const { username, password, pathname } = new URL(value);
  const database = pathname.slice(1);
  if (!username || !password || !database || /[/@]/.test(database)) {
    return "postgresql://ユーザー名:パスワード@接続先:5432/データベース名 の形にしてください。postgresql:// は先頭に1回だけ書きます";
  }
  if (/^(\[|%5B)|(\]|%5D)$/i.test(password)) {
    return "パスワードの前後の [ と ] を消してください";
  }
  return null;
}

const envSchema = z.object({
  DATABASE_URL: z
    .url({
      protocol: /^postgres(ql)?$/,
      error: "postgresql:// で始まる接続先を設定してください",
      abort: true,
    })
    .superRefine((value, context) => {
      const message = findUrlMistake(value);
      if (message) context.addIssue({ code: "custom", message });
    }),
  // データベースの証明書の場所。backendフォルダからの相対パスでもよい
  DATABASE_CA_FILE: z.string().min(1).optional(),
  // Redisの接続先。なければRedisを使わずに動く
  REDIS_URL: z
    .url({
      protocol: /^rediss?$/,
      error: "redis:// で始まる接続先を設定してください",
    })
    .optional(),
  // 待ち受ける範囲。開発中は自分のPCからだけ、公開先では外からも受ける(0.0.0.0)
  HOST: z.string().min(1).default("127.0.0.1"),
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  // ファイルの保存先。公開先は再起動でディスクが消えるため、supabase にする(render.yaml)
  FILE_STORAGE: z.enum(["local", "supabase"]).default("local"),
  // local のときの保存フォルダ。backendフォルダからの相対パスでもよい
  UPLOAD_DIR: z.string().min(1).default("uploads"),
  // supabase のときの接続先と、サーバー専用の秘密のキー
  SUPABASE_URL: z
    .url({ protocol: /^https$/, error: "https:// で始まるURLを設定してください" })
    .optional(),
  SUPABASE_SECRET_KEY: z.string().min(1).optional(),
}).superRefine((env, context) => {
  if (env.FILE_STORAGE !== "supabase") return;
  for (const key of ["SUPABASE_URL", "SUPABASE_SECRET_KEY"] as const) {
    if (!env[key]) {
      context.addIssue({
        code: "custom",
        path: [key],
        message: "FILE_STORAGE が supabase のときは必要です",
      });
    }
  }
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

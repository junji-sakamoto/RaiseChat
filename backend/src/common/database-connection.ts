import { readFileSync } from "node:fs";
import { isAbsolute, join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseEnv } from "./env.js";

const BACKEND_DIR = fileURLToPath(new URL("../../", import.meta.url));
const LOCAL_HOSTS = ["localhost", "127.0.0.1", "[::1]"];

/**
 * データベースへの接続の設定を、アプリ用とマイグレーション用に作る。
 * DATABASE_CA_FILE(相手が本物かを確かめる証明書)があれば、暗号化してつなぐ。
 * PCの外のデータベースには、証明書なしではつながない。パスワードなどを盗み見られるのを防ぐ。
 */
export function databaseConnection(
  source: Record<string, string | undefined>,
) {
  const { DATABASE_URL, DATABASE_CA_FILE } = parseEnv(source);
  const url = new URL(DATABASE_URL);

  if (!DATABASE_CA_FILE) {
    if (!LOCAL_HOSTS.includes(url.hostname)) {
      throw new Error(
        "PCの外のデータベースにつなぐには、DATABASE_CA_FILE に証明書の場所を設定してください",
      );
    }
    return {
      app: { connectionString: DATABASE_URL },
      migrationUrl: DATABASE_URL,
    };
  }

  // URLの中の暗号化の指定は下の設定より優先され、確認が弱くなるおそれがあるため取り除く
  const weakening = Array.from(url.searchParams.keys()).filter(
    (key) => key.startsWith("ssl") || key === "uselibpqcompat",
  );
  weakening.forEach((key) => url.searchParams.delete(key));
  const connectionString = url.href;

  const caPath = isAbsolute(DATABASE_CA_FILE)
    ? DATABASE_CA_FILE
    : join(BACKEND_DIR, DATABASE_CA_FILE);
  // Prismaのマイグレーションは別の部品でつなぐため、指定の書き方が違う
  url.searchParams.set("sslmode", "require");
  url.searchParams.set("sslaccept", "strict");
  url.searchParams.set("sslcert", caPath);

  return {
    app: {
      connectionString,
      ssl: { ca: readFileSync(caPath, "utf8"), rejectUnauthorized: true },
    },
    migrationUrl: url.href,
  };
}

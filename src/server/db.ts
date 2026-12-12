import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/generated/prisma/client";
import { parseEnv } from "@/lib/env";

// 開発中はコードを保存するたびに読み込み直されるため、
// globalThis に置いて接続が増え続けるのを防ぐ
const globalForDb = globalThis as typeof globalThis & {
  raisechatDb?: PrismaClient;
};

export function getDb(): PrismaClient {
  if (!globalForDb.raisechatDb) {
    const adapter = new PrismaPg({
      connectionString: parseEnv(process.env).DATABASE_URL,
      connectionTimeoutMillis: 5000,
    });
    globalForDb.raisechatDb = new PrismaClient({ adapter });
  }
  return globalForDb.raisechatDb;
}

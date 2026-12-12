import { getDb } from "@/server/db";

// ビルド時ではなく、アクセスのたびに確認する
export const dynamic = "force-dynamic";

/** データベースにつながるかを返す */
export async function GET() {
  try {
    await getDb().$queryRaw`SELECT 1`;
    return Response.json({ status: "ok", database: "ok" });
  } catch (error) {
    // 接続先などが漏れないよう、詳細はサーバーのログだけに出す
    console.error("データベースに接続できません", error);
    return Response.json(
      { status: "error", database: "unavailable" },
      { status: 503 },
    );
  }
}

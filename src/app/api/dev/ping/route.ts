import { z } from "zod";
import { getIo } from "@/server/realtime/io";

// 動作確認用。ログインなしで使えるため、フェーズ2の公開前に削除する
const bodySchema = z.object({ text: z.string().trim().min(1).max(100) });

export async function POST(request: Request) {
  const body = bodySchema.safeParse(await request.json().catch(() => null));
  if (!body.success) {
    return Response.json(
      {
        error: {
          code: "BAD_REQUEST",
          message: "1〜100文字で入力してください",
        },
      },
      { status: 400 },
    );
  }

  const ping = {
    id: crypto.randomUUID(),
    text: body.data.text,
    sentAt: new Date().toISOString(),
  };
  getIo().emit("dev:ping", ping);
  return Response.json(ping, { status: 201 });
}

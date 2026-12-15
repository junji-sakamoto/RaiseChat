import { authApi } from "../api/auth";
import { ApiError } from "../api/client";

/**
 * ログインのCookieは、同じブラウザの全てのタブで共有される。
 * 別のタブで違う人がログインすると、このタブは前の人の表示のまま、通信だけ新しい人になる。
 * そこで、ログイン、登録、ログアウトのたびに他のタブへ知らせ、受け取ったタブは読み込み直す。
 */
const CHANNEL_NAME = "raisechat-auth";

/** このタブの印。自分で送った知らせは無視する(送ったタブは、自分で次の画面へ移動する) */
const TAB_ID = crypto.randomUUID();

type Notice = { from: string };

function openChannel(): BroadcastChannel | undefined {
  // BroadcastChannel(同じサイトのタブ同士で知らせ合う仕組み)がない環境では、戻ったときの確認だけ行う
  return typeof BroadcastChannel === "undefined"
    ? undefined
    : new BroadcastChannel(CHANNEL_NAME);
}

/** 他のタブに「ログインしている人が変わった」と知らせる */
export function announceSessionChange(): void {
  const channel = openChannel();
  channel?.postMessage({ from: TAB_ID } satisfies Notice);
  channel?.close();
}

/**
 * 別のタブでログイン状態が変わったら reload を呼ぶ。
 * 知らせが届かなかった場合に備え、このタブに戻ってきたときにも、サーバーで本人を確かめる。
 * @param userId 今このタブに表示している人。未ログインなら null
 * @returns 見張りをやめる関数
 */
export function watchSession(
  userId: string | null,
  reload: () => void,
): () => void {
  let stopped = false;
  const channel = openChannel();
  if (channel) {
    channel.onmessage = (event: MessageEvent<Partial<Notice> | null>) => {
      if (event.data?.from !== TAB_ID) reload();
    };
  }

  async function check() {
    if (document.visibilityState !== "visible") return;
    let current: string | null;
    try {
      current = (await authApi.me()).id;
    } catch (error) {
      // 通信できないときは、違う人かどうか分からないため何もしない
      if (!(error instanceof ApiError && error.status === 401)) return;
      current = null;
    }
    if (!stopped && current !== userId) reload();
  }
  const handleVisibility = () => void check();
  document.addEventListener("visibilitychange", handleVisibility);

  return () => {
    stopped = true;
    channel?.close();
    document.removeEventListener("visibilitychange", handleVisibility);
  };
}

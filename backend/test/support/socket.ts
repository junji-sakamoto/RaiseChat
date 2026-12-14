import { io as connect, type Socket } from "socket.io-client";

/** 接続を試し、結果が出るまで待つ */
export async function tryConnect(
  url: string,
  headers: Record<string, string> = {},
) {
  const socket: Socket = connect(url, {
    forceNew: true,
    reconnection: false,
    extraHeaders: headers,
  });
  // 接続の直後に届くため、先に待ち始める
  const ready = nextEvent(socket, "ready");
  const error = await new Promise<string | null>((resolve) => {
    socket.once("connect", () => resolve(null));
    socket.once("connect_error", (e) => resolve(e.message));
  });
  return { socket, error, ready };
}

/** 接続し、部屋に入り終わるまで待つ。届いたイベントを順に記録する */
export async function connectReady(url: string, cookie: string) {
  const { socket, error, ready } = await tryConnect(url, { cookie });
  if (error) throw new Error(error);
  await ready;
  const events: [string, unknown][] = [];
  socket.onAny((name: string, data: unknown) => events.push([name, data]));
  return { socket, events };
}

/** イベントが届くまで待ち、その中身を返す */
export function nextEvent(socket: Socket, name: string): Promise<unknown> {
  return new Promise((resolve) => socket.once(name, resolve));
}

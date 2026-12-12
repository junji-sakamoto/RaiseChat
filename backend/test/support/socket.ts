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
  const error = await new Promise<string | null>((resolve) => {
    socket.once("connect", () => resolve(null));
    socket.once("connect_error", (e) => resolve(e.message));
  });
  return { socket, error };
}

/** イベントが届くまで待ち、その中身を返す */
export function nextEvent(socket: Socket, name: string): Promise<unknown> {
  return new Promise((resolve) => socket.once(name, resolve));
}

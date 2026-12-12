import { connect, createServer, type AddressInfo, type Socket } from "node:net";
import { TEST_REDIS_URL } from "./test-redis.js";

/** テスト用Redisへの中継。途中で切ったり、返事を止めたりして、故障を再現する */
export async function startRedisProxy() {
  const target = new URL(TEST_REDIS_URL);
  const sockets = new Set<Socket>();
  let mode: "up" | "down" | "silent" = "up";

  const server = createServer((client) => {
    if (mode === "down") return client.destroy();
    const upstream = connect(Number(target.port || 6379), target.hostname);
    for (const socket of [client, upstream]) {
      sockets.add(socket);
      socket.on("error", () => {});
      socket.on("close", () => {
        sockets.delete(socket);
        client.destroy();
        upstream.destroy();
      });
    }
    client.on("data", (data) => {
      if (mode !== "silent") upstream.write(data);
    });
    upstream.on("data", (data) => client.write(data));
  });
  await new Promise<void>((resolve) =>
    server.listen(0, "127.0.0.1", () => resolve()),
  );

  const url = new URL(TEST_REDIS_URL);
  url.hostname = "127.0.0.1";
  url.port = String((server.address() as AddressInfo).port);
  const cut = () => sockets.forEach((socket) => socket.destroy());
  return {
    url: url.href,
    /** 接続を切り、新しい接続も断る */
    stop() {
      mode = "down";
      cut();
    },
    /** 接続したまま、何も返さなくする */
    silence() {
      mode = "silent";
    },
    restore() {
      mode = "up";
    },
    async close() {
      const closed = new Promise((resolve) => server.close(resolve));
      cut();
      await closed;
    },
  };
}

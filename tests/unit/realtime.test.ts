import { createServer, type Server as HttpServer } from "node:http";
import type { AddressInfo } from "node:net";
import { io as connect, type Socket } from "socket.io-client";
import { afterEach, beforeEach, expect, it } from "vitest";
import type { DevPing, ServerToClientEvents } from "@/lib/events";
import { getIo, startRealtime } from "@/server/realtime/io";

type ClientSocket = Socket<ServerToClientEvents, Record<never, never>>;

let httpServer: HttpServer;
let clients: ClientSocket[];

beforeEach(async () => {
  httpServer = createServer();
  startRealtime(httpServer);
  await new Promise<void>((resolve) => httpServer.listen(0, resolve));
  const { port } = httpServer.address() as AddressInfo;

  clients = [1, 2].map(() =>
    connect(`http://localhost:${port}`, { forceNew: true }),
  );
  await Promise.all(
    clients.map(
      (client) =>
        new Promise<void>((resolve) => client.once("connect", resolve)),
    ),
  );
});

afterEach(async () => {
  clients.forEach((client) => client.disconnect());
  await getIo().close();
});

it("配信した内容が、接続中の全員に届く", async () => {
  const ping: DevPing = {
    id: "1",
    text: "こんにちは",
    sentAt: "2026-01-01T00:00:00.000Z",
  };
  const received = Promise.all(
    clients.map(
      (client) =>
        new Promise<DevPing>((resolve) => client.once("dev:ping", resolve)),
    ),
  );

  getIo().emit("dev:ping", ping);

  expect(await received).toEqual([ping, ping]);
});

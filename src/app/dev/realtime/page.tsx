"use client";

import { type FormEvent, useEffect, useState } from "react";
import { io, type Socket } from "socket.io-client";
import type {
  ClientToServerEvents,
  DevPing,
  ServerToClientEvents,
} from "@/lib/events";

// 動作確認用。フェーズ2の公開前に削除する
export default function RealtimeTestPage() {
  const [connected, setConnected] = useState(false);
  const [pings, setPings] = useState<DevPing[]>([]);
  const [text, setText] = useState("こんにちは");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const socket: Socket<ServerToClientEvents, ClientToServerEvents> = io();
    socket.on("connect", () => setConnected(true));
    socket.on("disconnect", () => setConnected(false));
    socket.on("dev:ping", (ping) => setPings((current) => [ping, ...current]));
    return () => {
      socket.disconnect();
    };
  }, []);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    try {
      const response = await fetch("/api/dev/ping", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text }),
      });
      if (!response.ok) {
        const body = await response.json();
        setError(body.error.message);
      }
    } catch {
      setError("送信できませんでした。サーバーが起動しているか確認してください");
    }
  }

  return (
    <main className="mx-auto max-w-2xl px-6 py-16">
      <h1 className="text-2xl font-bold">リアルタイム通信のテスト</h1>
      <p className="mt-2 text-slate-600">
        このページを2つのウィンドウで開き、片方から送信してください。
      </p>
      <p className="mt-6" role="status">
        状態:{" "}
        <strong className={connected ? "text-green-700" : "text-red-700"}>
          {connected ? "接続中" : "切断"}
        </strong>
      </p>
      <form onSubmit={handleSubmit} className="mt-4 flex gap-2">
        <input
          name="text"
          aria-label="送る内容"
          value={text}
          onChange={(event) => setText(event.target.value)}
          className="min-w-0 flex-1 rounded border border-slate-300 px-3 py-2"
        />
        <button
          type="submit"
          className="rounded bg-slate-900 px-4 py-2 text-white hover:bg-slate-700"
        >
          送信
        </button>
      </form>
      {error && (
        <p role="alert" className="mt-2 text-red-700">
          {error}
        </p>
      )}
      <h2 className="mt-8 font-bold">届いた内容</h2>
      <ul className="mt-2 divide-y divide-slate-200">
        {pings.map((ping) => (
          <li key={ping.id} className="flex justify-between gap-4 py-2">
            <span className="break-all">{ping.text}</span>
            <time className="shrink-0 text-slate-500" dateTime={ping.sentAt}>
              {new Date(ping.sentAt).toLocaleTimeString("ja-JP")}
            </time>
          </li>
        ))}
      </ul>
    </main>
  );
}

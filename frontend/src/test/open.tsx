import { render } from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router";
import { vi } from "vitest";
import { AuthProvider } from "../auth/AuthProvider";
import { routes } from "../router";

export const me = {
  id: "1",
  loginId: "tanaka",
  displayName: "田中",
  avatarUrl: null,
  statusEmoji: null,
  statusText: null,
};

/** 未読がないときの、チャンネルの件数 */
export const noUnread = { unreadCount: 0, mentionCount: 0, threadMentions: [] };

type Reply = (
  url: string,
  options: RequestInit,
) => Response | Promise<Response>;

/** バックエンドの返事を決めて、指定したURLの画面を開く */
export function open(path: string, reply: Reply) {
  const fetchMock = vi.fn(async (url: string, options: RequestInit = {}) =>
    reply(url, options),
  );
  vi.stubGlobal("fetch", fetchMock);
  render(
    <AuthProvider>
      <RouterProvider
        router={createMemoryRouter(routes, { initialEntries: [path] })}
      />
    </AuthProvider>,
  );
  return fetchMock;
}

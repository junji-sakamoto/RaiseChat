import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { announceSessionChange, watchSession } from "./session-sync";

const me = (id: string) =>
  Response.json({ id, loginId: id, displayName: id });
const unauthorized = () =>
  Response.json(
    { error: { code: "UNAUTHORIZED", message: "ログインしてください" } },
    { status: 401 },
  );

let stop: () => void = () => {};
const reload = vi.fn();

beforeEach(() => {
  reload.mockClear();
});
afterEach(() => {
  stop();
});

/** このタブに戻ってきたことにする */
function comeBack() {
  document.dispatchEvent(new Event("visibilitychange"));
}

it("別のタブからログインの知らせが届くと、読み込み直す", async () => {
  stop = watchSession("1", reload);
  // 別のタブのつもりで、別の印を付けて送る
  const otherTab = new BroadcastChannel("raisechat-auth");
  otherTab.postMessage({ from: "other-tab" });
  otherTab.close();
  await vi.waitFor(() => expect(reload).toHaveBeenCalledTimes(1));
});

it("自分のタブで送った知らせでは、読み込み直さない", async () => {
  stop = watchSession("1", reload);
  announceSessionChange();
  // 届くのを少し待ってから確かめる
  await new Promise((resolve) => setTimeout(resolve, 50));
  expect(reload).not.toHaveBeenCalled();
});

it("戻ってきたときに、別の人がログインしていたら読み込み直す", async () => {
  vi.stubGlobal("fetch", vi.fn(async () => me("2")));
  stop = watchSession("1", reload);
  comeBack();
  await vi.waitFor(() => expect(reload).toHaveBeenCalledTimes(1));
});

it("戻ってきたときに、ログアウトされていたら読み込み直す", async () => {
  vi.stubGlobal("fetch", vi.fn(async () => unauthorized()));
  stop = watchSession("1", reload);
  comeBack();
  await vi.waitFor(() => expect(reload).toHaveBeenCalledTimes(1));
});

it("戻ってきたときに、同じ人のままなら何もしない", async () => {
  const fetchMock = vi.fn(async () => me("1"));
  vi.stubGlobal("fetch", fetchMock);
  stop = watchSession("1", reload);
  comeBack();
  await vi.waitFor(() => expect(fetchMock).toHaveBeenCalled());
  await new Promise((resolve) => setTimeout(resolve, 0));
  expect(reload).not.toHaveBeenCalled();
});

it("ログイン画面で戻ってきたときに、未ログインのままなら何もしない", async () => {
  const fetchMock = vi.fn(async () => unauthorized());
  vi.stubGlobal("fetch", fetchMock);
  stop = watchSession(null, reload);
  comeBack();
  await vi.waitFor(() => expect(fetchMock).toHaveBeenCalled());
  await new Promise((resolve) => setTimeout(resolve, 0));
  expect(reload).not.toHaveBeenCalled();
});

it("通信できないときは、違う人か分からないので読み込み直さない", async () => {
  const fetchMock = vi.fn(async () => {
    throw new TypeError("Failed to fetch");
  });
  vi.stubGlobal("fetch", fetchMock);
  stop = watchSession("1", reload);
  comeBack();
  await vi.waitFor(() => expect(fetchMock).toHaveBeenCalled());
  await new Promise((resolve) => setTimeout(resolve, 0));
  expect(reload).not.toHaveBeenCalled();
});

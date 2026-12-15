import "@testing-library/jest-dom/vitest";
import { cleanup } from "@testing-library/react";
import { afterEach, vi } from "vitest";
import { fakeSocket } from "./fake-socket";

// テストでは本物のサーバーにつながない
vi.mock("socket.io-client", () => ({ io: () => fakeSocket }));

// 前のテストの画面を残さない
afterEach(() => {
  cleanup();
  fakeSocket.off();
});

// jsdomには、モーダルを開く機能がない
HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
  this.open = true;
};

// jsdomには、画面を動かす機能がない。呼ばれたことを確かめられるようにしておく
Element.prototype.scrollIntoView = vi.fn();

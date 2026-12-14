type Handler = (...data: unknown[]) => void;

const handlers = new Map<string, Handler>();

/** Socket.IOの代わり。receive() で、サーバーからの配信が届いたことにする */
export const fakeSocket = {
  active: true,
  on: (name: string, handler: Handler) => handlers.set(name, handler),
  off: () => handlers.clear(),
  connect: () => {},
  disconnect: () => {},
  receive(name: string, ...data: unknown[]) {
    const handler = handlers.get(name);
    if (!handler) throw new Error(`${name} を受け取る処理がありません`);
    handler(...data);
  },
};

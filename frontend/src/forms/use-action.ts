import { useState } from "react";
import { errorMessage } from "../api/client";

/** ボタンを押したときの処理。実行中は押せなくし、失敗したら理由を返す */
export function useAction(action: () => Promise<void>) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string>();

  async function run() {
    setPending(true);
    setError(undefined);
    try {
      await action();
    } catch (reason) {
      setError(errorMessage(reason));
    } finally {
      setPending(false);
    }
  }

  return { pending, error, run };
}

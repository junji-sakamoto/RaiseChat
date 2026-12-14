import { useState } from "react";
import { errorMessage } from "../api/client";

/** ボタンを押したときの処理。run に渡した値は、そのまま処理に渡る。実行中は押せなくし、失敗したら理由を返す */
export function useAction<Args extends unknown[]>(
  action: (...args: Args) => Promise<void>,
) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string>();

  async function run(...args: Args) {
    setPending(true);
    setError(undefined);
    try {
      await action(...args);
    } catch (reason) {
      setError(errorMessage(reason));
    } finally {
      setPending(false);
    }
  }

  return { pending, error, run };
}

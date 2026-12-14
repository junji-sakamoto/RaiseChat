import { QueryCache, QueryClient } from "@tanstack/react-query";
import { ApiError } from "./client";

/** 取得したデータを覚えておく場所。変更は配信で知り、そのたびに取り直す */
export function createQueryClient(): QueryClient {
  return new QueryClient({
    queryCache: new QueryCache({
      onError: (error) => {
        // 使っている途中でログインが切れた。ページごと読み込み直し、データを残さない
        if (error instanceof ApiError && error.status === 401) {
          window.location.assign("/login");
        }
      },
    }),
    defaultOptions: {
      queries: {
        staleTime: 30_000,
        // 断られた理由は、もう一度送っても変わらない。通信の失敗だけをやり直す
        retry: (count, error) => !(error instanceof ApiError) && count < 2,
      },
    },
  });
}

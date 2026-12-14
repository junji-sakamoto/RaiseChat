import { QueryClientProvider } from "@tanstack/react-query";
import { useState } from "react";
import { Outlet } from "react-router";
import { createQueryClient } from "../api/query-client";
import { RealtimeProvider } from "./RealtimeProvider";

/** ログイン後の画面に共通の、データの保持と配信の受け取り */
export function SignedInLayout() {
  const [queryClient] = useState(createQueryClient);
  return (
    <QueryClientProvider client={queryClient}>
      <RealtimeProvider>
        <Outlet />
      </RealtimeProvider>
    </QueryClientProvider>
  );
}

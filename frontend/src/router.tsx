import { Navigate, type RouteObject } from "react-router";
import { GuestOnly, RequireAuth } from "./auth/guards";
import { RouteError } from "./components/RouteError";
import { ChannelPage } from "./pages/ChannelPage";
import { LoginPage } from "./pages/LoginPage";
import { NotFoundPage } from "./pages/NotFoundPage";
import { RegisterPage } from "./pages/RegisterPage";
import { WorkspacesPage } from "./pages/WorkspacesPage";
import { SignedInLayout } from "./realtime/SignedInLayout";
import { SearchPage } from "./search/SearchPage";
import { WorkspaceLayout } from "./workspaces/WorkspaceLayout";

/** URLと画面の対応(docs/02-screens.md) */
export const routes: RouteObject[] = [
  {
    // 画面の表示中に予期しないエラーが起きたら、真っ白にせず案内を出す
    errorElement: <RouteError />,
    children: [
      // 未ログインなら、RequireAuth がさらにログイン画面へ移動させる
      { path: "/", element: <Navigate to="/workspaces" replace /> },
      {
        element: <GuestOnly />,
        children: [
          { path: "/login", element: <LoginPage /> },
          { path: "/register", element: <RegisterPage /> },
        ],
      },
      {
        element: <RequireAuth />,
        children: [
          {
            element: <SignedInLayout />,
            children: [
              { path: "/workspaces", element: <WorkspacesPage /> },
              {
                path: "/w/:workspaceId",
                element: <WorkspaceLayout />,
                children: [
                  { index: true, element: <ChannelPage /> },
                  { path: "c/:channelId", element: <ChannelPage /> },
                  { path: "search", element: <SearchPage /> },
                ],
              },
            ],
          },
        ],
      },
      { path: "*", element: <NotFoundPage /> },
    ],
  },
];

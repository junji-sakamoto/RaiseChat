import { Navigate, type RouteObject } from "react-router";
import { GuestOnly, RequireAuth } from "./auth/guards";
import { LoginPage } from "./pages/LoginPage";
import { NotFoundPage } from "./pages/NotFoundPage";
import { RegisterPage } from "./pages/RegisterPage";
import { WorkspacesPage } from "./pages/WorkspacesPage";

/** URLと画面の対応(docs/02-screens.md) */
export const routes: RouteObject[] = [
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
    children: [{ path: "/workspaces", element: <WorkspacesPage /> }],
  },
  { path: "*", element: <NotFoundPage /> },
];

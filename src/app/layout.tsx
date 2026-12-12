import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "RaiseChat",
  description: "Slack風のチームチャットアプリ",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="ja" className="h-full antialiased">
      <body className="min-h-full bg-white text-slate-900">{children}</body>
    </html>
  );
}

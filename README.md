# RaiseChat

Slack風のチームチャットアプリです。ワークスペースの中にチャンネルを作り、メンバー同士でリアルタイムに会話できます。スクールの課題として制作しています。

> **現在の状況**: 設計中です。アプリはまだ動きません。進捗は [docs/06-tasks.md](docs/06-tasks.md) を参照してください。

## 作成する機能

| 分類 | 機能 |
|---|---|
| 認証・ユーザー | 新規登録、ログイン、ログアウト、プロフィール(アバター、表示名、ステータス) |
| メッセージ | チャンネル、DM、編集、削除、スレッド、Markdown、画像・動画の添付、絵文字リアクション、メンション、検索 |
| ワークスペース | ワークスペース作成、パブリックチャンネル、プライベートチャンネル |
| オーナーの権限 | ユーザーの招待、キック、チャンネルの追加・削除 |
| 通知 | 未読メッセージ、メンション |

ボイスチャンネルは対象外です。

## 使用技術

| 役割 | 技術 |
|---|---|
| 言語 | TypeScript |
| 画面・API | Next.js(App Router)、React、Tailwind CSS |
| リアルタイム通信 | Socket.IO |
| データベース | PostgreSQL、Prisma |
| テスト | Vitest、Playwright |
| 公開先 | Render(アプリ)、Supabase(データベースとファイル保存) |

選んだ理由は [docs/03-architecture.md](docs/03-architecture.md) にまとめています。

## 起動方法

開発環境ができた時点で追記します。必要なものは Node.js と Docker Desktop の予定です。

## ドキュメント

| ファイル | 内容 |
|---|---|
| [01-requirements.md](docs/01-requirements.md) | 要件定義: 何を作るか |
| [02-screens.md](docs/02-screens.md) | 画面設計: どんな画面があるか |
| [03-architecture.md](docs/03-architecture.md) | 構成: どう動くか |
| [04-database.md](docs/04-database.md) | データベース設計: 何を保存するか |
| [05-api.md](docs/05-api.md) | API設計: 画面とサーバーが何をやり取りするか |
| [06-tasks.md](docs/06-tasks.md) | 作業一覧と進捗 |

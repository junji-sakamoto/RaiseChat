# RaiseChat

[![CI](https://github.com/junji-sakamoto/RaiseChat/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/junji-sakamoto/RaiseChat/actions/workflows/ci.yml)

Slack風のチームチャットアプリです。ワークスペースの中にチャンネルを作り、メンバー同士でリアルタイムに会話できます。スクールの課題として制作しています。

> **現在の状況**: 新規登録、ログイン、ログアウトができます。チャット機能はこれから実装します。進捗は [docs/06-tasks.md](docs/06-tasks.md) を参照してください。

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

言語はTypeScriptで統一しています。バージョンは2026年12月12日時点で実際に使っているものです。ライブラリの正確な版は `package.json` と `package-lock.json` で固定しています。

### 実行環境

| 技術 | バージョン | 用途 |
|---|---|---|
| Node.js | 26.13.0(24以上で動く想定) | サーバーの実行 |
| npm | 11.20.0 | ライブラリの管理 |
| PostgreSQL | 17.12 | データベース |
| Docker | 29.9.3 | 開発用データベースの実行 |
| Docker Compose | 5.7.1 | 開発用データベースの起動設定 |

### アプリで使うライブラリ

| 技術 | パッケージ | バージョン | 用途 |
|---|---|---|---|
| Next.js | `next`、`@next/env` | 16.5.1 | 画面とAPI、環境変数の読み込み |
| React | `react`、`react-dom` | 19.3.1 | 画面の部品 |
| Socket.IO | `socket.io`、`socket.io-client` | 4.8.4 | リアルタイム通信 |
| Prisma | `prisma`、`@prisma/client`、`@prisma/adapter-pg` | 7.10.1 | データベースの操作 |
| Zod | `zod` | 4.6.7 | 入力の検証 |
| bcryptjs | `bcryptjs` | 3.0.3 | パスワードのハッシュ化 |
| tsx | `tsx` | 4.23.15 | TypeScriptで書いたサーバーの起動 |
| cross-env | `cross-env` | 10.1.0 | 本番モードの指定 |

### 開発で使うライブラリ

| 技術 | パッケージ | バージョン | 用途 |
|---|---|---|---|
| TypeScript | `typescript` | 6.0.3 | 言語、型の確認 |
| Tailwind CSS | `tailwindcss`、`@tailwindcss/turbopack` | 4.3.5 | 見た目の指定 |
| Vitest | `vitest` | 5.1.2 | 自動テスト |
| ESLint | `eslint` | 9.39.5 | 書き方の確認 |
| ESLintのNext.js用設定 | `eslint-config-next` | 16.5.1 | 書き方の確認 |
| Node.jsの型情報 | `@types/node` | 26.6.12 | 型の確認 |
| Reactの型情報 | `@types/react` | 19.3.3 | 型の確認 |
| React DOMの型情報 | `@types/react-dom` | 19.3.0 | 型の確認 |

### 導入予定

バージョンは導入したときに記載します。

| 技術 | 用途 | 時期 |
|---|---|---|
| Render | アプリの公開先 | フェーズ2 |
| Supabase | 公開時のデータベースとファイル保存 | フェーズ2 |
| TanStack Query | 画面側のデータ管理 | フェーズ3 |
| react-markdown、remark-gfm | Markdownの表示 | フェーズ4 |
| Playwright | 画面操作の自動テスト | フェーズ4 |

技術を選んだ理由は [docs/03-architecture.md](docs/03-architecture.md) にまとめています。

## 起動方法

### 必要なもの

- Node.js 24以上
- Docker Desktop(起動しておく)

### 初回の準備

```bash
npm install
```

`.env.example` をコピーして、`.env` という名前のファイルを作ります。中身はそのままで動きます。

### 起動

```bash
npm run db:up      # データベースを起動
npm run db:migrate # データベースの表を最新にする
npm run dev        # アプリを起動
```

http://localhost:3000 を開きます。アプリは `Ctrl + C` で、データベースは `npm run db:down` で止まります。データベースの中身は、止めても残ります。

### その他のコマンド

| コマンド | 内容 |
|---|---|
| `npm run lint` | 書き方の問題を調べる |
| `npm run typecheck` | 型の間違いを調べる |
| `npm test` | 自動テスト(データベースの起動が必要。開発用のデータは消えない) |
| `npm run build` → `npm start` | 公開時と同じ本番モードで起動 |

## ドキュメント

| ファイル | 内容 |
|---|---|
| [01-requirements.md](docs/01-requirements.md) | 要件定義: 何を作るか |
| [02-screens.md](docs/02-screens.md) | 画面設計: どんな画面があるか |
| [03-architecture.md](docs/03-architecture.md) | 構成: どう動くか |
| [04-database.md](docs/04-database.md) | データベース設計: 何を保存するか |
| [05-api.md](docs/05-api.md) | API設計: 画面とサーバーが何をやり取りするか |
| [06-tasks.md](docs/06-tasks.md) | 作業一覧と進捗 |
| [07-ci.md](docs/07-ci.md) | 自動チェックとClaudeの自動レビュー |
| [08-quality.md](docs/08-quality.md) | テストと品質チェックの時期 |
| [09-deploy.md](docs/09-deploy.md) | 公開の手順 |

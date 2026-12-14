# RaiseChat

[![CI](https://github.com/junji-sakamoto/RaiseChat/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/junji-sakamoto/RaiseChat/actions/workflows/ci.yml)

Slack風のチームチャットアプリです。ワークスペースの中にチャンネルを作り、メンバー同士でリアルタイムに会話できます。スクールの課題として制作しています。

**公開URL**: https://raisechat-qesq.onrender.com

しばらく使われていないと停止するため、最初の表示に約1分かかることがあります。

> **現在の状況**: 新規登録、ログイン、ワークスペースとチャンネルの作成、メンバーの招待とキック、チャンネルとDMでの会話(送信、編集、削除、Markdown)ができます。スレッドやリアクションはこれから実装します。進捗は [docs/06-tasks.md](docs/06-tasks.md) を参照してください。

## 作成する機能

| 分類 | 機能 |
|---|---|
| 認証・ユーザー | 新規登録、ログイン、ログアウト、プロフィール(アバター、表示名、ステータス) |
| メッセージ | チャンネル、DM、編集、削除、スレッド、Markdown、画像・動画の添付、絵文字リアクション、メンション、検索 |
| ワークスペース | ワークスペース作成、パブリックチャンネル、プライベートチャンネル |
| オーナーの権限 | ユーザーの招待、キック、チャンネルの追加・削除 |
| 通知 | 未読メッセージ、メンション |

ボイスチャンネルは対象外です。

## 構成

フロントエンド、バックエンド、データベースの3つに分かれています。

| フォルダ、ファイル | 役割 | ポート |
|---|---|---|
| `frontend/` | 画面(React + Vite) | 5173 |
| `backend/` | APIとリアルタイム配信(NestJS) | 3000 |
| `docker-compose.yml` | データベース(PostgreSQL)、Redis | 5432、6379 |
| `docs/` | 設計書 | |

## 使用技術

言語はTypeScriptで統一しています。バージョンは2026年12月14日時点で実際に使っているものです。ライブラリの正確な版は、`frontend` と `backend` それぞれの `package.json` と `package-lock.json` で固定しています。

### 実行環境

| 技術 | バージョン | 用途 |
|---|---|---|
| Node.js | 26.13.0(24以上で動く想定) | サーバーの実行 |
| npm | 11.20.0 | ライブラリの管理 |
| PostgreSQL | 17.12 | データベース |
| Docker | 29.9.3 | 開発用データベースとRedisの実行 |
| Docker Compose | 5.7.1 | 開発用データベースとRedisの起動設定 |

### フロントエンド(画面)

| 技術 | パッケージ | バージョン | 用途 |
|---|---|---|---|
| React | `react`、`react-dom` | 19.3.1 | 画面の部品 |
| React Router | `react-router` | 8.5.4 | URLと画面の対応 |
| TanStack Query | `@tanstack/react-query` | 5.108.7 | 取得したデータの保持と更新 |
| Socket.IO | `socket.io-client` | 4.8.4 | 配信の受け取り |
| Markdownの表示 | `react-markdown`、`remark-gfm`、`remark-breaks` | 10.1.0、4.0.1、4.0.0 | 本文の表示。表や打ち消し線、改行にも対応 |
| Zod | `zod` | 4.6.7 | 入力の検証 |
| Vite | `vite`、`@vitejs/plugin-react` | 8.4.2、6.3.1 | 開発用の起動とビルド |
| Tailwind CSS | `tailwindcss`、`@tailwindcss/vite` | 4.3.5 | 見た目の指定 |
| Testing Library | `@testing-library/react`、`dom`、`user-event`、`jest-dom` | 16.3.3、10.4.2、14.6.15、8.0.0 | 画面のテスト |
| jsdom | `jsdom` | 31.2.0 | テスト用の仮のブラウザ |
| Playwright | `@playwright/test` | 1.66.0 | 本物のブラウザを操作する自動テスト(E2E) |

### バックエンド(APIと配信)

| 技術 | パッケージ | バージョン | 用途 |
|---|---|---|---|
| NestJS | `@nestjs/common`、`core`、`platform-express`、`platform-socket.io`、`websockets` | 12.6.3 | APIと配信の土台 |
| NestJSの画面配信 | `@nestjs/serve-static` | 12.1.1 | 公開時に画面も配る |
| NestJSが使う部品 | `reflect-metadata`、`rxjs` | 0.2.2、7.8.2 | NestJSの動作に必要 |
| Socket.IO | `socket.io`、`socket.io-client`(テスト用) | 4.8.4 | リアルタイム通信 |
| Redisの操作 | `ioredis` | 6.1.1 | ログイン確認のキャッシュ、試行回数の記録 |
| Redisアダプター | `@socket.io/redis-adapter` | 8.3.0 | 配信を複数のサーバーで共有 |
| Prisma | `prisma`、`@prisma/client`、`@prisma/adapter-pg` | 7.10.1 | データベースの操作 |
| Zod | `zod` | 4.6.7 | 入力の検証 |
| bcryptjs | `bcryptjs` | 3.0.3 | パスワードのハッシュ化 |
| cross-env | `cross-env` | 10.1.0 | 本番モードの指定 |
| NestJSの開発用の道具 | `@nestjs/cli`、`schematics`、`testing` | 12.0.15、12.0.17、12.6.3 | 起動、ビルド、テスト |
| supertest | `supertest` | 7.3.2 | APIのテスト |

### 両方で使う開発用のライブラリ

| 技術 | パッケージ | バージョン | 用途 |
|---|---|---|---|
| TypeScript | `typescript` | 6.0.3 | 言語、型の確認 |
| Vitest | `vitest` | 5.1.2 | 自動テスト |
| Oxlint | `oxlint`、`oxlint-tsgolint` | 1.97.0、7.0.2009 | 書き方の確認 |

### 公開先

| サービス | プラン | 用途 |
|---|---|---|
| Render | 無料 | アプリ(画面、API、配信) |
| Supabase | 無料 | 公開時のデータベース(PostgreSQL) |
| Render Key Value | 無料 | 公開時のRedis(互換のValkey 8) |

### 導入予定

バージョンは導入したときに記載します。

| 技術 | 用途 | 時期 |
|---|---|---|
| Supabaseのファイル保存 | 公開時の画像、動画の保存 | フェーズ7 |

技術を選んだ理由は [docs/03-architecture.md](docs/03-architecture.md) にまとめています。

## 起動方法

### 必要なもの

- Node.js 24以上
- Docker Desktop(起動しておく)

### 初回の準備

`.env.example` をコピーして、同じ場所に `.env` という名前のファイルを作ります。中身はそのままで動きます。

次に、ライブラリを入れ、データベースの表を作ります。

```bash
docker compose up -d --wait
cd backend
npm install
npm run db:migrate
cd ../frontend
npm install
```

### 起動

ターミナルを2つ使います。

```bash
# 1つ目: データベース、Redis、バックエンド
docker compose up -d --wait
cd backend
npm run dev
```

```bash
# 2つ目: フロントエンド
cd frontend
npm run dev
```

http://localhost:5173 を開きます。フロントエンドとバックエンドは、それぞれのターミナルで `Ctrl + C` を押すと止まります。データベースとRedisは `docker compose down` で止まります。データベースの中身は残ります。

### その他のコマンド

`frontend` と `backend` の、それぞれのフォルダで実行します。

| コマンド | 内容 |
|---|---|
| `npm run lint` | 書き方の問題を調べる |
| `npm run typecheck` | 型の間違いを調べる |
| `npm test` | 自動テスト(バックエンドはデータベースとRedisの起動が必要。開発用のデータは消えない) |
| `npm run build` | 公開用に変換する |
| `npm run test:e2e` | `frontend` だけ。両方をビルドし、ブラウザで主要な流れを確かめる。初回だけ、先に `npx playwright install --only-shell chromium` でテスト用のブラウザを入れる |

両方をビルドした後、`backend` で `npm start` を実行すると、公開時と同じ形で動きます。このときは http://localhost:3000 を開きます。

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

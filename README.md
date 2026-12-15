# RaiseChat

[![CI](https://github.com/junji-sakamoto/RaiseChat/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/junji-sakamoto/RaiseChat/actions/workflows/ci.yml)

Slack風のチームチャットアプリです。ワークスペースの中にチャンネルを作り、メンバー同士でリアルタイムに会話できます。スクールの課題として制作しています。

**公開URL**: 現在は非公開です。

当初は公開URL(Render)で、誰でも開ける状態で公開していました。公開したことは私の判断の誤りだったと気づき、提出後にアプリを停止して非公開にしました。アプリの動きは、下の「機能の紹介(動画)」で確認できます。

要件定義の機能はすべて実装済みで、非公開にする前に公開URLで動作を確認しました([確認の結果](docs/08-quality.md#6-公開urlでの確認))。作業の記録は [docs/06-tasks.md](docs/06-tasks.md) にあります。

## 機能の紹介(動画)

主な機能を、操作の説明のテロップつきで紹介します(約2分50秒)。

https://github.com/user-attachments/assets/6f97e931-ea4b-4cd7-b2e3-c59f133d7a17

再生されないときは、[まとめの動画(MP4)を開く](docs/demo/00-overview.mp4)から見られます。

![2人の画面を並べた、リアルタイムの会話](docs/demo/02-realtime.gif)

機能ごとの動画とGIF(ログイン、リアルタイムの会話、スレッドとリアクション、Markdownと添付、検索、オーナーの操作、通信が切れたとき、スマホの幅)は [docs/10-demo.md](docs/10-demo.md) にあります。

## デモ用アカウント

手元で動かすときは、「[デモ用のデータを作る](#デモ用のデータを作る)」の手順で、会話の入ったワークスペース「RaiseChat デモ」を作れます。次の3人でログインして試せます。

| ユーザーID | 表示名 | 役割 |
|---|---|---|
| `demo_yamada` | 山田 花子 | オーナー(招待、キック、チャンネルの作成と削除ができる) |
| `demo_sato` | 佐藤 健 | メンバー(プライベートチャンネル「企画会議」に参加) |
| `demo_suzuki` | 鈴木 美咲 | メンバー(「企画会議」は見えない) |

- パスワードは、データを作るときに自分で決めます(3人で共通)
- 2つのブラウザ(または、通常のウィンドウとシークレットウィンドウ)で別の人としてログインすると、リアルタイムに届く様子を確かめられます

## 画面

PCの幅。左にチャンネルとDMの一覧、中央に会話、右にスレッドを表示します。

![PCの幅のチャット画面](docs/images/chat-pc.png)

スマホの幅。1列で表示し、一覧は左上の「☰」で開きます。

<p>
  <img src="docs/images/chat-phone.png" alt="スマホの幅のチャット画面" width="300">
  <img src="docs/images/menu-phone.png" alt="スマホの幅で開いた一覧" width="300">
</p>

## 作成した機能

| 分類 | 機能 |
|---|---|
| 認証・ユーザー | 新規登録、ログイン、ログアウト、プロフィール(アバター、表示名、ステータス) |
| メッセージ | チャンネル、DM、編集、削除、スレッド、Markdown、画像・動画の添付、絵文字リアクション、メンション、検索 |
| ワークスペース | ワークスペース作成、パブリックチャンネル、プライベートチャンネル |
| オーナーの権限 | ユーザーの招待、キック、チャンネルの追加・削除 |
| 通知 | 未読メッセージ、メンション |

ボイスチャンネルは対象外です。

## 工夫した点

| 分類 | 内容 |
|---|---|
| リアルタイム | 送信、編集、リアクション、プロフィールの変更が、再読み込みなしで相手の画面に反映されます。通信が切れても自動でつなぎ直し、切れていた間の分を取り直します |
| 権限 | 画面でボタンを隠すだけでなく、全てのAPIでサーバーが確かめます。参加していないチャンネルや他人のDMは、存在も分からないように同じ404を返します |
| 通知 | 未読は太字、メンションは件数で表示し、ブラウザのタブにも合計を出します。スレッドの中のメンションは、そのスレッドを開くまで残します |
| 検索 | 結果を押すと、まだ読み込んでいない古いメッセージでも読み込んで、その位置に色を付けて見せます。返信ならスレッドも開きます |
| 止まりにくさ | Redisは速くするためだけに使い、止まってもログインや会話が続きます。消えると困るデータ(権限、未読、メッセージ)はRedisに置きません |
| 安全性 | パスワードはハッシュにして保存し、ログイン用のCookieはJavaScriptから読めません。投稿のHTMLやスクリプトは実行せず、添付ファイルは読める人にだけ返します。別のタブで違う人がログインすると、元のタブも読み込み直して、前の人の表示を残しません |
| スマホ | 狭い幅では1列にし、一覧とスレッドを画面に重ねて表示します |
| 品質 | 機能ごとに自動テストを書き、権限は「断られること」を確かめています。プルリクエストのたびに、GitHub Actionsで自動チェックとClaudeのレビューが動きます |

点検した内容は [docs/08-quality.md](docs/08-quality.md) にまとめています。

## 構成

フロントエンド、バックエンド、データベースの3つに分かれています。

| フォルダ、ファイル | 役割 | ポート |
|---|---|---|
| `frontend/` | 画面(React + Vite) | 5173 |
| `backend/` | APIとリアルタイム配信(NestJS) | 3000 |
| `docker-compose.yml` | データベース(PostgreSQL)、Redis | 5432、6379 |
| `docs/` | 設計書 | |

## 使用技術

言語はTypeScriptで統一しています。バージョンは2026年12月15日時点で実際に使っているものです。ライブラリの正確な版は、`frontend` と `backend` それぞれの `package.json` と `package-lock.json` で固定しています。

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
| Supabase Storage | `@supabase/storage-js` | 2.120.0 | 公開時の添付ファイルの保存 |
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
| Supabase | 無料 | 公開時のデータベース(PostgreSQL)と、添付ファイルの保存(Storage) |
| Render Key Value | 無料 | 公開時のRedis(互換のValkey 8) |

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

### デモ用のデータを作る

アプリを起動した状態で、`backend` で実行します。画面と同じAPIを順に呼んで、デモ用アカウントの3人、ワークスペース、チャンネル、会話、DMを作ります。パスワードは環境変数 `DEMO_PASSWORD` で渡します(3人で共通。8〜72文字)。

```powershell
# PowerShell の場合
$env:DEMO_PASSWORD="パスワード"
npm run seed:demo -- http://localhost:3000
```

```bash
# Git Bash の場合
DEMO_PASSWORD="パスワード" npm run seed:demo -- http://localhost:3000
```

公開したアプリに作るときは、最後のURLを公開URLにします。すでに作ってあれば何もせずに止まり、途中で止まったときはもう一度実行すると続きから作ります。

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
| [09-deploy.md](docs/09-deploy.md) | 公開の手順と、停止と再開 |
| [10-demo.md](docs/10-demo.md) | 機能の紹介(テロップつきの動画とGIF) |

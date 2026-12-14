# RaiseChat

スクール課題のSlack風チャットアプリ。利用者は開発がほぼ初めてなので、説明は日本語で、専門用語には短い補足を付ける。

## 最初に読むもの

- 何を作るか: docs/01-requirements.md
- 構成と配信の仕組み: docs/03-architecture.md
- 表とAPI: docs/04-database.md、docs/05-api.md
- 現在地と次の作業: docs/06-tasks.md

設計を変えたら、同じブランチで該当するドキュメントも直す。

## フォルダ

- `frontend/`: 画面(React + Vite、5173番)
- `backend/`: APIと配信(NestJS、3000番)。表の定義は `backend/prisma/`
- データベースとRedisは `docker-compose.yml`(PostgreSQL 5432番、Redis互換のValkey 6379番)。`.env` は一番上に置き、backendが読む

## コマンド

- 一番上で `docker compose up -d --wait` / `docker compose down`: 開発用データベースとRedis
- `backend` と `frontend` のそれぞれで `npm run dev`: 起動。両方必要で、開くのは http://localhost:5173
- `backend` で `npm run db:migrate`: 作成済みのマイグレーションを開発用データベースに反映
- `backend` の `npm test`: データベースとRedisの起動が必要。`raisechat_test` とRedisの1番を使い、開発用のデータは消さない
- 完了前に必ず、`backend` と `frontend` の両方で通す: `npm run lint`、`npm run typecheck`、`npm test`、`npm run build`。その後 `frontend` で `npm run test:e2e`(主要な流れ。`raisechat_test` を使うため、`backend` の `npm test` と同時に動かさない)

## ブランチ運用

1. `main` から `feature/phase-N-内容` を作って作業する。`main` に直接コミットしない
2. 実装と自動チェックの後、利用者に画面での確認を頼む
3. 了承を得てからコミット、プッシュし、プルリクエストを作る
4. GitHub Actionsの自動チェックとClaudeのレビューの結果を確認し、必要な指摘を直す。仕組みは docs/07-ci.md
5. マージは利用者が行う

## テスト

- 時期と対象は docs/08-quality.md。機能を1つ作るたびにテストも書く
- ログイン、権限、未読の計算、入力の検証は必ずテストする。権限は「断られること」を確かめる
- 見た目は自動テストにせず、画面で確認する

## コードの決まり

- ログインは `SessionGuard` が全APIで確認する。ログインなしで使わせるAPIだけに `@Public()` を付ける
- APIの入力は `@Body(new ZodPipe(schema))`、本人は `@CurrentUser()` で受け取る
- ログインが必要な画面は、`router.tsx` の `RequireAuth` の中に置く。画面からの通信は `src/api/client.ts` の `request()` を使う
- 入力ルールとAPIの型は、backendとfrontendの両方にある。片方を変えたら、もう片方も変える
- 表を追加したら、マイグレーションでRLSを有効にする
- APIの処理順: ログイン確認 → 入力の検証(Zod) → 権限確認 → 処理 → 配信 → 返事
- 権限の確認は `backend/src/permissions/` の `PermissionsService` にまとめる。画面でボタンを隠すだけで済ませない
- 所属や参加を変えたら、保存した後に `RealtimeGateway` の `syncUser()` を呼び、それから配信する
- 画面のデータ取得はTanStack Queryを使い、配信を受けたら `RealtimeProvider` で取り直す。メッセージだけは取り直さず、`applyMessage()` で1件ずつ反映する
- 書き込みはHTTPのAPIだけで受ける。Socket.IOはサーバーからの配信専用で、DBへの保存後に送る
- APIからの配信は `RealtimeGateway`、DBは `PrismaService` を、コンストラクターで受け取って使う
- Redisは `RedisService` の `attempt()` で使い、失敗しても別の方法で続ける。消えてもよいものだけを置き、権限、所属、未読、メッセージは置かない
- 接続の切断や部屋から外す処理は、`server.local` で先に行ってから全体に送る(docs/03-architecture.md の4)
- エラーは `ApiError` を投げ、`{ error: { code, message } }` の形で返す。内部の詳細はサーバーのログだけに出す
- 秘密の値は `.env` に置き、コード、ログ、ドキュメントに書かない。項目を増やしたら `.env.example` と `backend/src/common/env.ts` も直す
- ライブラリを追加、更新したら、README.md の「使用技術」の版も直す
- TypeScript、Prismaは版を固定している。理由は docs/03-architecture.md

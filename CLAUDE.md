@AGENTS.md

# RaiseChat

スクール課題のSlack風チャットアプリ。利用者は開発がほぼ初めてなので、説明は日本語で、専門用語には短い補足を付ける。

## 最初に読むもの

- 何を作るか: docs/01-requirements.md
- 構成と配信の仕組み: docs/03-architecture.md
- 表とAPI: docs/04-database.md、docs/05-api.md
- 現在地と次の作業: docs/06-tasks.md

設計を変えたら、同じブランチで該当するドキュメントも直す。

## コマンド

- `npm run db:up` / `npm run db:down`: 開発用データベース(Docker)
- `npm run dev`: 起動。`next dev` を直接使うとSocket.IOが動かない
- `npm run db:migrate`: 作成済みのマイグレーションを開発用データベースに反映
- `npm test`: データベースの起動が必要。`raisechat_test` を使い、開発用のデータは消さない
- 完了前に必ず通す: `npm run lint`、`npm run typecheck`、`npm test`、`npm run build`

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

- APIは `apiHandler()` で包み、入力は `readJson()`、ログインは `requireSession()` で確認する。画面では `requireUser()` を使う
- 表を追加したら、マイグレーションでRLSを有効にする
- APIの処理順: ログイン確認 → 入力の検証(Zod) → 権限確認 → 処理 → 配信 → 返事
- 権限の確認は `src/server/permissions.ts` にまとめる。画面でボタンを隠すだけで済ませない
- 書き込みはHTTPのAPIだけで受ける。Socket.IOはサーバーからの配信専用で、DBへの保存後に送る
- APIからの配信は `getIo()`、DBは `getDb()` を使う
- エラーは `{ error: { code, message } }` の形で返し、内部の詳細はサーバーのログだけに出す
- 秘密の値は `.env` に置き、コード、ログ、ドキュメントに書かない。項目を増やしたら `.env.example` と `src/lib/env.ts` も直す
- ライブラリを追加、更新したら、README.md の「使用技術」の版も直す
- TypeScript、ESLint、Prismaは版を固定している。理由は docs/03-architecture.md

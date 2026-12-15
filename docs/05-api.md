# API設計

## 1. 共通の決まり

- データはJSONでやり取りする。ファイルのアップロードだけは `multipart/form-data` を使う
- 新規登録、ログイン、ログアウト、動作確認(`/api/health`)以外は、ログインが必要。バックエンドが全APIで自動的に確認する
- JSONの大きさは64KBまで
- HTTPメソッドの意味: `GET` 取得、`POST` 作成や実行、`PATCH` 一部変更、`PUT` 設定、`DELETE` 削除

エラーは次の形で返す。

```json
{ "error": { "code": "FORBIDDEN", "message": "この操作を行う権限がありません" } }
```

入力の間違いでは、`fields` に項目ごとの理由が入る。例: `"fields": { "loginId": "このユーザーIDは使われています" }`

書き込み(`GET` 以外)では、送信元のサイトがこのアプリ自身かを `Origin` ヘッダーで確認し、違えば403を返す。

| 番号 | 意味 |
|---|---|
| 400 | 入力内容の間違い |
| 401 | ログインしていない |
| 403 | 権限がない |
| 404 | 存在しない。存在を知らせたくない場合(未参加のプライベートチャンネルなど)も含む |
| 409 | 重複している。今の状態ではできない(オーナー自身のキックなど) |
| 413 | 送信されたデータやファイルが大きすぎる |
| 429 | 試行回数が多すぎる |

## 2. API一覧

「要件」は [要件定義](01-requirements.md) の番号。

### 認証・ユーザー

| メソッド | URL | 内容 | 使える人 | 要件 |
|---|---|---|---|---|
| POST | `/api/auth/register` | 新規登録 | 誰でも | A-1 |
| POST | `/api/auth/login` | ログイン | 誰でも | A-2 |
| POST | `/api/auth/logout` | ログアウト | 本人 | A-3 |
| GET | `/api/me` | 自分の情報 | 本人 | A-4 |
| PATCH | `/api/me` | 表示名、ステータスの変更 | 本人 | A-4 |
| PUT | `/api/me/avatar` | アバターの変更 | 本人 | A-4 |
| DELETE | `/api/me/avatar` | アバターを外す | 本人 | A-4 |
| GET | `/api/users/:userId/avatar` | アバター画像 | 同じワークスペースの人 | A-4 |

### プロフィール

`PATCH /api/me` は `{ "displayName", "statusEmoji", "statusText" }` をすべて送る。表示名は1〜30文字、ステータスの絵文字は1つ、文は100文字まで(絵文字なども見た目の1文字で数える)。前後の空白は除き、ステータスは空にすると消える。改行などの特殊な文字は400。

アバターは `multipart/form-data` で、`file` という名前で1つ送る。画像(JPEG、PNG、GIF、WebP)だけで、種類は中身で判定し、5MBまで。対象外は400、大きすぎるものは413。プロフィールを変える3つのAPIは、どれも変わった後の本人の情報を返す。

人の情報は、どのAPIでも同じ形(`UserSummary`)で返す: `{ "id", "loginId", "displayName", "avatarUrl", "statusEmoji", "statusText" }`。`avatarUrl` は `/api/users/{id}/avatar?v=…` で、画像を替えるとURLも変わる。アバターがなければ `null`。本人の情報、メンバー一覧、メッセージの投稿者がこの形。DMの相手、チャンネルの参加者、リアクション、メンションは、名前など一部だけを返す。

アバター画像は、本人と、同じワークスペースのメンバーだけが開ける。それ以外の人と、アバターがない人は、どちらも同じ404。表示の扱いは添付ファイルと同じ。

動作確認の `GET /api/health` は、`{ "status": "ok", "database": "ok", "redis": "ok" }` を返す。データベースにつながらないと503になる。Redisはなくても動くため、使えなくても200のままで、`redis` が `unavailable`(つながらない)か `off`(設定なし)になる。

### ワークスペース

メンバーでない人には、ワークスペースが存在しないときと同じ404を返す。メンバーがオーナー専用の操作をすると403を返す。

| メソッド | URL | 内容 | 使える人 | 要件 |
|---|---|---|---|---|
| GET | `/api/workspaces` | 所属先の一覧 | ログイン中の人 | W-1 |
| POST | `/api/workspaces` | 作成 | ログイン中の人 | W-1 |
| GET | `/api/workspaces/:workspaceId/members` | メンバー一覧 | メンバー | O-1 |
| POST | `/api/workspaces/:workspaceId/members` | 招待 | オーナー | O-1 |
| DELETE | `/api/workspaces/:workspaceId/members/:userId` | キック | オーナー | O-2 |

### チャンネル、DM

未参加のプライベートチャンネルと他人のDMは、オーナーも含めて404を返す。未参加のパブリックチャンネルの中身は403。`general` の削除と、パブリックチャンネルへの招待は409。参加済みのチャンネルへの参加は、何もせず成功にする。

チャンネルの返事には、DMの相手 `partner` が入る(DM以外では空)。`partner.isActive` が `false` なら、相手はキックされていて、送信すると409を返す。DMを開くAPIは、すでにあればそれを返し、外れていた人がいれば参加し直す。自分とのDMは409、メンバーでない相手は404。

| メソッド | URL | 内容 | 使える人 | 要件 |
|---|---|---|---|---|
| GET | `/api/workspaces/:workspaceId/channels` | 参加中のチャンネルとDM。未読とメンションの件数も入る | メンバー | N-1、N-2 |
| GET | `/api/workspaces/:workspaceId/channels/browse` | パブリックチャンネルの一覧 | メンバー | W-2 |
| POST | `/api/workspaces/:workspaceId/channels` | 作成 | オーナー | O-3 |
| DELETE | `/api/channels/:channelId` | 削除 | オーナー | O-3 |
| POST | `/api/channels/:channelId/join` | パブリックチャンネルに参加 | メンバー | W-2 |
| GET | `/api/channels/:channelId/members` | 参加者一覧 | 参加者 | M-8 |
| POST | `/api/channels/:channelId/members` | プライベートチャンネルへの招待 | オーナー | W-3 |
| POST | `/api/workspaces/:workspaceId/dms` | DMを開く。なければ作る | メンバー | M-2 |
| POST | `/api/channels/:channelId/read` | 既読にする。`messageId` で、どこまで読んだかを渡す | 参加者 | N-1、N-2 |

チャンネルの返事には、自分の未読も入る。`unreadCount` は未読の投稿、`mentionCount` はその中の自分あてのメンション、`threadMentions` は、返信の中に未読のメンションがあるスレッドと件数(`[{ "parentId": "...", "count": 1 }]`)。

既読のAPIは、`messageId` が通常の投稿なら、そこまでの投稿とメンションを既読にする。返信なら、そのスレッドの、そこまでのメンションだけを既読にする。古いIDを送っても、前には戻らない。そのチャンネルにないIDでは404。

### メッセージ

| メソッド | URL | 内容 | 使える人 | 要件 |
|---|---|---|---|---|
| GET | `/api/channels/:channelId/messages` | 会話の取得。返信は含めない。新しい順に50件。`?before=メッセージのID` を付けると、それより古い50件 | 参加者 | M-1 |
| POST | `/api/channels/:channelId/messages` | 送信。`parentId` を付けるとスレッドの返信 | 参加者 | M-1、M-4 |
| PATCH | `/api/messages/:messageId` | 編集 | 投稿者 | M-3 |
| DELETE | `/api/messages/:messageId` | 削除 | 投稿者 | M-3 |
| GET | `/api/messages/:messageId/replies` | スレッドの取得。返信を新しい順に50件。`?before=` も使える | 参加者 | M-4 |
| PUT | `/api/messages/:messageId/reactions/:emoji` | リアクションを付ける | 参加者 | M-7 |
| DELETE | `/api/messages/:messageId/reactions/:emoji` | リアクションを外す | 参加者 | M-7 |
| POST | `/api/channels/:channelId/attachments` | ファイルのアップロード | 参加者 | M-6 |
| GET | `/api/attachments/:attachmentId` | ファイルの表示 | 参加者 | M-6 |
| GET | `/api/workspaces/:workspaceId/search?q=` | 検索 | メンバー | M-9 |

会話の取得は `{ "messages": [...], "hasMore": true }` を返す。`hasMore` は、さらに古いものがあるか。続きは件数ではなくメッセージのIDで指定するため、読んでいる間に投稿が増えても、抜けや重複が起きない。

スレッドの取得は、これに元のメッセージ `parent` を加えて返す。メッセージには、返信の件数 `replyCount` と、変更番号 `revision` が入る。元のメッセージが別のチャンネルにあるときは404、返信への返信は409。元のメッセージが削除されていても返信できる。

送信、編集、削除は、変わった後のメッセージを返す。編集と削除では、参加していない人に、メッセージが存在しないときと同じ404を返す。他人のメッセージの編集と削除は403、削除済みのものは409。

リアクションの `:emoji` は、絵文字1つをURLに使える形に変換(エンコード)して入れる。付ける、外すのどちらも、変わった後のメッセージを返す。すでに付いているものを付けたり、付いていないものを外したりしても成功にし、配信はしない。参加していない人には404、削除済みのメッセージでは409。

メッセージには、絵文字ごとに押した人をまとめた `reactions`、本文の宛先 `mentions`、添付ファイル `attachments` が入る。宛先はサーバーが本文から決めるため、送信時に指定する必要はない。

添付つきの送信は2段階で行う。先にファイルをアップロードしてIDを受け取り、送信時に `attachmentIds`(5件まで)として渡す。添付があれば、本文 `body` は空でもよい。送信前のファイルは、アップロードした本人だけが開ける。他人のもの、別のチャンネルのもの、送信済みのものを渡すと400で、送信ごと取り消す。

アップロードは `multipart/form-data` で、`file` という名前で1回に1つ送る。種類は中身で判定し、画像(JPEG、PNG、GIF、WebP)は10MB、動画(MP4、WebM)は25MBまで。対象外の種類は400、大きすぎるものは413。返事は `{ "id", "fileName", "mimeType", "size" }` で、メッセージの `attachments` にも同じ形で入る。参加していないチャンネルへのアップロードは、送信と同じく403か404。

ファイルの表示は、開ける人でなければ、存在しないときと同じ404を返す。チャンネルに参加していない人、キックされた人、削除されたメッセージの添付も404。PC内に保存しているときはファイルそのものを、Supabaseのときは60秒だけ有効なURLへの移動(302)を返す。動画の早送りのための部分的な読み込み(`Range`)にも応える。

検索は、本文の部分一致で、そのワークスペースの、自分が参加しているチャンネルとDMのメッセージだけを探す。参加していないパブリックチャンネル、他人のプライベートチャンネルとDM、削除済みのものは出ない。スレッドの返信は含み、`parentId` で見分けられる。英字の大文字と小文字は区別せず、`%` や `_` も記号そのものとして探す。`q` は前後の空白を削って1〜100文字で、違えば400。メンバーでない人には、存在しないときと同じ404を返す。返事は会話の取得と同じ `{ "messages": [...], "hasMore": true }` の形で、新しい順に50件。`hasMore` は、さらに見つかったものがあるか(続きは取らず、言葉を足して絞り込んでもらう)。

## 3. Socket.IOのイベント

すべてサーバーからブラウザへの一方向。接続時はCookieでログインを、`Origin` ヘッダーで接続元のサイトを確認する。ログアウトや期限切れで、そのログインの接続は切れる。

| イベント | 届く部屋 | きっかけ |
|---|---|---|
| `ready` | 接続した本人 | 接続し、部屋に入り終わった。画面はデータを取り直す |
| `message:created` | channel | 投稿、返信 |
| `message:updated` | channel | 編集、リアクションの追加と取り消し、返信の件数の変化 |
| `message:deleted` | channel | 削除 |
| `unread:changed` | user | 自分の未読の件数が変わった。メンションされた、取り消された、既読にした |
| `channel:created` | workspace | パブリックチャンネルの作成 |
| `channel:joined` | user | 自分が参加、招待された。新しいDMが始まった |
| `channel:members-changed` | channel | 参加者の増加。キックでは `workspace:members-changed` が届く |
| `channel:deleted` | パブリックは workspace、プライベートは channel | チャンネルの削除 |
| `workspace:joined` | user | 自分が招待された、作成した |
| `workspace:removed` | user | 自分がキックされた |
| `workspace:members-changed` | workspace | メンバーの増減 |
| `user:updated` | user と workspace | プロフィールの変更。本人と、所属する全ワークスペースのメンバーに1回ずつ届く |

`message:` で始まるイベントには、変わった後のメッセージ全体(`{ workspaceId, message }`)が入る。`user:updated` には、変わった後の人の情報(`{ user }`)が入る。画面は、メッセージを取り直さずに、覚えている投稿者などの名前を書き換え、一覧は取り直す。ほかのイベントは、どこが変わったかだけを知らせる。

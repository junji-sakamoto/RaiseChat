# データベース設計

## 1. ER図

表どうしの関係を表す図。`||--o{` は「1つに対して複数」を意味する。

```mermaid
erDiagram
    User ||--o{ Session : "ログイン中"
    User ||--o{ Workspace : "所有"
    User ||--o{ WorkspaceMember : "所属"
    Workspace ||--o{ WorkspaceMember : "メンバー"
    Workspace ||--o{ Channel : "含む"
    Channel ||--o{ ChannelMember : "参加者"
    User ||--o{ ChannelMember : "参加"
    Channel ||--o{ Message : "含む"
    User ||--o{ Message : "投稿"
    Message |o--o{ Message : "返信"
    Message |o--o{ Attachment : "添付"
    User ||--o{ Attachment : "アップロード"
    Message ||--o{ Reaction : "反応"
    User ||--o{ Reaction : "押す"
    Message ||--o{ Mention : "宛先"
    User ||--o{ Mention : "呼ばれる"
```

## 2. 表の内容

すべての表に、作成日時 `createdAt` を持たせる。`id` は自動で作られる重複しない文字列。`?` が付いた列は空でもよい。

### User(ユーザー)

| 列 | 内容 |
|---|---|
| id | |
| loginId | ログインとメンションに使うID。重複不可 |
| passwordHash | ハッシュ化したパスワード |
| displayName | 表示名 |
| avatarKey? | アバター画像の保存場所 |
| statusEmoji?、statusText? | ステータス |

### Session(ログイン状態)

| 列 | 内容 |
|---|---|
| id | |
| tokenHash | Cookieに入れた文字列のハッシュ。重複不可 |
| userId | |
| expiresAt | 有効期限 |

### Workspace(ワークスペース)

| 列 | 内容 |
|---|---|
| id | |
| name | 名前 |
| ownerId | オーナーのユーザー |

### WorkspaceMember(ワークスペースの所属)

| 列 | 内容 |
|---|---|
| workspaceId、userId | この組み合わせは重複不可 |

オーナーもここに登録する。キックするとこの行を削除する。

### Channel(チャンネル、DM)

| 列 | 内容 |
|---|---|
| id | |
| workspaceId | |
| type | `PUBLIC` / `PRIVATE` / `DM` |
| name? | チャンネル名。DMでは空。ワークスペース内で重複不可 |
| isDefault | 自動で作られる `general` だけ true |
| dmKey? | DMの2人のIDを並べ替えて `:` でつないだ文字列。DM以外では空。ワークスペース内で重複不可 |

### ChannelMember(チャンネルの参加)

| 列 | 内容 |
|---|---|
| channelId、userId | この組み合わせは重複不可 |
| lastReadAt | 読んだ中で最も新しい投稿の日時。初めは参加した日時 |

### Message(メッセージ)

| 列 | 内容 |
|---|---|
| id | |
| channelId | |
| authorId | 投稿者 |
| body | 本文(Markdown)。削除したときと、添付だけのときは空文字 |
| parentId? | スレッドの元メッセージ。空なら通常の投稿 |
| revision | 変更番号。変わるたびに1増え、画面が新旧を比べるのに使う([詳細](03-architecture.md#3-メッセージが届くまで)) |
| editedAt? | 編集日時 |
| deletedAt? | 削除日時 |

### Attachment(添付ファイル)

| 列 | 内容 |
|---|---|
| id | |
| messageId? | アップロード直後は空。送信時に設定する |
| uploaderId | アップロードした人 |
| storageKey | 保存場所 |
| fileName、mimeType、size | 元の名前、種類、サイズ |

### Reaction(リアクション)

| 列 | 内容 |
|---|---|
| messageId、userId、emoji | この組み合わせは重複不可 |

### Mention(メンション)

| 列 | 内容 |
|---|---|
| messageId、userId | この組み合わせは重複不可 |
| readAt? | 読んだ日時。空なら未読 |

## 3. 設計のポイント

**DMもチャンネルの一種として扱う。** DMを「参加者が2人のチャンネル」と考えると、メッセージ、スレッド、添付、リアクション、検索を同じ仕組みで作れる。 `dmKey` の重複を禁じているため、2人が同時に開いてもDMは1つだけ作られる。

**未読は計算で求める。** 「自分の `lastReadAt` より後の、他人の投稿」を数える。メッセージごとに全員分の既読を保存しなくて済む。スレッドの返信(`parentId` がある投稿)は数えない。

**メンションの既読は、1件ずつ持つ。** スレッドの中のメンションは、そのスレッドを開くまで未読のまま残すため、`lastReadAt` だけでは決められない。編集で後から呼ばれることもある。自分で自分を呼んだものは、最初から既読にする。

**メッセージの削除は、行を残して印を付ける。** 行ごと消すとスレッドの返信が行き場を失うため、`deletedAt` を設定する。あわせて本文を空にし、添付、リアクション、メンションを削除する。編集と削除が同時でも本文が戻らないよう、`deletedAt` が空の行だけを変える。

**返信の件数は保存せず、毎回数える。** 実際の返信とずれないようにするため。削除した返信は数えない。

**メンションは、送信と編集のときに本文から取り出して保存する。** 入れるのは、そのときのチャンネルの参加者だけ。コードの中、URL、メールアドレスの `@` は除く。画面は、保存された相手だけを表示名に置き換える。

**キックしても投稿は残す。** 消すのは所属と参加の行だけ。所属の行を先に消す。チャンネルに参加する処理は所属の行をロックし、キックと同時でも参加だけが残らないようにする。再び招待すると `general` には自動で参加し、プライベートチャンネルには改めて招待が必要。DMは、残った側が過去の会話を読めるが送信はできない。再招待後にDMを開くと再開する。

**チャンネルの削除では、中のデータも消す。** メッセージに加えて、保存先のファイル本体も削除する。

**すべての表でRLSを有効にする。** RLSは行ごとに読み書きを制限するPostgreSQLの機能。公開先のSupabaseには、データベースを直接読み書きできるAPIが付いている。アプリはこれを使わないため、許可を1つも作らずRLSを有効にして、すべて断る。アプリ自身は表の所有者として接続するので影響を受けない。表を追加するマイグレーションには、`ALTER TABLE "表の名前" ENABLE ROW LEVEL SECURITY;` を必ず書く。

## 4. 検索を速くする索引

| 対象 | 使う場面 |
|---|---|
| Message(channelId, createdAt) | 会話の表示、未読の計算 |
| Message(parentId, createdAt) | スレッドの表示 |
| Mention(userId, readAt) | メンション件数の表示 |

メッセージ検索は本文の部分一致で行う。課題で想定する件数では索引なしで足りるため、遅くなった場合に追加を検討する。

# 公開の手順

公開URL: https://raisechat-qesq.onrender.com (`raisechat.onrender.com` は別の人のサイト)

| 役割 | サービス | プラン |
|---|---|---|
| アプリ(フロントエンドとバックエンド) | Render | 無料 |
| データベース | Supabase | 無料 |
| 添付ファイル | Supabase Storage | 無料 |
| Redis | RenderのKey Value | 無料 |

初回だけ1と2を行う(添付ファイルの保存先は、フェーズ7で追加した「1-2」も行う)。その後は、`main` にマージして自動チェックが成功すると、Renderが自動で公開する。

**接続先にはパスワードが含まれる。チャット、コード、ドキュメントに書かない。**

## 1. Supabase(データベース)

1. https://supabase.com でアカウントを作り、新しいプロジェクトを作る
   - Region: 「Need a specific region?」を押し、Southeast Asia (Singapore) を選ぶ。Renderと同じ地域にして、通信を速くする。「Asia-Pacific」のままだとシドニーになることがあり、後から変えられない
   - Database Password: 自動生成されたものを使い、安全な場所に控える
   - Enable Data API: オフ。アプリは使わないため
2. 左の「Database」→「Settings」の「SSL Configuration」で、「Enforce SSL on incoming connections」をオンにし、暗号化しない接続を断る
3. 画面上部の「Connect」を開き、**Session pooler**(ポート5432)の接続先をコピーする
4. `[YOUR-PASSWORD]` を、1で控えたパスワードに置き換える。前後の `[` と `]` も消す

完成形は次のとおり(`abcd1234` はパスワードの例)。`postgresql://` は先頭に1回だけ書く。

```text
postgresql://postgres.プロジェクトのID:abcd1234@aws-〇-ap-southeast-1.pooler.supabase.com:5432/postgres
```

形が崩れていると、アプリはパスワードを表示せずに止まり、直し方をログに出す。

Direct connectionは、無料プランではIPv6でしか使えないため選ばない。

### 通信の暗号化

アプリとデータベースの間はインターネットを通るため、次のように守る。

- 通信を暗号化し、証明書で接続先が本物のSupabaseかを確かめる。確かめられなければつながない
- 証明書は `backend/certs/supabase-ca.crt`。「SSL Configuration」の「Download certificate」で入手したもので、パスワードは含まない。有効期限は2031年4月26日
- 証明書の場所は `DATABASE_CA_FILE` で指定する。PCの外のデータベースには、この指定がないとつながらない
- アプリとマイグレーションの両方に同じ確認を行う。設定は `backend/src/common/database-connection.ts` にまとめている

### 1-2. 添付ファイルの保存先(Storage)

Renderのディスクは再起動で消えるため、添付ファイルはSupabase Storageに置く。**この準備と、2の環境変数の入力は、フェーズ7のPRをマージする前に行う。** 入力がないと、新しい版は起動に失敗する(Renderは前の版を動かし続ける)。

1. 左の「Storage」→「New bucket」で、入れ物(バケット)を作る
   - Name: `files`(アプリはこの名前を使う)
   - Public bucket: **オフ**。オンにすると、URLを知っている人なら誰でも開けてしまう
   - 「Restrict file size」をオンにして 25 MB、「Restrict MIME types」をオンにして `image/jpeg, image/png, image/gif, image/webp, video/mp4, video/webm`。アプリでも確かめているが、二重に守る
2. 「Project Settings」→「API Keys」の「Secret keys」で、キー(`sb_secret_` で始まる)をコピーする
   - **このキーはデータベースのパスワードと同じく秘密。** チャット、コード、ドキュメントに書かない。見せてしまったら、同じ画面でキーを作り直す
   - 「Publishable key」(`sb_publishable_`)は別物。こちらは使わない
3. 接続先のURLは `https://プロジェクトのID.supabase.co`。プロジェクトのIDは、データベースの接続先の `postgres.` の後ろの部分で、「Project Settings」→「General」の「Project ID」でも確かめられる

ファイルは、権限を確かめた後に、60秒だけ有効なURL(署名付きURL)へ移動させて表示する。キーはサーバーの中だけで使い、ブラウザには渡さない。

## 2. Render(アプリ)

1. https://render.com に、GitHubのアカウントで登録する
2. 「New」→「Blueprint」で、`RaiseChat` リポジトリを選ぶ。設定は `render.yaml` から読み込まれる
3. `DATABASE_URL` の入力欄に、1で用意した接続先を貼る
4. 作成すると、ビルドと公開が始まる

添付ファイルのために、`SUPABASE_URL` と `SUPABASE_SECRET_KEY` も入力する(1-2で用意したもの)。すでに公開済みなら、サービスの「Environment」で2つを追加して保存してから、フェーズ7のPRをマージする。`FILE_STORAGE` は `render.yaml` で `supabase` に決めているので、入力は不要。

Redis(`raisechat-redis`)も `render.yaml` から一緒に作られ、接続先の `REDIS_URL` は自動で設定される。入力は不要。無料のKey Valueは、Renderのワークスペースに1つだけ作れる。

`render.yaml` を変えて `main` にマージすると、Blueprintに反映される。されないときは、Blueprintの画面で「Manual Sync」を押す。

`DATABASE_URL` を後から直すときは、サービスの「Environment」で値を書き換えて保存する。Blueprintは作り直さない。

サービスは1つで、バックエンドが画面も配る。理由は [構成](03-architecture.md#公開時) を参照。

## 3. 公開後の確認

- `https://(公開URL)/api/health` が `{"status":"ok","database":"ok","redis":"ok"}` を返す。`redis` が `ok` でなくてもアプリは動くが、Renderの「Logs」と、`raisechat-redis` が動いているかを確かめる
- 新規登録、ログアウト、ログインができる
- `/workspaces` を直接開いても、画面が表示される
- 画像と動画を添付して送ると、相手の画面に表示される。チャンネルに参加していない人は、ファイルのURLを開いても404になる
- 存在しないIDで、`X-Forwarded-For` ヘッダーを毎回変えてログインの失敗を繰り返しても、6回目に429になる(接続元を偽っても、回数制限を避けられないことの確認)
- `CF-Connecting-IP` ヘッダーを付けて送ると、403になる。Renderの手前にあるCloudflareが断るため、アプリには届かない

## 4. 公開に失敗したとき

Renderの「Logs」で理由を確かめる。

| ログの内容 | 原因と対応 |
|---|---|
| `DATABASE_URL` の形についての説明 | 接続先の形が崩れている。1の完成形と見比べて直す |
| `P1000` | パスワードが違う。Supabaseの「Database」→「Settings」でパスワードを作り直し、`DATABASE_URL` も直す |
| `P1001` | データベースに届かない。Session poolerの接続先か、Supabaseが一時停止していないかを確かめる |
| `SUPABASE_URL` か `SUPABASE_SECRET_KEY` が必要 | 1-2の値がRenderに入っていない。「Environment」で追加する |
| 添付の送信で500になり、ログに `Bucket not found` | バケットの名前が `files` になっていない |
| 添付の送信で500になり、ログに `signature` や `Invalid` を含むもの | キーが違う。Secret keyを貼り直す(Publishable keyではないか確かめる) |

ログや設定の画面を人に見せる前に、パスワードが写っていないかを確かめる。見せてしまったら、すぐにSupabaseでパスワードを作り直し、`DATABASE_URL` も直す。

## 5. 無料プランの制約

- 15分アクセスがないと停止し、次の表示に約1分かかる
- Redisは25MBまでで、再起動すると空になる。ログインの試行回数は数え直しになるが、ログイン状態はデータベースにあるため残る
- Supabaseは7日間使わないと一時停止する。管理画面から再開する

## 6. 停止と再開

提出後は、誰でも開ける状態を避けるため、Renderのアプリを停止している(2026年12月15日)。停止中は公開URLを開けない。データ(Supabase)と設定は残る。

停止: Renderの管理画面で、Webサービス `raisechat` を開き、「Settings」の一番下にある「Suspend Web Service」を押す。

再開: 同じ画面の「Resume Web Service」を押す。Supabaseは7日間使わないと一時停止するため、先にSupabaseの管理画面でプロジェクトを再開してから、Renderを再開する。再開後は `/api/health` で確かめる(3を参照)。

公開URLのデモ用アカウントのパスワードは、以前READMEに載せていたため、Gitの履歴に残っている。再開して人に見せるときは、デモ用の3人のパスワードを変えるか、新しく作り直す。

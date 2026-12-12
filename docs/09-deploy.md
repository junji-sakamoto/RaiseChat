# 公開の手順

公開URL: https://raisechat-qesq.onrender.com (`raisechat.onrender.com` は別の人のサイト)

| 役割 | サービス | プラン |
|---|---|---|
| アプリ(フロントエンドとバックエンド) | Render | 無料 |
| データベース | Supabase | 無料 |
| Redis | RenderのKey Value | 無料 |

初回だけ1と2を行う。その後は、`main` にマージして自動チェックが成功すると、Renderが自動で公開する。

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

## 2. Render(アプリ)

1. https://render.com に、GitHubのアカウントで登録する
2. 「New」→「Blueprint」で、`RaiseChat` リポジトリを選ぶ。設定は `render.yaml` から読み込まれる
3. `DATABASE_URL` の入力欄に、1で用意した接続先を貼る
4. 作成すると、ビルドと公開が始まる

Redis(`raisechat-redis`)も `render.yaml` から一緒に作られ、接続先の `REDIS_URL` は自動で設定される。入力は不要。無料のKey Valueは、Renderのワークスペースに1つだけ作れる。

`render.yaml` を変えて `main` にマージすると、Blueprintに反映される。されないときは、Blueprintの画面で「Manual Sync」を押す。

`DATABASE_URL` を後から直すときは、サービスの「Environment」で値を書き換えて保存する。Blueprintは作り直さない。

サービスは1つで、バックエンドが画面も配る。理由は [構成](03-architecture.md#公開時) を参照。

## 3. 公開後の確認

- `https://(公開URL)/api/health` が `{"status":"ok","database":"ok","redis":"ok"}` を返す。`redis` が `ok` でなくてもアプリは動くが、Renderの「Logs」と、`raisechat-redis` が動いているかを確かめる
- 新規登録、ログアウト、ログインができる
- `/workspaces` を直接開いても、画面が表示される
- 存在しないIDで、`X-Forwarded-For` ヘッダーを毎回変えてログインの失敗を繰り返しても、6回目に429になる(接続元を偽っても、回数制限を避けられないことの確認)
- `CF-Connecting-IP` ヘッダーを付けて送ると、403になる。Renderの手前にあるCloudflareが断るため、アプリには届かない

## 4. 公開に失敗したとき

Renderの「Logs」で理由を確かめる。

| ログの内容 | 原因と対応 |
|---|---|
| `DATABASE_URL` の形についての説明 | 接続先の形が崩れている。1の完成形と見比べて直す |
| `P1000` | パスワードが違う。Supabaseの「Database」→「Settings」でパスワードを作り直し、`DATABASE_URL` も直す |
| `P1001` | データベースに届かない。Session poolerの接続先か、Supabaseが一時停止していないかを確かめる |

ログや設定の画面を人に見せる前に、パスワードが写っていないかを確かめる。見せてしまったら、すぐにSupabaseでパスワードを作り直し、`DATABASE_URL` も直す。

## 5. 無料プランの制約

- 15分アクセスがないと停止し、次の表示に約1分かかる
- Redisは25MBまでで、再起動すると空になる。ログインの試行回数は数え直しになるが、ログイン状態はデータベースにあるため残る
- Supabaseは7日間使わないと一時停止する。管理画面から再開する

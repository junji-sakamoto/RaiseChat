# 公開の手順

| 役割 | サービス | プラン |
|---|---|---|
| アプリ | Render | 無料 |
| データベース | Supabase | 無料 |

初回だけ1と2を行う。その後は、`main` にマージして自動チェックが成功すると、Renderが自動で公開する。

**接続先にはパスワードが含まれる。チャット、コード、ドキュメントに書かない。**

## 1. Supabase(データベース)

1. https://supabase.com でアカウントを作り、新しいプロジェクトを作る
   - Region: Singapore(Renderと同じ地域にして、通信を速くする)
   - Database Password: 自動生成されたものを使い、安全な場所に控える
2. Integrations → Data API を開き、「Enable Data API」をオフにする。アプリは使わないため
3. 画面上部の「Connect」を開き、**Session pooler**(ポート5432)の接続先をコピーする
4. `[YOUR-PASSWORD]` を、1で控えたパスワードに置き換える

Direct connectionは、無料プランではIPv6でしか使えないため選ばない。

## 2. Render(アプリ)

1. https://render.com に、GitHubのアカウントで登録する
2. 「New」→「Blueprint」で、`RaiseChat` リポジトリを選ぶ。設定は `render.yaml` から読み込まれる
3. `DATABASE_URL` の入力欄に、1で用意した接続先を貼る
4. 作成すると、ビルドと公開が始まる

## 3. 公開後の確認

- `https://(公開URL)/api/health` が `{"status":"ok","database":"ok"}` を返す
- 新規登録、ログアウト、ログインができる

## 4. 無料プランの制約

- 15分アクセスがないと停止し、次の表示に約1分かかる
- 停止や再公開のたびに、ログインの試行回数の記録は数え直しになる。ログイン状態はデータベースにあるため残る
- Supabaseは7日間使わないと一時停止する。管理画面から再開する

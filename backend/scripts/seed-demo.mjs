// デモ用のデータ(ユーザー3人、ワークスペース、チャンネル、会話、DM)を作る。
// 画面と同じAPIを順に呼ぶため、データベースのパスワードは不要で、公開URLにもそのまま使える。
//
// 使い方(backend フォルダで):
//   PowerShell: $env:DEMO_PASSWORD="8文字以上のパスワード"; npm run seed:demo -- http://localhost:3000
//   Git Bash  : DEMO_PASSWORD="8文字以上のパスワード" npm run seed:demo -- http://localhost:3000
// 公開URLに作るときは、URLを https://raisechat-qesq.onrender.com にする。
// パスワードは3人で共通。コードやログには書かない。
// 登録済みの人は、同じパスワードでログインして続ける。途中で止まっても、もう一度実行すれば続きから作る。
// デモのワークスペースがすでにあれば、何もせずに止まる。2回実行しても重複しない。

const baseUrl = new URL(process.argv[2] ?? "http://localhost:3000");
const password = process.env.DEMO_PASSWORD ?? "";

if (password.length < 8 || password.length > 72 || !/^[\x21-\x7e]+$/.test(password)) {
  console.error(
    "環境変数 DEMO_PASSWORD に、半角の英数字と記号で8〜72文字のパスワードを入れてください",
  );
  process.exit(1);
}

const WORKSPACE_NAME = "RaiseChat デモ";

/** 登場する人。名前は架空のもの */
const people = {
  yamada: {
    loginId: "demo_yamada",
    displayName: "山田 花子",
    statusEmoji: "🌸",
    statusText: "デモのオーナーです",
  },
  sato: {
    loginId: "demo_sato",
    displayName: "佐藤 健",
    statusEmoji: "💻",
    statusText: "開発担当",
  },
  suzuki: {
    loginId: "demo_suzuki",
    displayName: "鈴木 美咲",
    // 空にすると、ステータスなし
    statusEmoji: "",
    statusText: "",
  },
};

/** 1人分の接続。ログインのCookieを覚えて、以降のAPIに付ける */
class Client {
  cookie = "";

  async call(method, path, body) {
    const response = await fetch(new URL(path, baseUrl), {
      method,
      headers: {
        // 書き込みのAPIは、送信元のサイトを確かめる
        Origin: baseUrl.origin,
        ...(body === undefined ? {} : { "Content-Type": "application/json" }),
        ...(this.cookie ? { Cookie: this.cookie } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      redirect: "manual",
    });
    const setCookie = response.headers.get("set-cookie");
    if (setCookie) this.cookie = setCookie.split(";")[0];
    const data = response.status === 204 ? null : await response.json();
    return { status: response.status, data };
  }

  /** 成功しなければ、理由を表示して止める */
  async must(method, path, body) {
    const { status, data } = await this.call(method, path, body);
    if (status >= 400) {
      throw new Error(`${method} ${path} が失敗しました(${status}): ${data?.error?.message ?? ""}`);
    }
    return data;
  }
}

async function main() {
  console.log(`デモ用のデータを作ります: ${baseUrl.origin}`);
  const health = await fetch(new URL("/api/health", baseUrl)).catch(() => null);
  if (!health?.ok) {
    throw new Error("アプリにつながりません。起動しているか、URLが正しいかを確かめてください");
  }

  // 登録と、表示名などの設定
  const clients = {};
  const ids = {};
  for (const [key, person] of Object.entries(people)) {
    const client = new Client();
    const account = { loginId: person.loginId, password };
    let signedIn = await client.call("POST", "/api/auth/register", account);
    if (signedIn.status === 409) {
      // 前に途中まで作ったときは、登録済み。同じパスワードでログインして続ける
      signedIn = await client.call("POST", "/api/auth/login", account);
    }
    if (signedIn.status >= 400) {
      throw new Error(`${person.loginId} でログインできませんでした(${signedIn.status}): ${signedIn.data?.error?.message ?? ""}`);
    }
    ids[key] = signedIn.data.id;
    await client.must("PATCH", "/api/me", {
      displayName: person.displayName,
      statusEmoji: person.statusEmoji,
      statusText: person.statusText,
    });
    clients[key] = client;
  }
  const { yamada, sato, suzuki } = clients;

  // ワークスペースと招待。すでにあれば、作成済みとみなして止める
  const existing = await yamada.must("GET", "/api/workspaces");
  if (existing.some(({ name }) => name === WORKSPACE_NAME)) {
    console.log(`「${WORKSPACE_NAME}」はすでにあります。作成済みとみなして止めます`);
    return;
  }
  const workspace = await yamada.must("POST", "/api/workspaces", { name: WORKSPACE_NAME });
  for (const key of ["sato", "suzuki"]) {
    await yamada.must("POST", `/api/workspaces/${workspace.id}/members`, {
      loginId: people[key].loginId,
    });
  }
  const channels = await yamada.must("GET", `/api/workspaces/${workspace.id}/channels`);
  const general = channels.find((channel) => channel.isDefault);

  // チャンネル。雑談は公開、企画会議は非公開(鈴木さんには見えない)
  const chat = await yamada.must("POST", `/api/workspaces/${workspace.id}/channels`, {
    name: "雑談",
    type: "PUBLIC",
  });
  const planning = await yamada.must("POST", `/api/workspaces/${workspace.id}/channels`, {
    name: "企画会議",
    type: "PRIVATE",
  });
  await sato.must("POST", `/api/channels/${chat.id}/join`);
  await suzuki.must("POST", `/api/channels/${chat.id}/join`);
  await yamada.must("POST", `/api/channels/${planning.id}/members`, { userId: ids.sato });

  const send = (client, channelId, body, parentId) =>
    client.must("POST", `/api/channels/${channelId}/messages`, { body, parentId });
  const react = (client, messageId, emoji) =>
    client.must("PUT", `/api/messages/${messageId}/reactions/${encodeURIComponent(emoji)}`);

  // general: Markdown、メンション、スレッド、リアクション
  const welcome = await send(
    yamada,
    general.id,
    "ようこそ! **RaiseChat** のデモ用ワークスペースです。\n*斜体*、~~打ち消し線~~、`コード` などのMarkdownが使えます。",
  );
  await react(sato, welcome.id, "👍");
  await react(suzuki, welcome.id, "🎉");
  await send(sato, general.id, "スレッドで返信もできます。返信は右側に表示されます", welcome.id);
  await send(suzuki, general.id, `@${people.sato.loginId} さん、ありがとうございます!`, welcome.id);
  await send(sato, general.id, `よろしくお願いします。@${people.suzuki.loginId} さんも参加しましたか?`);
  await send(
    suzuki,
    general.id,
    "はい、参加しました。今週やること:\n- 画面の確認\n- 資料の準備\n\n> 引用もこのように書けます",
  );
  await send(
    yamada,
    general.id,
    "当番表です。\n\n| 曜日 | 担当 |\n|---|---|\n| 月 | 山田 |\n| 火 | 佐藤 |\n| 水 | 鈴木 |",
  );

  // 雑談
  const lunch = await send(sato, chat.id, "今日のお昼はどこに行きますか? 🍜");
  await react(suzuki, lunch.id, "😋");
  await send(suzuki, chat.id, "駅前のラーメン屋が気になっています");

  // 企画会議(非公開)
  await send(yamada, planning.id, "次の企画の相談はこちらで行います。参加者だけが見られます");
  await send(sato, planning.id, "試作のコードです。\n\n```ts\nconst greeting = \"こんにちは\";\nconsole.log(greeting);\n```");

  // DM
  const dm = await yamada.must("POST", `/api/workspaces/${workspace.id}/dms`, { userId: ids.sato });
  await send(yamada, dm.id, "佐藤さん、明日の打ち合わせは10時からで大丈夫ですか?");
  await send(sato, dm.id, "大丈夫です。資料を持っていきます");

  console.log("作成しました。ログインできるユーザーID:");
  for (const person of Object.values(people)) {
    console.log(`  ${person.loginId}(${person.displayName})`);
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});

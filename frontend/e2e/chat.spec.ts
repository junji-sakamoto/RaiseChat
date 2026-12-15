import { type Browser, expect, type Page, test } from "@playwright/test";

const PASSWORD = "e2e-pass-0001";

/** 実行のたびに違うIDにし、前のデータと重ならないようにする */
const newId = (name: string) =>
  `${name}_${Date.now().toString(36)}${Math.floor(Math.random() * 1000)}`;

const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });

async function fillAccount(page: Page, loginId: string) {
  await page.getByLabel("ユーザーID").fill(loginId);
  await page.getByLabel("パスワード").fill(PASSWORD);
}

/** 別の人として、別のブラウザのように新規登録する */
async function register(browser: Browser, loginId: string): Promise<Page> {
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto("/register");
  await fillAccount(page, loginId);
  await button(page, "登録する").click();
  await expect(page).toHaveURL("/workspaces");
  return page;
}

async function send(page: Page, body: string) {
  await page.getByLabel("メッセージを入力").fill(body);
  await page.keyboard.press("Enter");
}

/** 1×1の小さなPNG画像 */
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
  "base64",
);

const message = (page: Page, body: string) =>
  page.getByRole("list", { name: "メッセージ" }).getByText(body);

test("登録からログイン、会話、DM、キックまで", async ({ browser }) => {
  const ownerId = newId("owner");
  const memberId = newId("member");
  const owner = await register(browser, ownerId);
  const member = await register(browser, memberId);

  await test.step("ログアウトして、ログインし直す", async () => {
    await button(member, "ログアウト").click();
    await expect(member).toHaveURL("/login");
    await fillAccount(member, memberId);
    await button(member, "ログイン").click();
    await expect(member).toHaveURL("/workspaces");
  });

  await test.step("ワークスペースを作って招待すると、相手の画面に現れる", async () => {
    await button(owner, "新しく作る").click();
    await owner.getByLabel("名前").fill("E2E確認");
    await button(owner, "作る").click();
    await expect(
      owner.getByRole("heading", { name: "# general" }),
    ).toBeVisible();
    await button(owner, "メンバー管理").click();
    await owner.getByLabel("招待する人のユーザーID").fill(memberId);
    await button(owner, "招待する").click();
    await expect(owner.getByText(`@${memberId} を招待しました`)).toBeVisible();
    await button(owner, "閉じる").click();
    await member.getByRole("link", { name: /E2E確認/ }).click();
    await expect(
      member.getByRole("heading", { name: "# general" }),
    ).toBeVisible();
  });

  await test.step("チャンネルで送ると、再読み込みなしで相手に届く", async () => {
    await send(owner, "**おはよう**ございます");
    await expect(message(member, "おはよう")).toBeVisible();
    await send(member, "どうも");
    await expect(message(owner, "どうも")).toBeVisible();
  });

  await test.step("スレッドで返信すると、相手に件数が出て、開いて読める", async () => {
    await message(member, "おはよう").hover();
    await button(member, "返信").first().click();
    await member.getByLabel("返信を入力").fill("スレッドの返信");
    await member.keyboard.press("Enter");
    await button(owner, "1件の返信").click();
    const replies = owner.getByRole("list", { name: "返信" });
    await expect(replies.getByText("スレッドの返信")).toBeVisible();
    await expect(message(owner, "スレッドの返信")).toBeHidden();
  });

  await test.step("検索すると、返信も見つかり、押すとスレッドが開いて目立つ", async () => {
    const box = owner.getByRole("searchbox", { name: "メッセージを検索" });
    await box.fill("スレッドの");
    await box.press("Enter");
    await expect(
      owner.getByRole("heading", { name: "「スレッドの」の検索結果" }),
    ).toBeVisible();
    await owner.getByRole("link", { name: /スレッドの返信/ }).click();
    const replies = owner.getByRole("list", { name: "返信" });
    await expect(
      replies.locator('[aria-current="true"]'),
    ).toContainText("スレッドの返信");
    await expect(
      owner
        .getByRole("list", { name: "メッセージ" })
        .locator('[aria-current="true"]'),
    ).toContainText("おはよう");
  });

  await test.step("DMを始めると、相手の一覧に現れて会話できる", async () => {
    await button(owner, "DMを始める").click();
    await button(owner, `${memberId}とのDMを開く`).click();
    await expect(
      owner.getByRole("heading", { name: `@${memberId}` }),
    ).toBeVisible();
    const link = member.getByRole("link", { name: ownerId });
    await expect(link).toBeVisible();
    // 相手が別のチャンネルを見ている間に送ると、件数が出て、開くと消える
    await send(owner, "ないしょの話");
    await expect(link).toContainText("未読1件");
    await expect(member).toHaveTitle("(1) # general | RaiseChat");
    await link.click();
    await expect(message(member, "ないしょの話")).toBeVisible();
    await expect(member).toHaveTitle(`${ownerId} | RaiseChat`);
    await member.getByRole("link", { name: "# general" }).click();
    await expect(
      member.getByRole("heading", { name: "# general" }),
    ).toBeVisible();
    await expect(link).not.toContainText("未読");
    await link.click();
  });

  await test.step("候補から選んでメンションし、相手がリアクションを付ける", async () => {
    const input = owner.getByLabel("メッセージを入力");
    await input.pressSequentially("見てください @mem");
    await expect(owner.getByRole("option", { name: memberId })).toBeVisible();
    await input.press("Enter");
    await expect(input).toHaveValue(`見てください @${memberId} `);
    await input.press("Enter");
    const row = member.getByRole("listitem").filter({ hasText: "見てください" });
    await expect(row.getByText(`@${memberId}`)).toHaveClass(/mention-me/);
    await row.hover();
    await row.getByRole("button", { name: "リアクション" }).click();
    await button(member, "いいね").click();
    await expect(button(owner, "👍 1")).toBeVisible();
  });

  let imageUrl = "";
  await test.step("画像を添付して送ると、相手の画面に表示される", async () => {
    await owner.getByLabel("添付").setInputFiles({
      name: "写真.png",
      mimeType: "image/png",
      buffer: PNG,
    });
    await expect(button(owner, "送信")).toBeEnabled();
    await button(owner, "送信").click();
    const image = member.getByRole("img", { name: "写真.png" });
    await expect(image).toBeVisible();
    // ログインのCookieが届き、画像の中身まで読み込めている
    await expect
      .poll(() => image.evaluate((element: HTMLImageElement) => element.naturalWidth))
      .toBe(1);
    imageUrl = (await image.getAttribute("src")) ?? "";
    expect((await member.request.get(imageUrl)).status()).toBe(200);
  });

  await test.step("表示名を変えると、再読み込みなしで相手の画面の名前も変わる", async () => {
    await member
      .getByRole("button", { name: /プロフィールを変える/ })
      .click();
    const dialog = member.getByRole("dialog", { name: "プロフィール" });
    await dialog.getByLabel("表示名").fill("新しい名前");
    await dialog.getByLabel("ステータスの絵文字").fill("🍵");
    await button(member, "保存する").click();
    await expect(dialog).toBeHidden();
    await expect(member.getByRole("banner")).toContainText("新しい名前");
    // 相手が付けたリアクションの、押した人の名前が変わる
    await expect(
      owner.getByRole("list", { name: "リアクション" }).getByTitle(/新しい名前/),
    ).toBeVisible();
  });

  await test.step("キックすると、相手は見られなくなり、DMも送れなくなる", async () => {
    await button(owner, "メンバー管理").click();
    // 表示名を変えたので、新しい名前で探す
    await button(owner, "新しい名前をキック").click();
    await button(owner, "キックする").click();
    await expect(member).toHaveURL("/workspaces");
    await expect(member.getByText(/メンバーではありません/)).toBeVisible();
    await button(owner, "閉じる").click();
    await expect(message(owner, "ないしょの話")).toBeVisible();
    await expect(owner.getByText(/送信できません/)).toBeVisible();
    // 添付ファイルも、URLを知っていても開けない
    expect((await member.request.get(imageUrl)).status()).toBe(404);
  });
});

test("別のタブで違う人がログインすると、元のタブも新しい人の表示になる", async ({
  browser,
}) => {
  const firstId = newId("tab_a");
  const secondId = newId("tab_b");
  const first = await register(browser, firstId);
  await expect(first.getByText(`(@${firstId})`)).toBeVisible();

  // 同じブラウザの別のタブ。ログインのCookieを共有する
  const second = await first.context().newPage();
  await second.goto("/workspaces");
  await button(second, "ログアウト").click();
  await expect(second).toHaveURL("/login");
  await expect(first).toHaveURL("/login");

  await second.goto("/register");
  await fillAccount(second, secondId);
  await button(second, "登録する").click();
  await expect(second).toHaveURL("/workspaces");
  await expect(first.getByText(`(@${secondId})`)).toBeVisible();
});

test("スマホの幅では、メニューからチャンネルを開いて送れる", async ({
  browser,
}) => {
  const page = await register(browser, newId("phone"));
  await page.setViewportSize({ width: 390, height: 844 });
  await button(page, "新しく作る").click();
  await page.getByLabel("名前").fill("スマホ");
  await button(page, "作る").click();
  await expect(page.getByRole("heading", { name: "# general" })).toBeVisible();

  // 狭い幅では、左の一覧は閉じている
  const general = page.getByRole("link", { name: "# general" });
  await expect(general).toBeHidden();
  await button(page, "メニューを開く").click();
  await general.click();
  // 選ぶと一覧は閉じ、会話が見える
  await expect(general).toBeHidden();
  await send(page, "スマホから送信");
  await expect(message(page, "スマホから送信")).toBeVisible();
});

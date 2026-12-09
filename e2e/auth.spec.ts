import { expect, test } from "@playwright/test";
import path from "node:path";
import { expectImageLoaded, login, open, signup, uniqueName } from "./helpers";

test.describe("アカウント・ログイン", () => {
  test("未ログインで開くとログイン画面に誘導される", async ({ page }) => {
    await open(page, "/settings");
    await expect(page).toHaveURL(/\/login\?next=%2Fsettings/);
    await expect(page.getByRole("heading", { name: "ログイン" })).toBeVisible();
  });

  test("ユーザー名だけで新規登録 → ユーザーIDが自動で割り振られる → ログアウト → ユーザー名だけでログイン", async ({ page }) => {
    // メールアドレスとパスワードの入力欄はない
    await open(page, "/signup");
    await expect(page.getByLabel("メールアドレス")).toHaveCount(0);
    await expect(page.getByLabel("パスワード")).toHaveCount(0);

    const { name } = await signup(page, { name: "写真好き" });
    await open(page, "/me");
    await expect(page.getByTestId("profile-name")).toHaveText(name);
    await expect(page.getByTestId("profile-handle")).toHaveText(/^@[a-z2-9]{8}$/);

    await open(page, "/settings");
    await expect(page.getByTestId("login-name-note")).toContainText(name);
    await page.getByRole("button", { name: "ログアウト" }).click();
    await expect(page).toHaveURL(/\/login/);

    await open(page, "/login");
    await expect(page.getByLabel("パスワード")).toHaveCount(0);
    await login(page, name);
    await open(page, "/me");
    await expect(page.getByTestId("profile-name")).toHaveText(name);
  });

  test("ほかの人と同じユーザー名では登録できず、登録されていないユーザー名ではログインできない", async ({ page }) => {
    const { name } = await signup(page, { name: "名前かぶり" });
    await page.context().clearCookies();

    // 英字の大文字・小文字のちがいだけの名前も、同じ名前とみなす
    await open(page, "/signup");
    await page.getByLabel("ユーザー名").fill(name.toUpperCase());
    await page.getByRole("button", { name: "登録してはじめる" }).click();
    await expect(page.getByText("このユーザー名はすでに使われています")).toBeVisible();
    await expect(page).toHaveURL(/\/signup/);

    await open(page, "/login");
    await page.getByLabel("ユーザー名").fill(uniqueName("いない人"));
    await page.getByRole("button", { name: "ログイン" }).click();
    await expect(page.getByText("このユーザー名のアカウントはありません")).toBeVisible();
    await expect(page).toHaveURL(/\/login/);
  });

  test("登録時の入力エラーが表示される", async ({ page }) => {
    await open(page, "/signup");
    await page.getByLabel("ユーザー名").fill("   ");
    await page.getByRole("button", { name: "登録してはじめる" }).click();
    await expect(page.getByText("ユーザー名を入力してください")).toBeVisible();

    await page.getByLabel("ユーザー名").fill("削除されたユーザー");
    await page.getByRole("button", { name: "登録してはじめる" }).click();
    await expect(page.getByText("このユーザー名は使えません")).toBeVisible();
  });

  test("ユーザー名・自己紹介・アイコンを変更でき、次からは新しいユーザー名でログインする", async ({ page }) => {
    const before = await signup(page, { name: "変更前" });
    const after = uniqueName("変更後の名前");
    await open(page, "/settings");
    await page.getByLabel("ユーザー名").fill(after);
    await page.getByLabel("自己紹介").fill("空の写真をよく撮ります");
    await page.getByRole("button", { name: "保存する" }).click();
    await expect(page.getByText("プロフィールを保存しました")).toBeVisible();
    await expect(page.getByTestId("login-name-note")).toContainText(after);

    await page.getByTestId("avatar-input").setInputFiles(path.join(import.meta.dirname, "fixtures", "photo.jpg"));
    await expect(page.getByRole("dialog", { name: "アイコンの切り抜き" })).toBeVisible();
    await page.getByRole("button", { name: "この範囲で保存" }).click();
    await expect(page.getByText("アイコンを変更しました")).toBeVisible();

    await open(page, "/me");
    await expect(page.getByTestId("profile-name")).toHaveText(after);
    await expect(page.getByText("空の写真をよく撮ります")).toBeVisible();
    await expectImageLoaded(page.locator("img[src*='/avatars/']").first());

    // 前の名前ではログインできず、新しい名前でログインできる
    await page.context().clearCookies();
    const old = await page.request.post("/api/auth/login", { data: { displayName: before.name } });
    expect(old.status()).toBe(401);
    await login(page, after);
  });

  test("マイページの鉛筆で名前を、＋でアイコンを変えられる", async ({ page }) => {
    await signup(page, { name: "鉛筆の前" });
    const after = uniqueName("鉛筆のあと");
    await open(page, "/me");
    await page.getByRole("button", { name: "プロフィールを編集" }).click();
    const sheet = page.getByRole("dialog", { name: "プロフィールを編集" });
    await sheet.getByLabel("ユーザー名").fill(after);
    await sheet.getByRole("button", { name: "保存する" }).click();
    await expect(sheet).toHaveCount(0);
    await expect(page.getByTestId("profile-name")).toHaveText(after);

    const chooser = page.waitForEvent("filechooser");
    await page.getByRole("button", { name: "アイコンを変更" }).click();
    await (await chooser).setFiles(path.join(import.meta.dirname, "fixtures", "photo.jpg"));
    await expect(page.getByRole("dialog", { name: "アイコンの切り抜き" })).toBeVisible();
    await page.getByRole("button", { name: "この範囲で保存" }).click();
    await expect(page.getByText("アイコンを変更しました")).toBeVisible();
    await expectImageLoaded(page.locator("img[src*='/avatars/']").first());
  });

  test("退会するときは、確認のために自分のユーザー名を入力する", async ({ page }) => {
    const { name } = await signup(page, { name: "退会する人" });
    await open(page, "/settings");
    await page.getByRole("button", { name: "アカウントを削除" }).click();
    const sheet = page.getByRole("dialog", { name: "アカウントを削除" });
    await sheet.getByLabel("ユーザー名").fill("ちがう名前");
    await sheet.getByRole("button", { name: "削除する" }).click();
    await expect(sheet.getByText("ユーザー名が一致しません")).toBeVisible();

    await sheet.getByLabel("ユーザー名").fill(name);
    await sheet.getByRole("button", { name: "削除する" }).click();
    await expect(page).toHaveURL(/\/signup/);
    const relogin = await page.request.post("/api/auth/login", { data: { displayName: name } });
    expect(relogin.status()).toBe(401);
  });
});

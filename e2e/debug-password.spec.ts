import { expect, test } from "@playwright/test";
import { login, open } from "./helpers";

// 管理者がパスワードを入力して使うデバッグモード。
// DEBUG_MODE=false・DEBUG_PASSWORD ありのサーバーに対して、同じ DEBUG_PASSWORD を渡して実行する
// （例: DEBUG_PASSWORD=… E2E_BASE_URL=http://localhost:3100 npx playwright test e2e/debug-password.spec.ts）。

const ADMIN_NAME = process.env.ADMIN_NAME ?? "管理者";
const PASSWORD = process.env.DEBUG_PASSWORD ?? "";

test.describe("パスワードで使うデバッグモード（公開中の環境）", () => {
  test.skip(!PASSWORD, "DEBUG_PASSWORD を渡し、DEBUG_MODE=false のサーバーで実行してください");

  test("管理者が管理画面でパスワードを入力すると、そのログインでだけデバッグ画面を使え、時計は使えない。「終了する」で終わる", async ({
    page,
    browser,
    baseURL,
  }, testInfo) => {
    await login(page, ADMIN_NAME);
    const me = await (await page.request.get("/api/me")).json();
    test.skip(me.debugAccess === "env", "DEBUG_MODE=true のサーバーでは確かめられません");
    await expect(page.getByTestId("debug-link")).toHaveCount(0);

    await open(page, "/admin");
    const card = page.getByTestId("debug-access-card");
    await expect(card).toBeVisible();
    // パスワードの入力は回数に限りがあるので、違うパスワードの確認は1つのブラウザでだけ行う
    if (testInfo.project.name === "android-chrome") {
      await card.getByTestId("debug-password").fill("wrong-password-0");
      await card.getByTestId("debug-unlock").click();
      await expect(card.getByText("パスワードが違います")).toBeVisible();
    }
    await card.getByTestId("debug-password").fill(PASSWORD);
    await card.getByTestId("debug-unlock").click();

    // デバッグ画面が開き、このログインのヘッダーにだけ虫のアイコンが出る
    await expect(page).toHaveURL(/\/debug$/);
    await expect(page.getByTestId("debug-banner")).toContainText("このログインでだけ");
    await expect(page.getByTestId("debug-link")).toBeVisible();
    await expect(page.getByTestId("clock-unavailable")).toBeVisible();
    await expect(page.getByTestId("clock-rollover")).toHaveCount(0);
    // 自己診断などは使える
    await page.getByTestId("debug-selftest").click();
    const results = page.getByTestId("debug-selftest-results").locator("li");
    await expect(results.first()).toBeVisible({ timeout: 60_000 });
    await expect(results.filter({ hasText: "正常:" })).toHaveCount(await results.count());

    // デバッグ用のAPIも使える（テスト用ユーザーを用意する）。公開中の環境は新規登録の回数制限が厳しいので、
    // ほかの人としての確認には、このテスト用ユーザーでログインする
    const created = await page.request.post("/api/debug/users", { data: { kind: "users", count: 1 } });
    expect(created.status()).toBe(201);
    const tester = ((await created.json()) as { items: { displayName: string; role: string }[] }).items.find((u) => u.role === "user")!;

    // ほかの人や、同じ管理者のほかのログインには表示されない
    const other = await browser.newContext({ baseURL, locale: "ja-JP" });
    try {
      const p2 = await other.newPage();
      await login(p2, tester.displayName);
      await expect(p2.getByTestId("debug-link")).toHaveCount(0);
      await open(p2, "/debug");
      await expect(p2.getByText("デバッグモードは無効です")).toBeVisible();
      expect((await p2.request.get("/api/debug/status")).status()).toBe(404);

      await p2.context().clearCookies();
      await login(p2, ADMIN_NAME);
      await expect(p2.getByTestId("debug-link")).toHaveCount(0);
      await open(p2, "/debug");
      await expect(p2.getByTestId("debug-unlock-form")).toBeVisible();
    } finally {
      await other.close();
    }

    // 「終了する」で、このログインでも使えなくなる
    await page.getByTestId("debug-banner").getByTestId("debug-lock").click();
    await expect(page.getByText("デバッグモードを終了しました")).toBeVisible();
    await expect(page.getByTestId("debug-unlock-form")).toBeVisible();
    await expect(page.getByTestId("debug-link")).toHaveCount(0);
    expect((await page.request.get("/api/debug/status")).status()).toBe(404);
  });
});

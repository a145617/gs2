import { expect, type Locator, type Page } from "@playwright/test";

/**
 * ほかのテストや、前に実行したテストと重ならないユーザー名（ユーザー名はほかの人と同じものを使えないため）。
 * 例: 「写真好き-k3f9x1a」
 */
export function uniqueName(base = "テスト太郎") {
  return `${base}-${Date.now().toString(36).slice(-5)}${Math.floor(Math.random() * 1296).toString(36)}`;
}

/** ページを開き、画面の準備（ハイドレーション）が終わるまで待つ */
export async function open(page: Page, url: string) {
  await page.goto(url);
  await page.locator("html[data-hydrated]").waitFor({ state: "attached" });
}

/** ユーザー名だけで新規登録して、ログイン状態にする。登録したユーザー名（name の後ろに重ならないための文字が付く）を返す */
export async function signup(page: Page, opts: { name?: string } = {}) {
  const name = uniqueName(opts.name);
  await open(page, "/signup");
  await page.getByLabel("ユーザー名").fill(name);
  await page.getByRole("button", { name: "登録してはじめる" }).click();
  await expect(page).toHaveURL(/\/$/);
  return { name };
}

/** ユーザー名だけでログインする */
export async function login(page: Page, name: string) {
  await open(page, "/login");
  await page.getByLabel("ユーザー名").fill(name);
  await page.getByRole("button", { name: "ログイン" }).click();
  await expect(page).toHaveURL(/\/$/);
}

/** 画像が実際に読み込まれて表示されている（配信元から届き、ブラウザに止められていない）ことを確かめる */
export async function expectImageLoaded(img: Locator) {
  await expect(img).toBeVisible();
  await expect.poll(() => img.evaluate((el: HTMLImageElement) => (el.complete ? el.naturalWidth : 0))).toBeGreaterThan(0);
}

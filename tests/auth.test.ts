import { afterAll, beforeEach, describe, expect, it } from "vitest";
import sharp from "sharp";
import { closeDb, db } from "@/server/db/client";
import { sessions, users } from "@/server/db/schema";
import { eq } from "drizzle-orm";
import { createSession, validateSessionToken } from "@/server/auth/session";
import { hitRateLimit } from "@/server/rate-limit";
import {
  createUser,
  deleteAccount,
  ensureAdminFromEnv,
  getActiveUserByHandle,
  loginByName,
  removeAvatar,
  setAvatar,
  updateProfile,
} from "@/server/services/users";
import { getObject } from "@/server/storage";
import { accountDeleteSchema, DELETED_USER_NAME, loginSchema, nameKey, signupSchema } from "@/lib/validation";
import { resetDb } from "./support/db";
import { makeImage } from "./support/factories";

const NAME_TAKEN = { status: 409, code: "name_taken", details: { fields: { displayName: "このユーザー名はすでに使われています" } } };

describe("アカウント・ログイン（仕様: アカウント、ログイン機能 / アイコン・ユーザー名・ユーザーID）", () => {
  beforeEach(resetDb);
  afterAll(closeDb);

  it("ユーザー名だけで登録でき、ユーザーIDが自動で割り振られ、重複しない", async () => {
    const a = await createUser({ displayName: "あ" });
    const b = await createUser({ displayName: "い" });
    expect(a.handle).toMatch(/^[a-z2-9]{8}$/);
    expect(b.handle).not.toBe(a.handle);
    expect((await getActiveUserByHandle(a.handle)).id).toBe(a.id);
  });

  it("ほかの人と同じユーザー名では登録できない（全角・半角、大文字・小文字、空白のゆれも同じ名前とみなす）", async () => {
    await createUser({ displayName: "Haru 写真" });
    for (const name of ["Haru 写真", "haru 写真", "ＨＡＲＵ　写真", "HARU   写真"]) {
      await expect(createUser({ displayName: name })).rejects.toMatchObject(NAME_TAKEN);
    }
    // 少しでも違う名前なら登録できる
    expect((await createUser({ displayName: "Haru写真" })).displayName).toBe("Haru写真");
  });

  it("同じ名前で同時に登録されても、登録できるのは1人だけ", async () => {
    const results = await Promise.allSettled([createUser({ displayName: "同時" }), createUser({ displayName: "同時" })]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(results.find((r) => r.status === "rejected")).toMatchObject({ reason: NAME_TAKEN });
  });

  it("DB でも、削除されていないアカウントどうしは同じユーザー名を持てない", async () => {
    await createUser({ displayName: "dup" });
    await expect(db.insert(users).values({ handle: "dupdup22", displayName: "ＤＵＰ" })).rejects.toMatchObject({
      cause: { code: "23505", constraint_name: "users_name_key_idx" },
    });
  });

  it("入力チェック: ユーザー名の長さ・空白・使えない名前（メールアドレスやパスワードは受け取らない）", () => {
    expect(signupSchema.safeParse({ displayName: "   " }).success).toBe(false);
    expect(signupSchema.safeParse({ displayName: "あ".repeat(31) }).success).toBe(false);
    expect(signupSchema.safeParse({ displayName: DELETED_USER_NAME }).success).toBe(false);
    expect(signupSchema.parse({ displayName: " 花子 " })).toEqual({ displayName: "花子" });
    expect(signupSchema.parse({ displayName: "花子", email: "a@b.jp", password: "password1" })).toEqual({ displayName: "花子" });
    expect(loginSchema.parse({ displayName: " 花子\u0007 " })).toEqual({ displayName: "花子" });
    expect(loginSchema.safeParse({ displayName: "" }).success).toBe(false);
  });

  it("ユーザー名だけでログインでき（全角・半角などのゆれは区別しない）、セッションが有効になる", async () => {
    const u = await createUser({ displayName: "Sora" });
    expect((await loginByName("Sora")).id).toBe(u.id);
    expect((await loginByName("ｓｏｒａ")).id).toBe(u.id);
    await expect(loginByName("Sora2")).rejects.toMatchObject({
      status: 401,
      details: { fields: { displayName: "このユーザー名のアカウントはありません" } },
    });

    const { token } = await createSession(u.id);
    const v = await validateSessionToken(token);
    expect(v?.user.id).toBe(u.id);
    expect(await validateSessionToken("invalid-token")).toBeNull();
  });

  it("期限切れのセッションは無効", async () => {
    const u = await createUser({ displayName: "あ" });
    const { token } = await createSession(u.id);
    await db.update(sessions).set({ expiresAt: new Date(Date.now() - 1000) }).where(eq(sessions.userId, u.id));
    expect(await validateSessionToken(token)).toBeNull();
  });

  it("ユーザー名・自己紹介を変更でき（ユーザーIDは変わらない）、次からは新しいユーザー名でログインする", async () => {
    const u = await createUser({ displayName: "あ" });
    const after = await updateProfile(u.id, { displayName: "新しい名前", bio: "よろしく" });
    expect(after.displayName).toBe("新しい名前");
    expect(after.bio).toBe("よろしく");
    expect(after.handle).toBe(u.handle);
    expect((await loginByName("新しい名前")).id).toBe(u.id);
    await expect(loginByName("あ")).rejects.toMatchObject({ status: 401 });
  });

  it("ほかの人が使っているユーザー名には変えられない（自分の名前の書き方を変えるのはよい）", async () => {
    const a = await createUser({ displayName: "Mina" });
    const b = await createUser({ displayName: "Ren" });
    await expect(updateProfile(b.id, { displayName: "ＭＩＮＡ" })).rejects.toMatchObject(NAME_TAKEN);
    expect((await updateProfile(a.id, { displayName: "MINA" })).displayName).toBe("MINA");
    // 名前を変えると、元の名前はほかの人が使える
    await updateProfile(a.id, { displayName: "Mina2" });
    expect((await updateProfile(b.id, { displayName: "Mina" })).displayName).toBe("Mina");
  });

  it("アイコン画像を変更・削除できる（正方形のWebPに変換して保存）", async () => {
    const u = await createUser({ displayName: "あ" });
    // 横長の写真（Unsplash の入道雲）を PNG にして送る
    const png = await sharp(await makeImage("#3366cc", 800, 400))
      .png()
      .toBuffer();
    const withAvatar = await setAvatar(u.id, png);
    expect(withAvatar.avatarKey).toMatch(/^avatars\//);
    const stored = await getObject(withAvatar.avatarKey!);
    expect(stored?.contentType).toBe("image/webp");
    const meta = await sharp(Buffer.from(stored!.body as Uint8Array)).metadata();
    expect([meta.width, meta.height]).toEqual([320, 320]);

    const removed = await removeAvatar(u.id);
    expect(removed.avatarKey).toBeNull();
    expect(await getObject(withAvatar.avatarKey!)).toBeNull();
  });

  it("アカウントを削除するとログインできず、セッションも消え、そのユーザー名はほかの人が使えるようになる", async () => {
    const u = await createUser({ displayName: "消える人" });
    const { token } = await createSession(u.id);
    await deleteAccount(u.id);
    expect(await validateSessionToken(token)).toBeNull();
    await expect(loginByName("消える人")).rejects.toMatchObject({ status: 401 });
    await expect(getActiveUserByHandle(u.handle)).rejects.toMatchObject({ status: 404 });
    // 削除されたアカウント（名前は「削除されたユーザー」）が何人いても、名前の重なりにはならない
    const again = await createUser({ displayName: "消える人" });
    await deleteAccount(again.id);
    expect((await getActiveUserByHandle(again.handle).catch(() => null))).toBeNull();
    expect((await createUser({ displayName: "消える人" })).displayName).toBe("消える人");
  });

  it("退会の確認では、入力されたユーザー名を全角・半角などのゆれを区別せずに比べる", () => {
    const { confirmName } = accountDeleteSchema.parse({ confirmName: " ｈａｒｕ " });
    expect(nameKey(confirmName)).toBe(nameKey("Haru"));
    expect(nameKey(confirmName)).not.toBe(nameKey("Haru2"));
  });

  it("環境変数のユーザー名で初期管理者を作成する（何度実行しても1人。管理者でない人が使っている名前なら作らない）", async () => {
    const prev = process.env.ADMIN_NAME;
    try {
      delete process.env.ADMIN_NAME;
      expect(await ensureAdminFromEnv()).toEqual({ status: "unset" });

      process.env.ADMIN_NAME = "運営";
      const a = await ensureAdminFromEnv();
      const b = await ensureAdminFromEnv();
      if (a.status !== "created" || b.status !== "exists") throw new Error(`想定外の結果: ${a.status} / ${b.status}`);
      expect(a.user).toMatchObject({ role: "admin", displayName: "運営" });
      expect(b.user.id).toBe(a.user.id);

      // ほかの人がすでに使っている名前なら、その人を管理者にはしない
      const someone = await createUser({ displayName: "ふつうの人" });
      process.env.ADMIN_NAME = "ふつうの人";
      expect(await ensureAdminFromEnv()).toEqual({ status: "taken", name: "ふつうの人" });
      expect((await getActiveUserByHandle(someone.handle)).role).toBe("user");

      process.env.ADMIN_NAME = "あ".repeat(31);
      expect(await ensureAdminFromEnv()).toMatchObject({ status: "invalid" });
    } finally {
      if (prev === undefined) delete process.env.ADMIN_NAME;
      else process.env.ADMIN_NAME = prev;
    }
  });

  it("回数制限: 上限を超えると拒否される", async () => {
    for (let i = 0; i < 3; i++) expect((await hitRateLimit("t:key", 3, 60, { strict: true })).ok).toBe(true);
    const over = await hitRateLimit("t:key", 3, 60, { strict: true });
    expect(over.ok).toBe(false);
    expect(over.retryAfterSec).toBeGreaterThan(0);
  });
});

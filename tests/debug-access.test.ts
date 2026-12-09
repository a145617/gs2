import { afterAll, afterEach, beforeEach, describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { closeDb, db } from "@/server/db/client";
import { auditLogs } from "@/server/db/schema";
import { createSession, SESSION_COOKIE } from "@/server/auth/session";
import { now } from "@/server/clock";
import { ensureTestUsers, shiftClock } from "@/server/services/debug";
import { createThemePost } from "@/server/services/posts";
import { seedThemePool } from "@/server/services/themes";
import { DELETE as lockRoute, POST as unlockRoute } from "@/app/api/debug/access/route";
import { GET as statusRoute } from "@/app/api/debug/status/route";
import { POST as clockRoute } from "@/app/api/debug/clock/route";
import { DELETE as switchBackRoute, POST as switchRoute } from "@/app/api/debug/switch/route";
import { GET as meRoute } from "@/app/api/me/route";
import { GET as feedRoute } from "@/app/api/feed/route";
import { POST as logoutRoute } from "@/app/api/auth/logout/route";
import type { MeResponse } from "@/lib/types";
import { resetDb } from "./support/db";
import { makeImage, makeUser } from "./support/factories";

const PASSWORD = "correct-horse-battery";
const ORIGIN = "http://localhost";
const ctx = undefined as never;

/** ログイン中（token のセッションの Cookie 付き）のリクエスト */
function request(path: string, token: string | null, init: { method?: string; body?: unknown } = {}) {
  const headers: Record<string, string> = { origin: ORIGIN };
  if (token) headers.cookie = `${SESSION_COOKIE}=${token}`;
  if (init.body !== undefined) headers["content-type"] = "application/json";
  return new NextRequest(`${ORIGIN}${path}`, {
    method: init.method ?? "GET",
    headers,
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
  });
}

const login = async (userId: string) => (await createSession(userId)).token;
const unlock = (token: string | null, password: string) => unlockRoute(request("/api/debug/access", token, { method: "POST", body: { password } }), ctx);
const lock = (token: string) => lockRoute(request("/api/debug/access", token, { method: "DELETE" }), ctx);
/** デバッグ用のAPI（状態）を開いたときのステータス */
const statusOf = async (token: string | null) => (await statusRoute(request("/api/debug/status", token), ctx)).status;
const meOf = async (token: string) => (await (await meRoute(request("/api/me", token), ctx)).json()) as MeResponse;

/** 応答で渡された、新しいセッションの Cookie の値 */
function cookieToken(res: Response): string {
  const m = new RegExp(`${SESSION_COOKIE}=([^;]+)`).exec(res.headers.get("set-cookie") ?? "");
  if (!m) throw new Error("セッションの Cookie が返されていません");
  return m[1];
}

describe("管理者がパスワードを入力して使うデバッグモード（DEBUG_MODE=false の公開中の環境）", () => {
  beforeEach(async () => {
    await resetDb();
    await seedThemePool();
    process.env.DEBUG_MODE = "false";
    process.env.DEBUG_PASSWORD = PASSWORD;
  });
  afterEach(async () => {
    process.env.DEBUG_MODE = "true";
    delete process.env.DEBUG_PASSWORD;
    await shiftClock({ type: "reset" });
  });
  afterAll(closeDb);

  it("一般の人は使えず、管理者は正しいパスワードを入力したログインでだけ使える（記録に残る）", async () => {
    const admin = await makeUser("管理者", "admin");
    const user = await makeUser("一般の人");
    const adminToken = await login(admin.id);
    const sameAdminElsewhere = await login(admin.id); // 同じ管理者の、別の端末のログイン
    const userToken = await login(user.id);

    // 使えるようにする前は、だれにとってもデバッグ用のAPIは存在しない
    expect(await statusOf(adminToken)).toBe(404);
    expect(await meOf(adminToken)).toMatchObject({ debugMode: false, debugAccess: null, debugUnlockAvailable: true });
    expect(await meOf(userToken)).toMatchObject({ debugMode: false, debugAccess: null, debugUnlockAvailable: false });

    // 一般の人は、パスワードを知っていても使えない
    expect((await unlock(userToken, PASSWORD)).status).toBe(403);
    expect(await statusOf(userToken)).toBe(404);

    const wrong = await unlock(adminToken, "wrong-password");
    expect(wrong.status).toBe(400);
    expect(await wrong.json()).toMatchObject({ error: { message: "パスワードが違います" } });
    expect(await statusOf(adminToken)).toBe(404);

    const ok = await unlock(adminToken, `  ${PASSWORD} `); // 前後の空白は無視する
    expect(ok.status).toBe(200);
    expect(await statusOf(adminToken)).toBe(200);
    expect(await meOf(adminToken)).toMatchObject({ debugMode: true, debugAccess: "password" });

    // ほかのログイン・ほかの人・ログインしていない人には表示されない
    expect(await statusOf(sameAdminElsewhere)).toBe(404);
    expect(await meOf(sameAdminElsewhere)).toMatchObject({ debugMode: false, debugAccess: null });
    expect(await statusOf(userToken)).toBe(404);
    expect(await statusOf(null)).toBe(404);

    const logs = await db.select().from(auditLogs);
    expect(logs.map((l) => l.action).sort()).toEqual(["debug.unlock", "debug.unlock_failed"]);
    expect(logs.every((l) => l.actorId === admin.id)).toBe(true);
  });

  it("時計は使えず（403）、アプリの時刻も変わらない。フィードの並び順の内訳は、使えるようにした本人だけが見られる", async () => {
    const admin = await makeUser("管理者", "admin");
    const token = await login(admin.id);
    const other = await login(admin.id);
    // フィードには自分以外の人の投稿が並ぶ（今日のお題は自分も投稿すると見られる）
    const poster = await makeUser("投稿する人");
    for (const u of [admin, poster]) {
      await createThemePost(u.viewer, { title: "空", caption: "", tags: "", meta: { mode: "auto" } }, await makeImage(), await now());
    }
    expect((await unlock(token, PASSWORD)).status).toBe(200);

    const res = await clockRoute(request("/api/debug/clock", token, { method: "POST", body: { type: "add", ms: 5 * 3600_000 } }), ctx);
    expect(res.status).toBe(403);
    expect(await res.json()).toMatchObject({ error: { message: expect.stringContaining("時計は使えません") } });
    // 以前の時計のずれが残っていても、公開中の環境では実際の時刻で動く
    await shiftClock({ type: "add", ms: 5 * 3600_000 });
    await new Promise((r) => setTimeout(r, 1100));
    expect(Math.abs((await now()).getTime() - Date.now())).toBeLessThan(2000);
    expect(new Date((await meOf(token)).serverNow).getTime() - Date.now()).toBeLessThan(2000);

    const feed = async (t: string) => (await (await feedRoute(request("/api/feed?debug=1", t), ctx)).json()) as { items: { feedDebug?: unknown }[] };
    expect((await feed(token)).items[0].feedDebug).toBeDefined();
    expect((await feed(other)).items[0].feedDebug).toBeUndefined();
  });

  it("テスト用ユーザーに切り替えても、元に戻っても使える。「終了する」とログアウトで使えなくなる", async () => {
    const admin = await makeUser("管理者", "admin");
    const [tester] = await ensureTestUsers(1);
    let token = await login(admin.id);
    expect((await unlock(token, PASSWORD)).status).toBe(200);

    // テスト用ユーザーに切り替えても続く
    const switched = await switchRoute(request("/api/debug/switch", token, { method: "POST", body: { userId: tester.id } }), ctx);
    expect(switched.status).toBe(200);
    token = cookieToken(switched);
    expect(await statusOf(token)).toBe(200);
    expect(await meOf(token)).toMatchObject({ user: { id: tester.id }, debugAccess: "password", impersonator: { id: admin.id } });
    // テスト用ユーザーは管理者ではないので、パスワードの入力はできない（使えるのは引き継いだもの）
    expect((await unlock(token, PASSWORD)).status).toBe(403);

    // 元に戻っても続く
    const back = await switchBackRoute(request("/api/debug/switch", token, { method: "DELETE" }), ctx);
    expect(back.status).toBe(200);
    token = cookieToken(back);
    expect(await meOf(token)).toMatchObject({ user: { id: admin.id }, debugAccess: "password", impersonator: null });

    // 「終了する」で使えなくなる
    expect((await lock(token)).status).toBe(200);
    expect(await statusOf(token)).toBe(404);
    expect(await meOf(token)).toMatchObject({ debugMode: false, debugUnlockAvailable: true });

    // テスト用ユーザーのまま終えても、元のアカウントには戻れる
    expect((await unlock(token, PASSWORD)).status).toBe(200);
    const again = await switchRoute(request("/api/debug/switch", token, { method: "POST", body: { userId: tester.id } }), ctx);
    token = cookieToken(again);
    expect((await lock(token)).status).toBe(200);
    expect(await statusOf(token)).toBe(404);
    const back2 = await switchBackRoute(request("/api/debug/switch", token, { method: "DELETE" }), ctx);
    expect(back2.status).toBe(200);
    token = cookieToken(back2);
    expect(await meOf(token)).toMatchObject({ user: { id: admin.id }, debugMode: false });

    // ログアウトで終わる（次にログインしたときは使えない）
    expect((await unlock(token, PASSWORD)).status).toBe(200);
    expect((await logoutRoute(request("/api/auth/logout", token, { method: "POST" }), ctx)).status).toBe(200);
    expect(await statusOf(token)).toBe(404);
    expect(await statusOf(await login(admin.id))).toBe(404);

    // 終了は切り替え前の本人の操作として記録に残る
    const logs = await db.select().from(auditLogs);
    const locks = logs.filter((l) => l.action === "debug.lock");
    expect(locks).toHaveLength(2);
    expect(locks.every((l) => l.actorId === admin.id)).toBe(true);
  });

  it("パスワードの入力は15分に10回までで、それを超えると正しいパスワードでも 429 になる", async () => {
    const admin = await makeUser("管理者", "admin");
    const token = await login(admin.id);
    for (let i = 0; i < 10; i++) expect((await unlock(token, `wrong-${i}-password`)).status).toBe(400);
    const res = await unlock(token, PASSWORD);
    expect(res.status).toBe(429);
    expect(await statusOf(token)).toBe(404);
  });

  it("DEBUG_PASSWORD が無い・短い（8文字未満）ときは使えず、消すと使用中のログインも使えなくなる", async () => {
    const admin = await makeUser("管理者", "admin");
    const token = await login(admin.id);
    expect((await unlock(token, PASSWORD)).status).toBe(200);
    expect(await statusOf(token)).toBe(200);

    delete process.env.DEBUG_PASSWORD;
    expect(await statusOf(token)).toBe(404);
    expect(await meOf(token)).toMatchObject({ debugMode: false, debugAccess: null, debugUnlockAvailable: false });
    expect((await unlock(token, PASSWORD)).status).toBe(404);

    process.env.DEBUG_PASSWORD = "short7c";
    expect((await unlock(token, "short7c")).status).toBe(404);
    expect(await statusOf(token)).toBe(404);
  });

  it("DEBUG_MODE=true のときは今までどおり全員が使え（時計も使える）、パスワードの入力は要らない", async () => {
    process.env.DEBUG_MODE = "true";
    const admin = await makeUser("管理者", "admin");
    const user = await makeUser("一般の人");
    const userToken = await login(user.id);
    expect(await statusOf(userToken)).toBe(200);
    expect(await meOf(userToken)).toMatchObject({ debugMode: true, debugAccess: "env", debugUnlockAvailable: false });
    const res = await clockRoute(request("/api/debug/clock", userToken, { method: "POST", body: { type: "reset" } }), ctx);
    expect(res.status).toBe(200);
    expect((await unlock(await login(admin.id), PASSWORD)).status).toBe(409);
  });
});

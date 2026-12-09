import { createHash, timingSafeEqual } from "node:crypto";
import type { NextRequest } from "next/server";
import { z } from "zod";
import { route, json, readJson, badRequest, conflict, notFound, tooMany } from "@/server/http/respond";
import { assertSameOrigin } from "@/server/http/csrf";
import { clientIp, requireAdmin, requireViewer, type Viewer } from "@/server/http/viewer";
import { setSessionDebugUnlocked } from "@/server/auth/session";
import { hitRateLimit } from "@/server/rate-limit";
import { audit } from "@/server/services/admin";
import { env } from "@/server/env";

const schema = z.object({
  password: z.string().trim().min(1, "パスワードを入力してください").max(200, "パスワードが長すぎます"),
});

const digest = (s: string) => createHash("sha256").update(s, "utf8").digest();

/** 入力されたパスワードが DEBUG_PASSWORD と同じか（かかる時間から中身を推測されないように比べる） */
function passwordMatches(input: string, expected: string) {
  return timingSafeEqual(digest(input), digest(expected));
}

/** 記録に残す、操作した人（テスト用ユーザーに切り替えているときは、切り替え前の本人） */
const actorOf = (viewer: Viewer) => viewer.session.impersonatorId ?? viewer.id;

/**
 * 管理者がパスワード（環境変数 DEBUG_PASSWORD）を入力して、このログインでだけデバッグモードを使えるようにする。
 * 公開中の環境（DEBUG_MODE=false）で使う。ログアウトするか、DELETE で終えるまで続く。
 */
export const POST = route(async (req: NextRequest) => {
  assertSameOrigin(req);
  const admin = await requireAdmin(req);
  if (env.debugMode) throw conflict("DEBUG_MODE=true のため、すでに全員がデバッグモードを使えます");
  const expected = env.debugPassword;
  if (!expected) throw notFound("この環境では、パスワードでデバッグモードを使えません（DEBUG_PASSWORD が設定されていません）");
  // パスワードを次々に試されないようにする（DEBUG_MODE でも緩めない）
  for (const key of [`debug-unlock:${admin.id}`, `debug-unlock-ip:${clientIp(req)}`]) {
    const limit = await hitRateLimit(key, 10, 15 * 60, { strict: true });
    if (!limit.ok) throw tooMany(limit.retryAfterSec, "パスワードの入力が多すぎます。しばらく待ってからお試しください");
  }
  const { password } = schema.parse(await readJson(req));
  if (!passwordMatches(password, expected)) {
    await audit(actorOf(admin), "debug.unlock_failed", "debug", null);
    throw badRequest("パスワードが違います", { fields: { password: "パスワードが違います" } });
  }
  const at = new Date();
  await setSessionDebugUnlocked(admin.session.id, at);
  await audit(actorOf(admin), "debug.unlock", "debug", null);
  return json({ debugAccess: "password", unlockedAt: at.toISOString() });
});

/** パスワードで使えるようにしたデバッグモードを終える（このログインだけ） */
export const DELETE = route(async (req: NextRequest) => {
  assertSameOrigin(req);
  const viewer = await requireViewer(req);
  if (viewer.session.debugUnlockedAt) {
    await setSessionDebugUnlocked(viewer.session.id, null);
    await audit(actorOf(viewer), "debug.lock", "debug", null);
  }
  return json({ ok: true });
});

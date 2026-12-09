import type { NextRequest } from "next/server";
import { route, json, readJson, tooMany } from "@/server/http/respond";
import { assertSameOrigin } from "@/server/http/csrf";
import { clientIp, setSessionCookie } from "@/server/http/viewer";
import { hitRateLimit } from "@/server/rate-limit";
import { createSession } from "@/server/auth/session";
import { loginByName, toMe } from "@/server/services/users";
import { loginSchema } from "@/lib/validation";

/** ログイン（パスワードはなく、ユーザー名だけでログインする） */
export const POST = route(async (req: NextRequest) => {
  assertSameOrigin(req);
  // 同じ接続元から、ユーザー名を次々に試されないようにする
  const limit = await hitRateLimit(`login:${clientIp(req)}`, 60, 15 * 60);
  if (!limit.ok) {
    throw tooMany(limit.retryAfterSec, "ログインの試行回数が多すぎます。しばらく待ってからお試しください");
  }
  const input = loginSchema.parse(await readJson(req));
  const user = await loginByName(input.displayName);
  const { token } = await createSession(user.id, { userAgent: req.headers.get("user-agent") });
  const res = json({ user: toMe(user) });
  setSessionCookie(req, res, token);
  return res;
});

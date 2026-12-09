import type { NextRequest } from "next/server";
import { env } from "../env";
import { forbidden, notFound } from "./respond";
import { getViewer, requireViewer, type Viewer } from "./viewer";

/**
 * このログインでデバッグモードを使えるか。
 * - env: 環境変数 DEBUG_MODE=true で、全員が使える（時計なども含めてすべて）
 * - password: 管理者がパスワード（DEBUG_PASSWORD）を入力して、このログインでだけ使えるようにした
 * - null: 使えない
 */
export type DebugAccess = "env" | "password" | null;

type ViewerLike = Pick<Viewer, "role" | "session">;

export function debugAccess(viewer: ViewerLike): DebugAccess {
  if (env.debugMode) return "env";
  const { debugUnlockedAt, impersonatorId } = viewer.session;
  // DEBUG_PASSWORD を消せば、使用中のログインも使えなくなる。
  // テスト用ユーザーに切り替えたあとも、切り替え前の管理者が使えるようにしたものを引き継いで使える
  if (debugUnlockedAt && env.debugPassword && (viewer.role === "admin" || impersonatorId)) return "password";
  return null;
}

/** 管理者がパスワードを入力すれば、このログインでデバッグモードを使えるようになる環境か */
export function debugUnlockAvailable(viewer: ViewerLike): boolean {
  return !env.debugMode && !!env.debugPassword && viewer.role === "admin";
}

/**
 * デバッグモードを使えるログインだけが使えるAPI（使えないときは存在しないものとして 404 を返す）。
 * envOnly を渡した操作は DEBUG_MODE=true のときだけ使え、パスワードで使っているときはその理由で 403 にする。
 */
export async function requireDebug(req: NextRequest, opts: { envOnly?: string } = {}): Promise<Viewer> {
  if (env.debugMode) return requireViewer(req);
  const viewer = await getViewer(req);
  if (!viewer || debugAccess(viewer) !== "password") throw notFound();
  if (opts.envOnly) throw forbidden(opts.envOnly);
  return viewer;
}

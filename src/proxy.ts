import { NextResponse, type NextRequest } from "next/server";

// ログインしていなくても開けるページ
const PUBLIC_PATHS = ["/login", "/signup", "/offline", "/design"];

const matches = (pathname: string, list: string[]) => list.some((p) => pathname === p || pathname.startsWith(`${p}/`));

/**
 * ログイン用Cookieが無いままアプリの画面を開いたら、ログイン画面へ誘導する。
 * （Cookieの有効性まではここでは確認しない。本当の認証チェックは各APIで行う）
 */
export function proxy(req: NextRequest) {
  const { pathname, search } = req.nextUrl;
  if (pathname.startsWith("/api/") || pathname.startsWith("/media/")) return NextResponse.next();
  if (!matches(pathname, PUBLIC_PATHS) && !req.cookies.has("hk_session")) {
    const url = req.nextUrl.clone();
    url.pathname = "/login";
    url.search = pathname === "/" ? "" : `?next=${encodeURIComponent(pathname + search)}`;
    return NextResponse.redirect(url);
  }
  return NextResponse.next();
}

export const config = {
  // 静的ファイル（アイコン・ワーカー・ビルド済みの JS/CSS など）には使わない
  matcher: ["/((?!_next|icons|workers|samples|sw\\.js|manifest\\.webmanifest|icon\\.png|favicon\\.ico|robots\\.txt).*)"],
};

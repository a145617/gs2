import type { NextRequest } from "next/server";
import { getObject, isBundledKey, isSafeKey, StorageUnavailableError } from "@/server/storage";
import { renderDemoMedia } from "@/server/debug/demo-media";

/** ブラウザには1年置いてもらう（画像のキーには推測できない文字列が含まれ、内容も変わらない） */
const BROWSER_CACHE = "public, max-age=31536000, immutable";
/**
 * Vercel の CDN に置いておく時間（Vercel で公開するときだけ使われる）。関数の応答は max-age だけでは CDN に置かれないため、別に指定する。
 * CDN に置いた画像は保存先（Vercel Blob）から読み直さないので、Blob の読み出し回数が減る。
 * 削除した投稿の画像が CDN に残り続けないよう、保存先の画像は1日にする（同梱の写真は変わらないので1年）。
 */
const CDN_CACHE_STORED = "max-age=86400";
const CDN_CACHE_BUNDLED = "max-age=31536000";

const SAFE_HEADERS = {
  "X-Content-Type-Options": "nosniff",
  "Content-Security-Policy": "default-src 'none'; sandbox",
};

const notFound = () => new Response("Not found", { status: 404, headers: { "Cache-Control": "no-store" } });

/**
 * 保存した画像を同じオリジンから配信する。
 * demo/ で始まるキーは、アプリに同梱したデバッグ・テスト用の写真（保存先を使わない）。
 */
export async function GET(req: NextRequest, ctx: RouteContext<"/media/[...key]">) {
  const { key } = await ctx.params;
  const path = key.join("/");
  // アプリは画像の URL に「?」以降を付けない。付けた URL は CDN の別の画像として扱われ、
  // 保存先の読み出しを何度もさせられてしまうので、受け付けない
  if (!isSafeKey(path) || req.nextUrl.search) return notFound();

  if (isBundledKey(path)) {
    const body = await renderDemoMedia(path);
    if (!body) return notFound();
    return new Response(body as BodyInit, {
      headers: {
        "Content-Type": "image/webp",
        "Content-Length": String(body.byteLength),
        "Cache-Control": BROWSER_CACHE,
        "Vercel-CDN-Cache-Control": CDN_CACHE_BUNDLED,
        ...SAFE_HEADERS,
      },
    });
  }

  let obj;
  try {
    obj = await getObject(path);
  } catch (e) {
    if (!(e instanceof StorageUnavailableError)) throw e;
    // 保存先の停止・接続の失敗（画像が無いのではないので 404 にはしない）
    return new Response(e.message, {
      status: 503,
      headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store", "Retry-After": "3600" },
    });
  }
  if (!obj) return notFound();
  const headers: Record<string, string> = {
    "Content-Type": obj.contentType,
    "Cache-Control": BROWSER_CACHE,
    "Vercel-CDN-Cache-Control": CDN_CACHE_STORED,
    ...SAFE_HEADERS,
  };
  if (obj.size) headers["Content-Length"] = String(obj.size);
  return new Response(obj.body as BodyInit, { headers });
}

import { mkdir, readFile, rm, writeFile, stat } from "node:fs/promises";
import path from "node:path";
import { AwsClient } from "aws4fetch";
import { env } from "./env";
import { HttpError } from "./http/respond";

/**
 * 画像などのファイル保存先。
 * - local: .data/uploads に保存（ローカル開発・テスト・自分のPCでの公開）
 * - blob : Vercel Blob に保存（Vercel で公開するとき）
 * - s3   : S3 互換ストレージ（Cloudflare R2・Supabase Storage など）に保存（Render などで公開するとき）
 * ブラウザへは同じオリジンの /media/<key> から配信する。
 * s3 で S3_PUBLIC_URL（バケットの公開URL）があるときだけ、ブラウザがそこから直接読む（アプリのサーバーの転送量を使わない）。
 *
 * demo/ で始まるキーは、アプリに同梱したデバッグ・テスト用の写真（保存先には置かない。/media が直接配信する）。
 */
export type StoredObject = { body: ReadableStream<Uint8Array> | Uint8Array; contentType: string; size?: number };

/** 同梱の写真を指すキー（保存・削除の対象にしない） */
export const BUNDLED_PREFIX = "demo/";
export const isBundledKey = (key: string) => key.startsWith(BUNDLED_PREFIX);

/** 保存した画像は内容が変わらないので、ブラウザに1年置いてもらう（S3 互換ストレージから直接配信するとき） */
const OBJECT_CACHE_CONTROL = "public, max-age=31536000, immutable";

/**
 * 保存先が使えない（ストアの停止・接続の失敗・設定の不足など）。API では 503 を返す。
 * Vercel Blob の停止は、無料プラン（Hobby）の月の上限を超えたときなどに起こり、コードからは再開できない。
 */
export class StorageUnavailableError extends HttpError {
  constructor(
    public reason: "suspended" | "unavailable",
    /** 保存先が返したエラーの内容（自己診断・ログ用） */
    public original: string,
  ) {
    super(
      503,
      reason === "suspended" ? "storage_suspended" : "storage_unavailable",
      reason === "suspended"
        ? "画像の保存先が停止しているため、画像を保存できません。管理者に連絡してください"
        : "画像の保存先に接続できませんでした。しばらくしてからもう一度お試しください",
    );
  }
}

/** Vercel Blob のエラーを、停止・接続の失敗に分けて投げ直す */
async function rethrowBlobError(e: unknown): Promise<never> {
  if (e instanceof HttpError) throw e;
  const { BlobStoreSuspendedError } = await blobModule();
  const original = e instanceof Error ? e.message : String(e);
  console.error("[storage] Vercel Blob:", original);
  throw new StorageUnavailableError(e instanceof BlobStoreSuspendedError || /suspended/i.test(original) ? "suspended" : "unavailable", original);
}

const TYPES: Record<string, string> = {
  ".webp": "image/webp",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".json": "application/json",
};

export function contentTypeFor(key: string): string {
  return TYPES[path.extname(key).toLowerCase()] ?? "application/octet-stream";
}

/** 保存キーとして安全か（ディレクトリをさかのぼる指定などを拒否） */
export function isSafeKey(key: string): boolean {
  return /^[a-z0-9][a-z0-9/_.-]{0,200}$/i.test(key) && !key.includes("..") && !key.includes("//");
}

/** 画像の URL。保存した画像は、公開URLがあればそこから、無ければ /media/<key> から読む */
export function mediaUrl(key: string | null | undefined): string | null {
  if (!key) return null;
  const base = isBundledKey(key) ? null : env.mediaPublicUrl;
  return base ? `${base}/${key}` : `/media/${key}`;
}

function localDir() {
  return path.resolve(/*turbopackIgnore: true*/ process.env.LOCAL_STORAGE_DIR ?? ".data/uploads");
}

async function blobModule() {
  return import("@vercel/blob");
}

const blobAccess = () => (process.env.BLOB_ACCESS === "private" ? "private" : "public") as "public" | "private";

// ----- S3 互換ストレージ（Cloudflare R2・Supabase Storage など） -----

/** 1回の呼び出しを待つ時間。止まったままにならないように切り上げる */
const S3_TIMEOUT_MS = 30_000;

let s3Cached: { id: string; client: AwsClient } | null = null;

/** 署名付きのリクエストを送る相手（設定が足りなければ StorageUnavailableError） */
function s3Target(key: string) {
  const s = env.s3;
  if (s.missing.length) {
    throw new StorageUnavailableError("unavailable", `${s.missing.join("・")} が設定されていません`);
  }
  const id = [s.endpoint, s.region, s.accessKeyId, s.secretAccessKey].join("\n");
  if (s3Cached?.id !== id) {
    // 署名だけに使う（送るのは s3Fetch）
    s3Cached = { id, client: new AwsClient({ accessKeyId: s.accessKeyId, secretAccessKey: s.secretAccessKey, service: "s3", region: s.region }) };
  }
  // パス形式（<エンドポイント>/<バケット>/<キー>）。R2・Supabase Storage のどちらでも使える
  const url = `${s.endpoint}/${encodeURIComponent(s.bucket)}/${key.split("/").map(encodeURIComponent).join("/")}`;
  return { client: s3Cached.client, url };
}

/** 5xx・429 のときにやり直す回数（多いと、止まっているときに待たされすぎる） */
const S3_RETRIES = 1;

/**
 * 署名して送る。aws4fetch の client.fetch() は使わない: あれは Request オブジェクトを fetch に渡すが、
 * Next.js のサーバーの fetch は Request を作り直すときに本文をストリームにするため、Content-Length の無い
 * chunked の送信になり、Cloudflare R2 は PUT を 411 MissingContentLength で断る。
 * そこで署名したヘッダーだけを使い、本文は元のバイト列のまま fetch に渡す（長さが分かるので Content-Length が付く）。
 */
async function s3Fetch(method: "PUT" | "GET" | "DELETE", key: string, init: { body?: Uint8Array<ArrayBuffer>; headers?: Record<string, string> } = {}) {
  const { client, url } = s3Target(key);
  const signal = AbortSignal.timeout(S3_TIMEOUT_MS);
  try {
    for (let attempt = 0; ; attempt++) {
      const signed = await client.sign(url, { method, body: init.body, headers: init.headers });
      const res = await fetch(signed.url, { method, headers: signed.headers, body: init.body, signal, cache: "no-store" });
      if (attempt >= S3_RETRIES || (res.status < 500 && res.status !== 429)) return res;
      await res.body?.cancel();
      await new Promise((resolve) => setTimeout(resolve, 50 + Math.random() * 100 * 2 ** attempt));
    }
  } catch (e) {
    const original = e instanceof Error ? `${e.name}: ${e.message}` : String(e);
    console.error("[storage] S3:", method, original);
    throw new StorageUnavailableError("unavailable", original);
  }
}

/** 失敗の応答（S3 の XML のエラー）を、原因が分かる形にする */
async function s3Failure(res: Response, what: string): Promise<StorageUnavailableError> {
  const text = await res.text().catch(() => "");
  const code = /<Code>([^<]*)<\/Code>/.exec(text)?.[1];
  const message = /<Message>([^<]*)<\/Message>/.exec(text)?.[1];
  const original = `${what}: HTTP ${res.status}${code ? ` ${code}` : ""}${message ? ` - ${message}` : ""}`;
  console.error("[storage] S3:", original);
  return new StorageUnavailableError(/suspend|paused/i.test(`${code} ${message}`) ? "suspended" : "unavailable", original);
}

// ----- 保存・読み出し・削除 -----

export async function putObject(key: string, data: Buffer | Uint8Array, contentType = contentTypeFor(key)) {
  if (!isSafeKey(key) || isBundledKey(key)) throw new Error(`invalid storage key: ${key}`);
  if (env.storageDriver === "blob") {
    const { put } = await blobModule();
    await put(key, Buffer.from(data), {
      access: blobAccess(),
      contentType,
      addRandomSuffix: false,
      allowOverwrite: true,
      cacheControlMaxAge: 60 * 60 * 24 * 365,
    }).catch(rethrowBlobError);
    return;
  }
  if (env.storageDriver === "s3") {
    const res = await s3Fetch("PUT", key, {
      body: data as Uint8Array<ArrayBuffer>, // sharp などが作る Buffer（SharedArrayBuffer ではない）
      headers: { "Content-Type": contentType, "Cache-Control": OBJECT_CACHE_CONTROL },
    });
    if (!res.ok) throw await s3Failure(res, "保存");
    await res.body?.cancel();
    return;
  }
  const file = path.join(/*turbopackIgnore: true*/ localDir(), key);
  await mkdir(/*turbopackIgnore: true*/ path.dirname(file), { recursive: true });
  await writeFile(/*turbopackIgnore: true*/ file, data);
}

/** 保存したファイルを読む。無ければ null、保存先が使えなければ StorageUnavailableError */
export async function getObject(key: string): Promise<StoredObject | null> {
  if (!isSafeKey(key) || isBundledKey(key)) return null;
  if (env.storageDriver === "blob") {
    const { get } = await blobModule();
    // 見つからないときは null が返り、それ以外の失敗（ストアの停止など）は例外になる
    const res = await get(key, { access: blobAccess() }).catch(rethrowBlobError);
    if (!res || res.statusCode !== 200 || !res.stream) return null;
    return { body: res.stream, contentType: res.blob.contentType || contentTypeFor(key), size: res.blob.size ?? undefined };
  }
  if (env.storageDriver === "s3") {
    const res = await s3Fetch("GET", key);
    if (res.status === 404) {
      await res.body?.cancel();
      return null;
    }
    if (!res.ok || !res.body) throw await s3Failure(res, "読み出し");
    const size = Number(res.headers.get("content-length"));
    return { body: res.body, contentType: res.headers.get("content-type") || contentTypeFor(key), size: size > 0 ? size : undefined };
  }
  const file = path.join(/*turbopackIgnore: true*/ localDir(), key);
  try {
    const info = await stat(/*turbopackIgnore: true*/ file);
    if (!info.isFile()) return null;
    const buf = await readFile(/*turbopackIgnore: true*/ file);
    return { body: new Uint8Array(buf), contentType: contentTypeFor(key), size: buf.length };
  } catch {
    return null;
  }
}

export async function deleteObject(key: string | null | undefined) {
  if (!key || !isSafeKey(key) || isBundledKey(key)) return;
  if (env.storageDriver === "blob") {
    const { del } = await blobModule();
    await del(key).catch(() => {});
    return;
  }
  if (env.storageDriver === "s3") {
    // 削除に失敗しても、投稿の削除などは続ける（画像が残るだけ）
    const res = await s3Fetch("DELETE", key).catch(() => null);
    if (res && !res.ok && res.status !== 404) await s3Failure(res, "削除"); // 原因をログに残す
    else await res?.body?.cancel();
    return;
  }
  await rm(/*turbopackIgnore: true*/ path.join(/*turbopackIgnore: true*/ localDir(), key), { force: true }).catch(() => {});
}

/** 指定キーで始まるファイルをまとめて削除（投稿画像の複数サイズなど） */
export async function deleteObjects(keys: (string | null | undefined)[]) {
  await Promise.all(keys.map((k) => deleteObject(k)));
}

import { mkdir, readFile, rm, writeFile, stat } from "node:fs/promises";
import path from "node:path";
import { env } from "./env";
import { HttpError } from "./http/respond";

/**
 * 画像などのファイル保存先。
 * - local: .data/uploads に保存（ローカル開発・テスト）
 * - blob : Vercel Blob に保存（本番）
 * どちらの場合も、ブラウザへは同じオリジンの /media/<key> から配信する。
 *
 * demo/ で始まるキーは、アプリに同梱したデバッグ・テスト用の写真（保存先には置かない。/media が直接配信する）。
 */
export type StoredObject = { body: ReadableStream<Uint8Array> | Uint8Array; contentType: string; size?: number };

/** 同梱の写真を指すキー（保存・削除の対象にしない） */
export const BUNDLED_PREFIX = "demo/";
export const isBundledKey = (key: string) => key.startsWith(BUNDLED_PREFIX);

/**
 * 保存先が使えない（Vercel Blob のストアの停止・接続の失敗など）。API では 503 を返す。
 * 停止は、無料プラン（Hobby）の月の上限を超えたときなどに起こり、コードからは再開できない。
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
        ? "画像の保存先（Vercel Blob）が停止しているため、画像を保存できません。管理者に連絡してください"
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

export function mediaUrl(key: string | null | undefined): string | null {
  return key ? `/media/${key}` : null;
}

function localDir() {
  return path.resolve(/*turbopackIgnore: true*/ process.env.LOCAL_STORAGE_DIR ?? ".data/uploads");
}

async function blobModule() {
  return import("@vercel/blob");
}

const blobAccess = () => (process.env.BLOB_ACCESS === "private" ? "private" : "public") as "public" | "private";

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
  await rm(/*turbopackIgnore: true*/ path.join(/*turbopackIgnore: true*/ localDir(), key), { force: true }).catch(() => {});
}

/** 指定キーで始まるファイルをまとめて削除（投稿画像の複数サイズなど） */
export async function deleteObjects(keys: (string | null | undefined)[]) {
  await Promise.all(keys.map((k) => deleteObject(k)));
}

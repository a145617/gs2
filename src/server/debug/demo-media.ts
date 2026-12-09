import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { BUNDLED_PREFIX } from "../storage";
import { prepareBundledImage, processAvatar, renderPostVariant, type BundledPostImage, type TileOptions } from "../images";
import { AVATAR_PHOTO_IDS, DEMO_PHOTOS, demoPhotoById, loadDemoPhoto, requireDemoPhoto, type DemoPhoto } from "./demo-photos";

// =============================================================================
// デバッグ・テスト用の写真（assets/demo-photos）を、画像の保存先を使わずに配信する。
// ダミー投稿・モザイクアートのマス・テスト用ユーザーのアイコンは、写真を保存先にアップロードせず、
// /media/demo/<写真ID>/<サイズ>.webp から、同梱の写真を縮小して返す。
// （保存先の無料枠の回数・容量を、マスを埋めるだけで使い切らないため）
// DEMO_MEDIA_DIR があれば、ビルドのときに作っておいた縮小版（npm run demo-media）をそこから返す
// （Render の無料インスタンスは CPU が 0.1 しかなく、開くたびに縮小すると遅いため）。
// =============================================================================

/** ダミー投稿の画像のキー（/media/demo/<id>/lg.webp・md.webp・sm.webp で配信） */
export const demoPostKey = (photo: Pick<DemoPhoto, "id">) => `${BUNDLED_PREFIX}${photo.id}`;

/** テスト用ユーザーのアイコンのキー */
export const demoAvatarKey = (photo: Pick<DemoPhoto, "id">) => `${BUNDLED_PREFIX}${photo.id}/avatar.webp`;

/** 同梱の写真を、投稿の画像として使う準備をする（色の特徴量・マスの画像などを作る。アップロードはしない） */
export async function prepareDemoPostImage(photo: DemoPhoto, opts: TileOptions = {}): Promise<BundledPostImage> {
  return prepareBundledImage(await requireDemoPhoto(photo), demoPostKey(photo), opts);
}

const KEY = /^demo\/([A-Za-z0-9_-]{4,32})\/(lg|md|sm|avatar)\.webp$/;
type ResizedSize = "md" | "sm" | "avatar";

/** 縮小版を作る */
async function resize(source: Buffer, size: ResizedSize): Promise<Buffer> {
  return size === "avatar" ? processAvatar(source) : renderPostVariant(source, size);
}

/** 作っておいた縮小版のファイル（DEMO_MEDIA_DIR が無ければ null） */
function prebuiltFile(id: string, size: ResizedSize, dir = process.env.DEMO_MEDIA_DIR): string | null {
  return dir ? path.join(/*turbopackIgnore: true*/ path.resolve(/*turbopackIgnore: true*/ dir), id, `${size}.webp`) : null;
}

/** 作った画像を少しだけ覚えておく（同じ写真の一覧を続けて開いたときに縮小し直さない） */
const cache = new Map<string, Uint8Array>();
const CACHE_LIMIT = 64;

/** /media/demo/... の画像を作る（そのキーの写真が無ければ null） */
export async function renderDemoMedia(key: string): Promise<Uint8Array | null> {
  const m = KEY.exec(key);
  const photo = m && demoPhotoById(m[1]);
  if (!m || !photo) return null;
  const hit = cache.get(key);
  if (hit) {
    cache.delete(key);
    cache.set(key, hit);
    return hit;
  }
  const size = m[2] as "lg" | ResizedSize;
  let body: Uint8Array | null = null;
  if (size !== "lg") {
    const file = prebuiltFile(photo.id, size);
    if (file) body = await readFile(/*turbopackIgnore: true*/ file).then((b) => new Uint8Array(b), () => null);
  }
  if (!body) {
    const source = await loadDemoPhoto(photo);
    if (!source) return null;
    // 写真は長辺1280pxの WebP なので、大きいサイズ（lg）はそのまま返す
    body = new Uint8Array(size === "lg" ? source : await resize(source, size));
  }
  cache.set(key, body);
  if (cache.size > CACHE_LIMIT) cache.delete(cache.keys().next().value!);
  return body;
}

/**
 * /media/demo/... で使う縮小版を、まとめて dir に作っておく（npm run demo-media）。
 * ダミー投稿・マスに使う全部の写真の md・sm と、テスト用ユーザーのアイコンの写真の avatar。作った枚数を返す。
 */
export async function prerenderDemoMedia(
  dir: string,
  opts: { concurrency: number; photos?: readonly DemoPhoto[]; avatarIds?: readonly string[] },
): Promise<number> {
  const photos = opts.photos ?? DEMO_PHOTOS;
  const avatarIds = new Set(opts.avatarIds ?? AVATAR_PHOTO_IDS);
  const jobs = photos.flatMap((photo) =>
    (["md", "sm", ...(avatarIds.has(photo.id) ? ["avatar" as const] : [])] as const).map((size) => ({ photo, size })),
  );
  let next = 0;
  let written = 0;
  async function worker() {
    while (next < jobs.length) {
      const { photo, size } = jobs[next++];
      const source = await requireDemoPhoto(photo);
      const file = prebuiltFile(photo.id, size, dir)!;
      await mkdir(/*turbopackIgnore: true*/ path.dirname(file), { recursive: true });
      await writeFile(/*turbopackIgnore: true*/ file, await resize(source, size));
      written++;
    }
  }
  await Promise.all(Array.from({ length: Math.max(1, opts.concurrency) }, worker));
  return written;
}

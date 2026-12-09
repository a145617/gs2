import { BUNDLED_PREFIX } from "../storage";
import { prepareBundledImage, processAvatar, renderPostVariant, type BundledPostImage, type TileOptions } from "../images";
import { demoPhotoById, loadDemoPhoto, requireDemoPhoto, type DemoPhoto } from "./demo-photos";

// =============================================================================
// デバッグ・テスト用の写真（assets/demo-photos）を、保存先（Vercel Blob）を使わずに配信する。
// ダミー投稿・モザイクアートのマス・テスト用ユーザーのアイコンは、写真を保存先にアップロードせず、
// /media/demo/<写真ID>/<サイズ>.webp から、同梱の写真を縮小して返す。
// （Blob の無料枠は月のアップロード回数が少なく、マスを埋めるだけで使い切ってしまうため）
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
  const source = await loadDemoPhoto(photo);
  if (!source) return null;
  const size = m[2] as "lg" | "md" | "sm" | "avatar";
  // 写真は長辺1280pxの WebP なので、大きいサイズ（lg）はそのまま返す
  const body = new Uint8Array(size === "lg" ? source : size === "avatar" ? await processAvatar(source) : await renderPostVariant(source, size));
  cache.set(key, body);
  if (cache.size > CACHE_LIMIT) cache.delete(cache.keys().next().value!);
  return body;
}

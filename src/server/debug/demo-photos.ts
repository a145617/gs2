import { readFile } from "node:fs/promises";
import path from "node:path";
import manifest from "../../../assets/demo-photos/photos.json";
import { colorCoverage, deltaE2000, hexToLab } from "@/lib/color";
import { MOSAIC_COLORS } from "@/lib/pixel-art";
import { normalizeForSearch } from "@/lib/search";
import { analysisPixels } from "../images";

// =============================================================================
// デバッグ・テスト用の写真素材（Unsplash の写真、assets/demo-photos/）。
// ダミー投稿・イベントのマス・テスト用ユーザーのアイコン・サンプルのRAW・疑似カメラの映像は、すべてこの写真から作る。
// 写真ごとに「何が写っているか・どんな雰囲気か・何色か」のタグと代表色、モザイクアートの色が写っている割合を持ち、
// お題に合う写真・指定の色がたくさん写っている写真を選べる。写真の色は加工せず、そのまま使う。
// =============================================================================

export type DemoPhoto = {
  /** Unsplash の写真ID */
  id: string;
  file: string;
  /** ダミー投稿のタイトル */
  title: string;
  /** 写っているもの・雰囲気・色・合うお題（日本語）。先頭の2つが主な被写体 */
  tags: string[];
  /** 主な色（日本語） */
  color: string;
  /** 代表色（#rrggbb） */
  hex: string;
  /** 撮影者（Unsplash での表示名） */
  by: string;
  /** Unsplash の写真のページ */
  url: string;
  /**
   * モザイクアートの色（MOSAIC_COLORS）それぞれが写っている割合（0〜1）。キーは色（#rrggbb）。
   * イベントの判定と同じく、縮小した写真の画素のうち ΔE2000 ≤ 22 のものの割合。5%未満の色は省く
   * （scripts/measure-demo-photos.ts で測る）
   */
  coverage?: Partial<Record<string, number>>;
  /** いちばん近い色がその色である画素の割合（見た目にその色と分かる度合い）。キー・省き方は coverage と同じ */
  share?: Partial<Record<string, number>>;
};

export const DEMO_PHOTOS: DemoPhoto[] = manifest as DemoPhoto[];

/** 決まった順に値を出す乱数（同じ種なら同じ結果になる） */
export function seededRandom(seed: number) {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return ((s >>> 0) % 100000) / 100000;
  };
}

/**
 * 写真がお題にどれだけ合うか（0 なら合わない）。
 * お題のタイトルに含まれるタグは重く、説明だけに含まれるタグは軽く数える。
 */
export function themeMatchScore(photo: Pick<DemoPhoto, "tags">, theme: { title: string; description?: string }): number {
  const title = normalizeForSearch(theme.title);
  const desc = normalizeForSearch(theme.description ?? "");
  let score = 0;
  for (const raw of photo.tags) {
    const tag = normalizeForSearch(raw);
    if (!tag) continue;
    if (tag === title) score += 4;
    else if (title.includes(tag)) score += 2;
    else if (desc.includes(tag)) score += 1;
  }
  return score;
}

/**
 * ダミー投稿に使う写真を count 枚選ぶ（同じ写真は使わない）。
 * お題に合う写真を先に（合うほど選ばれやすく）、足りない分はほかの写真からランダムに選ぶ。
 */
export function pickDemoPhotos(
  theme: { title: string; description?: string },
  count: number,
  random: () => number = Math.random,
): { photos: DemoPhoto[]; matched: number } {
  const scored = DEMO_PHOTOS.map((p) => ({ p, score: themeMatchScore(p, theme), r: random() }));
  // 合う写真: 点数に少しのゆらぎを足して並べる（毎回同じ写真ばかりにならないように）
  const matched = scored
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score + b.r * 1.5 - (a.score + a.r * 1.5))
    .map((x) => x.p);
  const others = scored
    .filter((x) => x.score === 0)
    .sort((a, b) => a.r - b.r)
    .map((x) => x.p);
  const n = Math.max(0, Math.min(count, DEMO_PHOTOS.length));
  const photos = [...matched, ...others].slice(0, n);
  return { photos, matched: Math.min(matched.length, n) };
}

/** 代表色が指定の色に近い順の写真 */
export function photosNearColor(hex: string): DemoPhoto[] {
  const target = hexToLab(hex);
  return DEMO_PHOTOS.map((p) => ({ p, d: deltaE2000(hexToLab(p.hex), target) }))
    .sort((a, b) => a.d - b.d)
    .map((x) => x.p);
}

/** 写真の割合（coverage）を前もって測ってある色と、そのときの色の近さの基準 */
const MEASURED = new Set(Object.values(MOSAIC_COLORS).map((c) => c.hex.toLowerCase()));
const MEASURED_DELTA_E = 22;
/** その場で測るときに調べる写真の数（代表色が近い順） */
const MEASURE_LIMIT = 40;

/** その場で測った写真の縮小画素（同じ写真を何度も読み込まない） */
const pixelCache = new Map<string, Buffer>();
async function measureCoverage(photo: DemoPhoto, hex: string, deltaE: number): Promise<number> {
  let px = pixelCache.get(photo.id);
  if (!px) {
    const buf = await loadDemoPhoto(photo);
    if (!buf) return 0;
    px = (await analysisPixels(buf)).data;
    pixelCache.set(photo.id, px);
  }
  return colorCoverage(px, 3, hex, deltaE);
}

/**
 * 指定の色がたくさん写っている写真。イベントの判定に合格する写真（ΔE ≤ deltaE の画素が threshold 以上）だけを、
 * 見た目にその色と分かる順に並べる。モザイクアートの色は前もって測った割合（photos.json の coverage・share）から選び、
 * ほかの色は、代表色が近い写真をその場で測る。合う写真が1枚も無ければ、いちばん多く写っている1枚だけを返す。
 */
export async function photosWithColor(
  hex: string,
  { deltaE = MEASURED_DELTA_E, threshold = 0.25 }: { deltaE?: number; threshold?: number } = {},
): Promise<DemoPhoto[]> {
  const key = hex.toLowerCase();
  // c: 判定に使う割合、order: 並べる順（大きいほど先）
  const scored: { p: DemoPhoto; c: number; order: number }[] =
    MEASURED.has(key) && deltaE === MEASURED_DELTA_E
      ? DEMO_PHOTOS.map((p) => ({ p, c: p.coverage?.[key] ?? 0, order: p.share?.[key] ?? 0 }))
      : await Promise.all(
          photosNearColor(hex)
            .slice(0, MEASURE_LIMIT)
            .map(async (p) => {
              const c = await measureCoverage(p, hex, deltaE);
              return { p, c, order: c };
            }),
        );
  scored.sort((a, b) => b.order - a.order || b.c - a.c);
  const ok = scored.filter((x) => x.c >= threshold).map((x) => x.p);
  if (ok.length > 0) return ok;
  return [scored.reduce((a, b) => (b.c > a.c ? b : a)).p];
}

/** 色ごとに使う写真の数（見た目にその色と分かる順に、この数までの中から選ぶ） */
export const PHOTOS_PER_COLOR = 24;

/**
 * 指定の色がたくさん写っている写真を1枚選ぶ（その色と分かる写真の中からランダムに）。
 * 疑似カメラの映像に使う（撮った写真がイベントの判定に合格するように）。
 */
export async function photoWithColor(
  hex: string,
  opts: { deltaE?: number; threshold?: number; random?: () => number } = {},
): Promise<DemoPhoto> {
  const list = (await photosWithColor(hex, opts)).slice(0, PHOTOS_PER_COLOR);
  return list[Math.floor((opts.random ?? Math.random)() * list.length) % list.length];
}

/** テスト用ユーザーのアイコンに使う写真（正方形に切り抜いても分かりやすいもの） */
export const AVATAR_PHOTO_IDS = [
  "uy5t-CJuIK4", // 布団の中の猫
  "5lRxNLHfZOY", // ひまわり一輪
  "TapDWPQUsQY", // 赤の中の一輪
  "YljyOLIE_N0", // 枝の桜
  "LdDewlTIn34", // 葉脈
  "swdRH05wYhA", // 大きなしゃぼん玉
  "1awGskRJlKs", // 草の上の猫
  "QhlWFtwBBlI", // ひとつの灯り
  "SGKQh9wNgAk", // たんぽぽの綿毛
  "UWidxu7nZNg", // ラテアート
  "8ZGgg6rhzxs", // 輪切りのオレンジ
  "SWAHvtC8S2E", // 芽吹き
  "3G6lrohVGR4", // ひとつだけの雲
  "IgDtMnJxYMg", // 空へ灯る
] as const;

export function demoPhotoById(id: string): DemoPhoto | null {
  return DEMO_PHOTOS.find((p) => p.id === id) ?? null;
}

/** テスト用ユーザーの n 番目のアイコンの写真 */
export function avatarPhoto(n: number): DemoPhoto {
  const id = AVATAR_PHOTO_IDS[((n % AVATAR_PHOTO_IDS.length) + AVATAR_PHOTO_IDS.length) % AVATAR_PHOTO_IDS.length];
  return demoPhotoById(id) ?? DEMO_PHOTOS[0];
}

/** 写真のファイルを読む（見つからなければ null） */
export async function loadDemoPhoto(photo: DemoPhoto): Promise<Buffer | null> {
  try {
    return await readFile(path.join(process.cwd(), "assets", "demo-photos", photo.file));
  } catch {
    return null;
  }
}

/** 写真のファイルを読む（見つからなければエラー。素材が無い環境では動かさない） */
export async function requireDemoPhoto(photo: DemoPhoto): Promise<Buffer> {
  const buf = await loadDemoPhoto(photo);
  if (!buf) throw new Error(`デバッグ用の写真（assets/demo-photos/${photo.file}）が見つかりません`);
  return buf;
}

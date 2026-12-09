import sharp from "sharp";
import { badRequest } from "./http/respond";
import { analyzeColors, deltaE2000, hexToLab, rgbToLab, type ColorFeatures } from "@/lib/color";
import { CELL_ASPECT } from "@/lib/pixel-art";

/** 受け付ける画像形式（ファイル先頭のバイトで判定） */
export function sniffImageType(buf: Uint8Array): "jpeg" | "png" | "webp" | null {
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return "jpeg";
  if (buf.length >= 8 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return "png";
  if (
    buf.length >= 12 &&
    buf[0] === 0x52 &&
    buf[1] === 0x49 &&
    buf[2] === 0x46 &&
    buf[3] === 0x46 &&
    buf[8] === 0x57 &&
    buf[9] === 0x45 &&
    buf[10] === 0x42 &&
    buf[11] === 0x50
  )
    return "webp";
  return null;
}

/** フォームから画像ファイルを取り出し、形式とサイズを確認する */
export async function readImageFile(form: FormData, field: string, maxBytes: number): Promise<Buffer> {
  const file = form.get(field);
  if (!(file instanceof Blob) || file.size === 0) throw badRequest("画像ファイルを選んでください");
  if (file.size > maxBytes) {
    throw badRequest(`画像が大きすぎます（${Math.round(maxBytes / 1024 / 1024)}MBまで）`);
  }
  const buf = Buffer.from(await file.arrayBuffer());
  if (!sniffImageType(buf)) throw badRequest("JPEG・PNG・WebP の画像を選んでください");
  return buf;
}

function pipeline(buf: Buffer) {
  // 撮影時の向きを反映し、位置情報などのメタデータは書き出さない（sharp の既定動作）
  return sharp(buf, { failOn: "error", limitInputPixels: 80_000_000 }).rotate();
}

/** アイコン画像: 正方形 320px の WebP */
export async function processAvatar(buf: Buffer): Promise<Buffer> {
  try {
    return await pipeline(buf)
      .resize(320, 320, { fit: "cover", position: "attention" })
      .webp({ quality: 82 })
      .toBuffer();
  } catch {
    throw badRequest("画像を読み込めませんでした。別の画像でお試しください");
  }
}

export { pipeline as imagePipeline };

/** 投稿画像の3つのサイズ（長辺の上限と画質） */
const VARIANTS = {
  lg: { size: 2048, quality: 84 },
  md: { size: 1080, quality: 80 },
  sm: { size: 480, quality: 76 },
} as const;
export type PostImageVariant = keyof typeof VARIANTS;

function variant(buf: Buffer, v: PostImageVariant) {
  const { size, quality } = VARIANTS[v];
  return pipeline(buf).resize(size, size, { fit: "inside", withoutEnlargement: true }).webp({ quality });
}

/** 投稿画像の1つのサイズの WebP を作る（同梱の写真を配信するときに使う） */
export async function renderPostVariant(buf: Buffer, v: PostImageVariant): Promise<Buffer> {
  return variant(buf, v).toBuffer();
}

/** 投稿画像から作る、表示と色の判定に使う情報 */
export type ImageFeatures = {
  /** モザイクアートのマスに使う縦長の小さな画像（data URL、tileWidth を指定したときだけ作る） */
  tile: string | null;
  placeholder: string;
  /** 大きいサイズ（lg）の画像の幅・高さ */
  width: number;
  height: number;
  colors: ColorFeatures;
  /** 色判定用の縮小画素（RGB, 96px 以内） */
  analysis: { data: Buffer; width: number; height: number };
};

/** 保存先にアップロードする投稿画像（3サイズの WebP） */
export type ProcessedPostImage = ImageFeatures & { lg: Buffer; md: Buffer; sm: Buffer };

/**
 * アプリに同梱した写真（デバッグ・テスト用）。保存先にはアップロードせず、
 * /media/<bundledKey>/lg.webp などから配信する（Vercel Blob の回数・容量を使わない）。
 */
export type BundledPostImage = ImageFeatures & { bundledKey: string };

export type PostImage = ProcessedPostImage | BundledPostImage;

export const isBundledImage = (img: PostImage): img is BundledPostImage => "bundledKey" in img;

/** マスの画像の横幅。全部並べると横 720px になる大きさにし、マス目が細かくても全体の容量が増えないようにする */
export const mosaicTileWidth = (gridW: number) => Math.max(24, Math.min(120, Math.round(720 / gridW)));

/** マスの画像の作り方: 横幅と、切り抜くときに優先する色（イベントの担当の色） */
export type TileOptions = { tileWidth?: number; tileColor?: { hex: string; deltaE: number } };

/** 色の判定に使う縮小画素（向きを直して 96px 以内に縮めた RGB） */
export async function analysisPixels(buf: Buffer): Promise<{ data: Buffer; width: number; height: number }> {
  const { data, info } = await pipeline(buf).resize(96, 96, { fit: "inside" }).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  return { data, width: info.width, height: info.height };
}

/** 範囲（画像の幅・高さに対する 0〜1 の割合） */
export type Region = { left: number; top: number; width: number; height: number };

/**
 * マスに使う範囲を選ぶ: 指定の色がいちばん多く写っている縦長（3:4）の範囲を、縮小画素（RGB）の上で探す。
 * 写真の色は変えずに、マスの色を絵の色に近づけるため。その色がほとんど写っていなければ null。
 */
export function bestTileRegion(px: ArrayLike<number>, w: number, h: number, hex: string, deltaE: number): Region | null {
  const target = hexToLab(hex);
  // 色が近い画素の数を、左上からの合計（積分画像）にしておく
  const W = w + 1;
  const sum = new Int32Array(W * (h + 1));
  for (let y = 0; y < h; y++) {
    let row = 0;
    for (let x = 0; x < w; x++) {
      const o = (y * w + x) * 3;
      if (deltaE2000(rgbToLab(px[o], px[o + 1], px[o + 2]), target) <= deltaE) row++;
      sum[(y + 1) * W + x + 1] = sum[y * W + x + 1] + row;
    }
  }
  const hits = (x: number, y: number, cw: number, ch: number) =>
    sum[(y + ch) * W + x + cw] - sum[y * W + x + cw] - sum[(y + ch) * W + x] + sum[y * W + x];
  const maxW = Math.min(w, Math.floor(h * CELL_ASPECT));
  const maxH = Math.min(h, Math.floor(w / CELL_ASPECT));
  let best: { x: number; y: number; cw: number; ch: number; coverage: number; score: number } | null = null;
  for (const scale of [1, 0.8, 0.62, 0.48]) {
    const cw = Math.max(3, Math.round(maxW * scale));
    const ch = Math.max(4, Math.round(maxH * scale));
    for (let y = 0; y + ch <= h; y += 2) {
      for (let x = 0; x + cw <= w; x += 2) {
        const coverage = hits(x, y, cw, ch) / (cw * ch);
        // 小さく切り抜くほど何が写っているか分かりにくくなるので、同じくらいなら大きい範囲を選ぶ
        const score = coverage + 0.05 * scale;
        if (!best || score > best.score) best = { x, y, cw, ch, coverage, score };
      }
    }
  }
  if (!best || best.coverage < 0.05) return null;
  return { left: best.x / w, top: best.y / h, width: best.cw / w, height: best.ch / h };
}

/** マスの画像（縦長の小さな WebP）。色の指定があれば、その色が多く写っている所を切り抜く */
async function makeTile(buf: Buffer, small: { data: Buffer; width: number; height: number }, opts: TileOptions): Promise<Buffer | null> {
  if (!opts.tileWidth) return null;
  const width = opts.tileWidth;
  const height = Math.round(width / CELL_ASPECT);
  const region = opts.tileColor ? bestTileRegion(small.data, small.width, small.height, opts.tileColor.hex, opts.tileColor.deltaE) : null;
  if (!region) return pipeline(buf).resize(width, height, { fit: "cover", position: "attention" }).webp({ quality: 60 }).toBuffer();
  // 縮小画素の上で選んだ範囲を、向きを直した元の画像の範囲に戻して切り抜く
  const meta = await sharp(buf).metadata();
  const turned = (meta.orientation ?? 1) >= 5;
  const W = (turned ? meta.height : meta.width) ?? small.width;
  const H = (turned ? meta.width : meta.height) ?? small.height;
  const left = Math.min(W - 1, Math.round(region.left * W));
  const top = Math.min(H - 1, Math.round(region.top * H));
  const extract = {
    left,
    top,
    width: Math.max(1, Math.min(W - left, Math.round(region.width * W))),
    height: Math.max(1, Math.min(H - top, Math.round(region.height * H))),
  };
  return pipeline(buf).extract(extract).resize(width, height, { fit: "cover" }).webp({ quality: 60 }).toBuffer();
}

/** ぼかし用プレビュー・マスの画像・色の特徴量 */
async function analyze(buf: Buffer, opts: TileOptions = {}): Promise<Omit<ImageFeatures, "width" | "height">> {
  const [ph, small] = await Promise.all([pipeline(buf).resize(24, 24, { fit: "inside" }).webp({ quality: 45 }).toBuffer(), analysisPixels(buf)]);
  const tile = await makeTile(buf, small, opts);
  return {
    tile: tile && `data:image/webp;base64,${tile.toString("base64")}`,
    placeholder: `data:image/webp;base64,${ph.toString("base64")}`,
    colors: analyzeColors(small.data, 3),
    analysis: small,
  };
}

/**
 * 投稿画像を処理する: 向きを補正し、3サイズの WebP・ぼかし用プレビュー・色の特徴量を作る。
 * メタデータ（位置情報など）は書き出さない。
 */
export async function processPostImage(buf: Buffer, opts: TileOptions = {}): Promise<ProcessedPostImage> {
  try {
    const [lg, md, sm, features] = await Promise.all([
      variant(buf, "lg").toBuffer({ resolveWithObject: true }),
      variant(buf, "md").toBuffer(),
      variant(buf, "sm").toBuffer(),
      analyze(buf, opts),
    ]);
    return { lg: lg.data, md, sm, width: lg.info.width, height: lg.info.height, ...features };
  } catch {
    throw badRequest("画像を読み込めませんでした。別の画像でお試しください");
  }
}

/**
 * 同梱の写真（WebP）を投稿の画像として使う準備をする。写真はそのまま lg として配信するので、
 * 幅・高さは写真そのものの大きさ（向きの指定があれば反映した大きさ）にする。
 */
export async function prepareBundledImage(buf: Buffer, bundledKey: string, opts: TileOptions = {}): Promise<BundledPostImage> {
  const [meta, features] = await Promise.all([sharp(buf).metadata(), analyze(buf, opts)]);
  if (!meta.width || !meta.height) throw new Error(`写真の大きさを読み取れません（${bundledKey}）`);
  const turned = (meta.orientation ?? 1) >= 5;
  return {
    bundledKey,
    width: turned ? meta.height : meta.width,
    height: turned ? meta.width : meta.height,
    ...features,
  };
}

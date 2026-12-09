import sharp from "sharp";
import { badRequest } from "./http/respond";
import { analyzeColors, type ColorFeatures } from "@/lib/color";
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

/** ぼかし用プレビュー・マスの画像・色の特徴量 */
async function analyze(buf: Buffer, tileWidth?: number): Promise<Omit<ImageFeatures, "width" | "height">> {
  const [ph, tile, small] = await Promise.all([
    pipeline(buf).resize(24, 24, { fit: "inside" }).webp({ quality: 45 }).toBuffer(),
    tileWidth
      ? pipeline(buf)
          .resize(tileWidth, Math.round(tileWidth / CELL_ASPECT), { fit: "cover", position: "attention" })
          .webp({ quality: 60 })
          .toBuffer()
      : null,
    pipeline(buf).resize(96, 96, { fit: "inside" }).removeAlpha().raw().toBuffer({ resolveWithObject: true }),
  ]);
  return {
    tile: tile && `data:image/webp;base64,${tile.toString("base64")}`,
    placeholder: `data:image/webp;base64,${ph.toString("base64")}`,
    colors: analyzeColors(small.data, 3),
    analysis: { data: small.data, width: small.info.width, height: small.info.height },
  };
}

/**
 * 投稿画像を処理する: 向きを補正し、3サイズの WebP・ぼかし用プレビュー・色の特徴量を作る。
 * メタデータ（位置情報など）は書き出さない。
 */
export async function processPostImage(buf: Buffer, opts: { tileWidth?: number } = {}): Promise<ProcessedPostImage> {
  try {
    const [lg, md, sm, features] = await Promise.all([
      variant(buf, "lg").toBuffer({ resolveWithObject: true }),
      variant(buf, "md").toBuffer(),
      variant(buf, "sm").toBuffer(),
      analyze(buf, opts.tileWidth),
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
export async function prepareBundledImage(buf: Buffer, bundledKey: string, opts: { tileWidth?: number } = {}): Promise<BundledPostImage> {
  const [meta, features] = await Promise.all([sharp(buf).metadata(), analyze(buf, opts.tileWidth)]);
  if (!meta.width || !meta.height) throw new Error(`写真の大きさを読み取れません（${bundledKey}）`);
  const turned = (meta.orientation ?? 1) >= 5;
  return {
    bundledKey,
    width: turned ? meta.height : meta.width,
    height: turned ? meta.width : meta.height,
    ...features,
  };
}

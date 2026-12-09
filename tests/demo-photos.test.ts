import { describe, expect, it } from "vitest";
import { existsSync, statSync } from "node:fs";
import path from "node:path";
import sharp from "sharp";
import {
  DEMO_PHOTOS,
  loadDemoPhoto,
  PHOTOS_PER_COLOR,
  photosWithColor,
  photoWithColor,
  pickDemoPhotos,
  seededRandom,
  themeMatchScore,
} from "@/server/debug/demo-photos";
import { colorCoverage } from "@/lib/color";
import { MOSAIC_COLORS } from "@/lib/pixel-art";
import { analysisPixels } from "@/server/images";
import { DEFAULT_THEME_POOL } from "@/server/seed/theme-pool";

describe("デバッグ用のダミー投稿の写真（Unsplash の500枚）", () => {
  it("500枚そろっていて、ファイル・撮影者・写真のページ・タグがある", () => {
    expect(DEMO_PHOTOS).toHaveLength(500);
    expect(new Set(DEMO_PHOTOS.map((p) => p.id)).size).toBe(500);
    for (const p of DEMO_PHOTOS) {
      const file = path.join(process.cwd(), "assets", "demo-photos", p.file);
      expect(existsSync(file), p.file).toBe(true);
      expect(statSync(file).size).toBeLessThan(400 * 1024);
      expect(p.url).toBe(`https://unsplash.com/photos/${p.id}`);
      expect(p.by.length).toBeGreaterThan(0);
      expect(p.title.length).toBeGreaterThan(0);
      expect(p.tags.length).toBeGreaterThanOrEqual(4);
    }
  });

  it("色と主題がばらついている（10色以上・どの色も2割以下、主な被写体は50種類以上）", () => {
    const colors = new Map<string, number>();
    for (const p of DEMO_PHOTOS) colors.set(p.color, (colors.get(p.color) ?? 0) + 1);
    expect(colors.size).toBeGreaterThanOrEqual(10);
    expect(Math.max(...colors.values())).toBeLessThanOrEqual(DEMO_PHOTOS.length * 0.2);
    expect(new Set(DEMO_PHOTOS.map((p) => p.tags[0])).size).toBeGreaterThanOrEqual(50);
  });

  it("毎朝のお題の候補すべてに、合う写真が2枚以上ある", () => {
    const thin = DEFAULT_THEME_POOL.map((t) => ({ title: t.title, n: DEMO_PHOTOS.filter((p) => themeMatchScore(p, t) > 0).length })).filter(
      (x) => x.n < 2,
    );
    expect(thin).toEqual([]);
  });

  it("お題のタイトルに合う写真ほど点数が高い（タイトルそのもの > タイトルの一部 > 説明だけ）", () => {
    const photo = { tags: ["雨", "窓の外", "ガラス", "静けさ"] };
    expect(themeMatchScore(photo, { title: "雨" })).toBeGreaterThan(themeMatchScore(photo, { title: "雨の音" }));
    expect(themeMatchScore(photo, { title: "雨の音" })).toBeGreaterThan(themeMatchScore(photo, { title: "しずく", description: "雨の日に" }));
    expect(themeMatchScore(photo, { title: "しずく", description: "雨の日に" })).toBeGreaterThan(0);
    expect(themeMatchScore(photo, { title: "ごはん", description: "今日の一皿" })).toBe(0);
    // 全角・半角のゆれ、色の名前（「赤いもの」に「赤」が合う）
    expect(themeMatchScore({ tags: ["赤"] }, { title: "赤いもの" })).toBeGreaterThan(0);
  });

  it("お題に合う写真を優先して選び、足りない分はほかの写真で埋める（同じ写真は使わない）", () => {
    const random = seededRandom(42);
    const rain = pickDemoPhotos({ title: "雨", description: "濡れた街、しずく、雨の気配。" }, 3, random);
    expect(rain.photos).toHaveLength(3);
    expect(rain.matched).toBe(3);
    for (const p of rain.photos) expect(p.tags.some((t) => ["雨", "傘", "窓の外"].includes(t))).toBe(true);

    // 合う写真より多く選ぶと、合う写真をすべて使い、残りはほかの写真で埋める
    const redTheme = { title: "赤いもの", description: "目に飛び込んでくる赤。" };
    const redMatches = DEMO_PHOTOS.filter((p) => themeMatchScore(p, redTheme) > 0).length;
    expect(redMatches).toBeGreaterThan(5);
    const red = pickDemoPhotos(redTheme, redMatches + 10, random);
    expect(new Set(red.photos.map((p) => p.id)).size).toBe(redMatches + 10);
    expect(red.matched).toBe(redMatches);
    // 合う写真が先に並ぶ
    for (const p of red.photos.slice(0, red.matched)) expect(themeMatchScore(p, redTheme)).toBeGreaterThan(0);
    for (const p of red.photos.slice(red.matched)) expect(themeMatchScore(p, redTheme)).toBe(0);

    // どの言葉にも合わないお題なら、ばらばらの写真を選ぶ
    const none = pickDemoPhotos({ title: "ζ" }, 10, random);
    expect(none.matched).toBe(0);
    expect(none.photos).toHaveLength(10);
    expect(new Set(none.photos.map((p) => p.color)).size).toBeGreaterThanOrEqual(3);

    // 枚数は写真の数まで
    expect(pickDemoPhotos({ title: "空" }, DEMO_PHOTOS.length + 100, random).photos).toHaveLength(DEMO_PHOTOS.length);
  });

  it("モザイクアートの色は、判定に合格する写真だけを、見た目にその色と分かる順に選ぶ（写真の色は加工しない）", async () => {
    const measured = async (p: (typeof DEMO_PHOTOS)[number], hex: string) => colorCoverage((await analysisPixels((await loadDemoPhoto(p))!)).data, 3, hex, 22);
    for (const { hex } of Object.values(MOSAIC_COLORS)) {
      const key = hex.toLowerCase();
      const list = await photosWithColor(hex);
      expect(list.length, hex).toBeGreaterThan(0);
      for (const p of list) expect(p.coverage?.[key] ?? 0, `${hex} ${p.title}`).toBeGreaterThanOrEqual(0.25);
      for (let i = 1; i < list.length; i++) expect(list[i - 1].share?.[key] ?? 0).toBeGreaterThanOrEqual(list[i].share?.[key] ?? 0);
      // photos.json の割合は、写真そのものを測った値と同じ（写真を差し替えたら測り直す: scripts/measure-demo-photos.ts）
      expect(await measured(list[0], hex)).toBeCloseTo(list[0].coverage?.[key] ?? 0, 2);
    }
    // 合格ラインを上げると、合う写真は減る
    expect((await photosWithColor(MOSAIC_COLORS.k.hex, { threshold: 0.9 })).length).toBeLessThan((await photosWithColor(MOSAIC_COLORS.k.hex)).length);
  });

  it(`モザイクアートの11色どれにも、はっきりその色と分かる写真が${PHOTOS_PER_COLOR}枚以上ある（マスを同じ写真ばかりで埋めない）`, async () => {
    for (const { hex, name } of Object.values(MOSAIC_COLORS)) {
      const key = hex.toLowerCase();
      const clear = (await photosWithColor(hex)).filter((p) => (p.share?.[key] ?? 0) >= 0.3);
      expect(clear.length, name).toBeGreaterThanOrEqual(PHOTOS_PER_COLOR);
    }
  });

  it("ほかの色（画像から作った絵の色など）は、代表色が近い写真をその場で測って選ぶ", async () => {
    const list = await photosWithColor("#12131c");
    expect(list.length).toBeGreaterThan(0);
    for (const p of list.slice(0, 5)) expect(colorCoverage((await analysisPixels((await loadDemoPhoto(p))!)).data, 3, "#12131c", 22)).toBeGreaterThanOrEqual(0.25);
    const one = await photoWithColor("#12131c", { random: seededRandom(1) });
    expect(list.map((p) => p.id)).toContain(one.id);
  });

  it("写真のファイルを読み込める（投稿の画像の処理に渡せる）", async () => {
    const buf = await loadDemoPhoto(DEMO_PHOTOS[0]);
    expect(buf).not.toBeNull();
    const meta = await sharp(buf!).metadata();
    expect(meta.format).toBe("webp");
    expect(Math.max(meta.width ?? 0, meta.height ?? 0)).toBeLessThanOrEqual(1280);
    expect(await loadDemoPhoto({ ...DEMO_PHOTOS[0], file: "missing.webp" })).toBeNull();
  });
});

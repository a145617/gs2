import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { asc, eq } from "drizzle-orm";
import sharp from "sharp";
import { closeDb, db } from "@/server/db/client";
import { events, notifications, posts, users } from "@/server/db/schema";
import {
  artFromImage,
  assignColor,
  createEvent,
  createEventPost,
  endEventNow,
  ensureDailyEvent,
  getCurrentEventInfo,
  getDailySchedule,
  getEventDetail,
  setDailyEnabled,
  suggestedGridSize,
} from "@/server/services/events";
import { deletePost } from "@/server/services/posts";
import { bestTileRegion, processPostImage } from "@/server/images";
import { colorCoverage } from "@/lib/color";
import { seedThemePool } from "@/server/services/themes";
import { CELL_ASPECT, MOSAIC_COLORS, PRESET_SIZE, PRESET_SIZES, PRESETS, PRESET_KEYS, nameColor, pixelize, presetSize, type PixelArt } from "@/lib/pixel-art";
import { resetDb } from "./support/db";
import { makeImage, makeUser } from "./support/factories";

const AT = new Date("2026-11-20T12:00:00+09:00");
const HOUR = 3600_000;
const meta = { mode: "auto" as const };

const TWO_COLORS: PixelArt = {
  w: 2,
  h: 2,
  palette: [
    { hex: "#12131c", name: "夜の黒" },
    { hex: "#d64545", name: "赤" },
  ],
  cells: [0, 0, 1, 1],
};

async function makeEvent(art: PixelArt = TWO_COLORS) {
  return createEvent({
    title: "テストの絵",
    art,
    startsAt: new Date(AT.getTime() - HOUR),
    endsAt: new Date(AT.getTime() + 48 * HOUR),
    source: "debug",
  });
}

describe("ピクセルアート", () => {
  it("用意された絵は、決まった11色のうち3〜4色で手描きした 8×8 の絵", () => {
    const fixed = new Set<string>(Object.values(MOSAIC_COLORS).map((c) => c.hex));
    expect(PRESET_KEYS.length).toBeGreaterThanOrEqual(12);
    for (const key of PRESET_KEYS) {
      const art = PRESETS[key].build();
      expect([art.w, art.h]).toEqual([PRESET_SIZE, PRESET_SIZE]);
      expect(art.cells).toHaveLength(64);
      expect(art.palette.length).toBeGreaterThanOrEqual(3);
      expect(art.palette.length).toBeLessThanOrEqual(4);
      for (const p of art.palette) expect(fixed.has(p.hex)).toBe(true);
      // どの色も使われている
      expect(new Set(art.cells).size).toBe(art.palette.length);
    }
  });

  it("大きいマス目では、8×8 の絵を縦横そのまま2倍・3倍…に広げる（形が崩れない）", () => {
    for (const key of PRESET_KEYS) {
      const small = PRESETS[key].build();
      for (const size of PRESET_SIZES) {
        const art = PRESETS[key].build(size);
        const k = size / PRESET_SIZE;
        expect([art.w, art.h]).toEqual([size, size]);
        expect(art.palette).toEqual(small.palette);
        for (let j = 0; j < size; j += 3) {
          for (let i = 0; i < size; i += 3) expect(art.cells[j * size + i]).toBe(small.cells[Math.floor(j / k) * 8 + Math.floor(i / k)]);
        }
      }
    }
    // 8 の倍数でない大きさは、近い大きさにそろえる
    expect([presetSize(4), presetSize(12), presetSize(20), presetSize(30), presetSize(60)]).toEqual([8, 16, 24, 32, 48]);
    expect(PRESETS[PRESET_KEYS[0]].build(10).w).toBe(8);
  });

  it("画像を減色してピクセルアートにできる（色には名前が付く）", () => {
    const rgb: number[] = [];
    for (let i = 0; i < 64; i++) rgb.push(...(i < 32 ? [220, 40, 40] : [30, 60, 200]));
    const art = pixelize(rgb, 8, 8, 4);
    expect(art.palette.length).toBe(2);
    expect(art.palette.map((p) => p.name).sort()).toEqual(["赤", "青"].sort());
    expect(nameColor("#111111")).toBe("黒");
  });

  it("アップロードした画像は、縦長のマスに並べてもゆがまないように切り抜かれる", async () => {
    // 450×600 の中央に直径300の円。縦長のマス（37.5×50）では、横8マス・縦6マスで丸く見える
    const image = await sharp(
      Buffer.from('<svg width="450" height="600"><rect width="450" height="600" fill="#f5f5f5"/><circle cx="225" cy="300" r="150" fill="#d63a3a"/></svg>'),
    )
      .png()
      .toBuffer();
    const art = await artFromImage(image, 12, 12, 2);
    const red = art.palette.findIndex((p) => p.name === "赤");
    const filled = art.cells.flatMap((c, i) => (c === red ? [[i % 12, Math.floor(i / 12)]] : []));
    expect(new Set(filled.map(([x]) => x)).size).toBe(8);
    expect(new Set(filled.map(([, y]) => y)).size).toBe(6);
  });
});

describe("イベント（仕様: 特定の色を指定され、その色を多く含む写真を1ピクセルとして集め、1つの絵を完成させる）", () => {
  beforeEach(async () => {
    await resetDb();
    await seedThemePool();
  });
  afterAll(closeDb);

  it("参加者には、埋まっていないマスが多く担当者の少ない色が偏りなく割り当てられる", async () => {
    const ev = await makeEvent();
    const a = await makeUser("A");
    const b = await makeUser("B");
    const ca = await assignColor(ev.id, a.id);
    const cb = await assignColor(ev.id, b.id);
    expect(new Set([ca, cb]).size).toBe(2);
    expect(await assignColor(ev.id, a.id)).toBe(ca); // 一度決まった色は変わらない
    const info = await getCurrentEventInfo(a.viewer, AT);
    expect(info.event?.id).toBe(ev.id);
    expect(info.myColor?.index).toBe(ca);
  });

  it("指定の色が多い写真だけ受け付け、その色の空きマスを1つ埋める", async () => {
    const ev = await makeEvent();
    const u = await makeUser("U");
    const color = TWO_COLORS.palette[await assignColor(ev.id, u.id)];
    const other = TWO_COLORS.palette.find((p) => p.hex !== color.hex)!;
    await expect(
      createEventPost(u.viewer, ev.id, { title: "違う色", caption: "", tags: "", meta }, await makeImage(other.hex), AT),
    ).rejects.toMatchObject({ status: 400 });

    const res = await createEventPost(u.viewer, ev.id, { title: "夜空", caption: "", tags: "", meta }, await makeImage(color.hex), AT);
    expect(res.coverage).toBeGreaterThan(0.9);
    expect(TWO_COLORS.cells[res.cellIndex]).toBe(TWO_COLORS.palette.indexOf(color));
    expect(res.post.kind).toBe("event");
    expect(res.post.event?.colorName).toBe(color.name);
    const detail = await getEventDetail(u.viewer, ev.id, AT);
    const cell = detail.cells.find((c) => c.i === res.cellIndex)!;
    expect(cell.postId).toBe(res.post.id);
    expect(cell.tile).toMatch(/^data:image\/webp/);
    // マスの画像は縦長（3:4）
    const tile = await sharp(Buffer.from(cell.tile!.split(",")[1], "base64")).metadata();
    expect(tile.width! / tile.height!).toBeCloseTo(CELL_ASPECT, 1);
    expect(detail.event.filledCells).toBe(1);
    expect(detail.myColor?.myPosts).toBe(1);
  });

  it("完成する前に写真を消すと、そのマスが空いて、もう一度埋められる", async () => {
    const ev = await makeEvent();
    const u = await makeUser("U");
    const shoot = async () => {
      const color = TWO_COLORS.palette[await assignColor(ev.id, u.id)];
      return createEventPost(u.viewer, ev.id, { title: "x", caption: "", tags: "", meta }, await makeImage(color.hex, 64, 64), AT);
    };
    const first = await shoot();
    expect((await getEventDetail(u.viewer, ev.id, AT)).event).toMatchObject({ filledCells: 1, participants: 1 });
    await deletePost(u.viewer, first.post.id);
    expect((await getEventDetail(u.viewer, ev.id, AT)).event).toMatchObject({ filledCells: 0, participants: 0 });
    for (let i = 0; i < 3; i++) expect((await shoot()).completed).toBe(false);
    const last = await shoot();
    expect(last.completed).toBe(true);
    // 完成したあとに消しても、絵は完成したまま
    await deletePost(u.viewer, last.post.id);
    expect((await getEventDetail(u.viewer, ev.id, AT)).event).toMatchObject({ status: "completed", filledCells: 4 });
  });

  it("担当の色が埋まりきったら別の色が割り当てられ、すべて埋まると絵が完成する", async () => {
    const ev = await makeEvent();
    const u = await makeUser("U");
    const v = await makeUser("V");
    const shoot = async (who: typeof u) => {
      const idx = await assignColor(ev.id, who.id);
      return createEventPost(who.viewer, ev.id, { title: "x", caption: "", tags: "", meta }, await makeImage(TWO_COLORS.palette[idx].hex, 64, 64), AT);
    };
    const r1 = await shoot(u);
    const r2 = await shoot(u);
    expect(r2.cellIndex).not.toBe(r1.cellIndex);
    // u の色が埋まりきったので、次は別の色が割り当てられる
    const next = await assignColor(ev.id, u.id);
    expect(TWO_COLORS.cells[r1.cellIndex]).not.toBe(next);
    await shoot(v);
    const last = await shoot(u);
    expect(last.completed).toBe(true);
    const [row] = await db.select().from(events);
    expect(row.completedAt).not.toBeNull();
    const detail = await getEventDetail(u.viewer, ev.id, AT);
    expect(detail.event.status).toBe("completed");
    expect(detail.cells.every((c) => c.postId)).toBe(true);
    await expect(shoot(v)).rejects.toMatchObject({ status: 409 });
    // 完成のお知らせは、写真でマスを埋めた人にだけ1回ずつ届く（見ただけの人には届かない）
    const sent = await db.select().from(notifications).where(eq(notifications.type, "event"));
    expect(sent.map((n) => n.userId).sort()).toEqual([u.id, v.id].sort());
    expect(String(sent[0].data.message)).toContain("完成しました");
  });

  describe("毎日のモザイクアート（仕様: 毎日開催する）", () => {
    const FIVE = new Date("2026-11-20T05:00:00+09:00");
    const DAY = 24 * HOUR;
    const all = () => db.select().from(events).orderBy(asc(events.startsAt), asc(events.createdAt));

    it("朝5時以降の最初のアクセスで、その日の分が1つだけ始まる（翌朝5時まで。完成予定は16時）", async () => {
      const u = await makeUser("U");
      // 同時に何人がアクセスしても1つだけ
      await Promise.all(Array.from({ length: 12 }, () => ensureDailyEvent(AT)));
      const rows = await all();
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({ source: "auto", startsAt: FIVE, endsAt: new Date(FIVE.getTime() + DAY), gridW: 8, gridH: 8 });
      const info = await getCurrentEventInfo(u.viewer, AT);
      expect(info.event).toMatchObject({ id: rows[0].id, status: "active", totalCells: 64, participants: 0 });
      expect(info.event?.dueAt).toBe(new Date("2026-11-20T16:00:00+09:00").toISOString());
      expect(info.nextDailyAt).toBe(new Date("2026-11-21T05:00:00+09:00").toISOString());
      expect(info.myColor).not.toBeNull();
      // 毎日ホームに出るので、開始のお知らせは送らない
      expect(await db.select().from(notifications)).toHaveLength(0);
    });

    it("翌朝5時に新しい絵に切り替わる。最近の絵は続けて出ない", async () => {
      const keys: (string | null)[] = [];
      for (let d = 0; d < 10; d++) {
        await ensureDailyEvent(new Date(FIVE.getTime() + d * DAY - 1000));
        await ensureDailyEvent(new Date(FIVE.getTime() + d * DAY));
      }
      const rows = await all();
      expect(rows).toHaveLength(11); // 4:59:59 は前日の分
      for (const [i, r] of rows.entries()) {
        expect(r.startsAt).toEqual(new Date(FIVE.getTime() + (i - 1) * DAY));
        keys.push(r.presetKey);
      }
      expect(new Set(keys).size).toBe(11);
    });

    it("管理者のイベントの開催中は始まらず、終わったあとに始まる。予約したイベントが始まると、その日の分は終わる", async () => {
      const u = await makeUser("U");
      const admin = await makeEvent(); // 〜 AT + 48時間
      await ensureDailyEvent(AT);
      expect(await all()).toHaveLength(1);
      const after = new Date(admin.endsAt.getTime() + HOUR);
      expect((await getCurrentEventInfo(u.viewer, after)).event).toMatchObject({ source: "auto", status: "active" });

      const reserved = await createEvent({
        title: "予約のイベント",
        art: TWO_COLORS,
        startsAt: new Date(after.getTime() + HOUR),
        endsAt: new Date(after.getTime() + 3 * HOUR),
        source: "admin",
      });
      expect((await getCurrentEventInfo(u.viewer, after)).upcoming?.id).toBe(reserved.id);
      const during = await getCurrentEventInfo(u.viewer, new Date(after.getTime() + 2 * HOUR));
      expect(during.event).toMatchObject({ id: reserved.id, dueAt: reserved.endsAt.toISOString() });
      const daily = (await all()).filter((e) => e.source === "auto");
      expect(daily).toHaveLength(1);
      expect(daily[0].endsAt).toEqual(reserved.startsAt);
    });

    it("早めに終わらせた日は作り直さず、次の日にまた始まる。オフにすると始まらない", async () => {
      const u = await makeUser("U");
      const first = (await getCurrentEventInfo(u.viewer, AT)).event!;
      await endEventNow(first.id, AT);
      const later = new Date(AT.getTime() + HOUR);
      expect((await getCurrentEventInfo(u.viewer, later)).event).toBeNull();
      const nextDay = new Date(AT.getTime() + DAY);
      expect((await getCurrentEventInfo(u.viewer, nextDay)).event).toMatchObject({ source: "auto" });

      await setDailyEnabled(false);
      const off = await getCurrentEventInfo(u.viewer, new Date(AT.getTime() + 2 * DAY));
      expect(off).toMatchObject({ event: null, nextDailyAt: null });
      expect(await getDailySchedule(AT)).toEqual({ enabled: false, nextAt: null });
    });

    it("マス目は、最近投稿した人の数に合わせて 8×8 から 16×16・24×24 に大きくなる", async () => {
      expect(await suggestedGridSize(AT)).toBe(8);
      // 最近2週間に130人が投稿していれば、1人2枚ほどで埋まる 16×16（256マス）
      const people = await db
        .insert(users)
        .values(Array.from({ length: 130 }, (_, i) => ({ handle: `grid${i}`, displayName: `人${i}` })))
        .returning({ id: users.id });
      await db.insert(posts).values(
        people.map((p) => ({
          userId: p.id,
          kind: "theme" as const,
          title: "x",
          imageKey: `posts/${p.id}`,
          width: 3,
          height: 4,
          placeholder: "",
          colors: { dominant: [], hist: [] } as never,
          meta,
          createdAt: new Date(AT.getTime() - DAY),
        })),
      );
      expect(await suggestedGridSize(AT)).toBe(16);
      expect(await suggestedGridSize(new Date(AT.getTime() + 20 * DAY))).toBe(8);
    });
  });

  it("夜空（黒）の写真で黒のマスを埋められる（例: 黒が指定されたので夜空を撮る）", async () => {
    const ev = await makeEvent({ w: 2, h: 2, palette: [{ hex: "#12131c", name: "夜の黒" }], cells: [0, 0, 0, 0] });
    const u = await makeUser("U");
    // Unsplash の星空の写真
    const night = await makeImage("#12131c", 400, 300);
    const res = await createEventPost(u.viewer, ev.id, { title: "夜空", caption: "", tags: "", meta }, night, AT);
    expect(res.coverage).toBeGreaterThan(0.8);
  });

  it("マスの画像は、担当の色がいちばん多く写っている所を切り抜く（写真の色は変えない）", async () => {
    // 左の 1/3 が赤、残りが青の横長の写真（赤は全体の 1/3 なので判定には合格する）
    const image = await sharp(
      Buffer.from('<svg width="1200" height="800"><rect width="1200" height="800" fill="#2050c0"/><rect width="400" height="800" fill="#d02020"/></svg>'),
    )
      .jpeg({ quality: 90 })
      .toBuffer();
    const ev = await makeEvent({ w: 2, h: 2, palette: [{ hex: "#d02020", name: "赤" }], cells: [0, 0, 0, 0] });
    const u = await makeUser("U");
    const res = await createEventPost(u.viewer, ev.id, { title: "赤と青", caption: "", tags: "", meta }, image, AT);
    expect(res.coverage).toBeGreaterThan(0.3);
    const row = await db.query.posts.findFirst({ where: eq(posts.id, res.post.id) });
    const tilePixels = async (dataUrl: string) => sharp(Buffer.from(dataUrl.split(",")[1], "base64")).removeAlpha().raw().toBuffer();
    // マスの画像は赤い所（色はそのまま）
    expect(colorCoverage(await tilePixels(row!.tile!), 3, "#d02020", 22)).toBeGreaterThan(0.9);
    // 同じ写真でも、青の担当なら青い所を切り抜く
    const blue = await processPostImage(image, { tileWidth: 60, tileColor: { hex: "#2050c0", deltaE: 22 } });
    expect(colorCoverage(await tilePixels(blue.tile!), 3, "#2050c0", 22)).toBeGreaterThan(0.9);
    expect(colorCoverage(await tilePixels(blue.tile!), 3, "#d02020", 22)).toBeLessThan(0.05);
  });

  it("切り抜く範囲は、その色がいちばん多い縦長（3:4）の範囲。その色がほとんど無ければ選ばない", () => {
    // 48×48 の画素で、右下の 24×32 だけが赤
    const w = 48;
    const h = 48;
    const px: number[] = [];
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) px.push(...(x >= 24 && y >= 16 ? [208, 32, 32] : [32, 80, 192]));
    const r = bestTileRegion(px, w, h, "#d02020", 22)!;
    expect(r.width / r.height).toBeCloseTo((CELL_ASPECT * h) / w, 1);
    expect(r.left + r.width).toBeGreaterThan(0.9);
    expect(r.top).toBeGreaterThanOrEqual(0.3);
    expect(bestTileRegion(px, w, h, "#20c040", 22)).toBeNull();
  });
});

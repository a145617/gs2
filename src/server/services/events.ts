import { and, asc, desc, eq, gt, gte, isNotNull, isNull, lt, lte, ne, sql } from "drizzle-orm";
import sharp from "sharp";
import { db } from "../db/client";
import { eventCells, eventParticipants, events, notifications, posts, users, type EventRow } from "../db/schema";
import { badRequest, conflict, notFound } from "../http/respond";
import { mosaicTileWidth, processPostImage } from "../images";
import { getSetting, setSetting } from "../settings";
import { insertPost, deletePostImages, hydratePosts, type CreatePostInput, type ViewerCtx } from "./posts";
import { colorCoverage } from "@/lib/color";
import { CELL_ASPECT, pixelize, PRESET_SIZE, PRESET_SIZES, PRESETS, PRESET_KEYS, type PixelArt } from "@/lib/pixel-art";
import { currentThemeDayStart, MOSAIC_DUE_HOUR, nextThemeChange, THEME_CHANGE_HOUR } from "@/lib/time";
import type { CurrentEventResponse, EventCellDTO, EventColor, EventDTO, EventDetailResponse, EventPostResult, MyEventColor } from "@/lib/types";

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
/** 管理者がイベントを開催するときの既定の長さ */
export const DEFAULT_EVENT_HOURS = 24;
const DAILY_ENABLED_KEY = "events.autoEnabled";
/** 毎日のモザイクアートを二重に作らないためのロックの番号（値に意味はない） */
const DAILY_LOCK = 20261209;

/** トランザクションの中でも外でも使えるDB */
type Executor = Pick<typeof db, "select" | "insert" | "transaction">;

// ------------------------------------------------------------------ 状態・表示用データ
export function eventStatus(e: Pick<EventRow, "startsAt" | "endsAt" | "completedAt">, at: Date): EventDTO["status"] {
  if (e.startsAt > at) return "upcoming";
  if (e.endsAt <= at) return "ended";
  if (e.completedAt) return "completed";
  return "active";
}

/**
 * 完成予定時刻。毎日のモザイクアートはその日の16時（間に合わなければ、翌朝5時まで受け付ける）、
 * 管理者・デバッグのイベントは終了時刻。
 */
export function eventDueAt(e: Pick<EventRow, "source" | "startsAt" | "endsAt">): Date {
  if (e.source !== "auto") return e.endsAt;
  const due = new Date(currentThemeDayStart(e.startsAt).getTime() + (MOSAIC_DUE_HOUR - THEME_CHANGE_HOUR) * HOUR);
  return due > e.startsAt && due < e.endsAt ? due : e.endsAt;
}

async function colorStats(eventId: string) {
  const rows = await db
    .select({
      colorIndex: eventCells.colorIndex,
      total: sql<number>`count(*)::int`,
      filled: sql<number>`count(${eventCells.postId})::int`,
    })
    .from(eventCells)
    .where(eq(eventCells.eventId, eventId))
    .groupBy(eventCells.colorIndex);
  return new Map(rows.map((r) => [r.colorIndex, r]));
}

export async function toEventDTO(e: EventRow, at: Date): Promise<EventDTO> {
  const [stats, [p]] = await Promise.all([
    colorStats(e.id),
    db
      .select({ n: sql<number>`count(distinct ${eventCells.userId})::int` })
      .from(eventCells)
      .where(and(eq(eventCells.eventId, e.id), isNotNull(eventCells.postId))),
  ]);
  const palette: EventColor[] = e.palette.map((c, index) => ({
    index,
    hex: c.hex,
    name: c.name,
    total: stats.get(index)?.total ?? 0,
    filled: stats.get(index)?.filled ?? 0,
  }));
  return {
    id: e.id,
    title: e.title,
    description: e.description,
    gridW: e.gridW,
    gridH: e.gridH,
    palette,
    threshold: e.threshold,
    deltaE: e.deltaE,
    startsAt: e.startsAt.toISOString(),
    endsAt: e.endsAt.toISOString(),
    dueAt: eventDueAt(e).toISOString(),
    completedAt: e.completedAt?.toISOString() ?? null,
    status: eventStatus(e, at),
    totalCells: palette.reduce((a, c) => a + c.total, 0),
    filledCells: palette.reduce((a, c) => a + c.filled, 0),
    participants: p?.n ?? 0,
    source: e.source,
  };
}

// ------------------------------------------------------------------ 作成
export type EventInput = {
  title: string;
  description?: string;
  art: PixelArt;
  threshold?: number;
  deltaE?: number;
  startsAt: Date;
  endsAt: Date;
  source: "auto" | "admin" | "debug";
  presetKey?: string | null;
  createdById?: string | null;
};

export async function createEvent(input: EventInput, ex: Executor = db): Promise<EventRow> {
  const { art } = input;
  if (art.w < 2 || art.h < 2 || art.w > 64 || art.h > 64) throw badRequest("マス目は 2〜64 の範囲で指定してください");
  if (art.cells.length !== art.w * art.h) throw badRequest("絵のデータが正しくありません");
  if (input.endsAt <= input.startsAt) throw badRequest("終了時刻は開始時刻より後にしてください");
  return ex.transaction(async (tx) => {
    const [ev] = await tx
      .insert(events)
      .values({
        title: input.title,
        description: input.description ?? "",
        gridW: art.w,
        gridH: art.h,
        palette: art.palette,
        cells: art.cells,
        threshold: input.threshold ?? 0.25,
        deltaE: input.deltaE ?? 22,
        startsAt: input.startsAt,
        endsAt: input.endsAt,
        source: input.source,
        presetKey: input.presetKey ?? null,
        createdById: input.createdById ?? null,
      })
      .returning();
    const rows = art.cells.map((colorIndex, cellIndex) => ({ eventId: ev.id, cellIndex, colorIndex }));
    for (let i = 0; i < rows.length; i += 1000) await tx.insert(eventCells).values(rows.slice(i, i + 1000));
    return ev;
  });
}

/** 用意された絵を、一辺 size マス（8・16・24・32・40・48 のどれか。ほかの値は近い大きさにそろえる）で作る */
export function buildPreset(presetKey: string, size: number): PixelArt {
  const preset = PRESETS[presetKey];
  if (!preset) throw badRequest("絵のプリセットが見つかりません");
  return preset.build(size);
}

/** 管理者がアップロードした画像から、ピクセルアートを作る */
export async function artFromImage(image: Buffer, w: number, h: number, colors: number): Promise<PixelArt> {
  try {
    // マスは縦長なので、先に出来上がりの縦横比で切り抜いてから、1マス1画素に縮める（絵がゆがまないように）
    const scale = 16;
    const cropped = await sharp(image, { limitInputPixels: 80_000_000 })
      .rotate()
      .resize(w * scale, Math.round((h * scale) / CELL_ASPECT), { fit: "cover", position: "attention" })
      .png()
      .toBuffer();
    const data = await sharp(cropped).resize(w, h, { fit: "fill" }).removeAlpha().raw().toBuffer();
    return pixelize(data, w, h, Math.max(2, Math.min(12, colors)));
  } catch {
    throw badRequest("画像を読み込めませんでした");
  }
}

/** 指定したユーザーたちにモザイクアートのお知らせを送る */
async function notifyUsers(userIds: string[], data: Record<string, unknown>, at: Date) {
  for (let i = 0; i < userIds.length; i += 500) {
    const chunk = userIds.slice(i, i + 500);
    if (chunk.length === 0) continue;
    await db.insert(notifications).values(chunk.map((userId) => ({ userId, type: "event" as const, data, createdAt: at })));
  }
}

/** イベント開始のお知らせを全員に送る（1つのイベントにつき1回だけ） */
export async function notifyEventStart(ev: EventRow) {
  const marked = await db
    .update(events)
    .set({ notifiedAt: new Date() })
    .where(and(eq(events.id, ev.id), isNull(events.notifiedAt)))
    .returning({ id: events.id });
  if (marked.length === 0) return;
  const rows = await db.select({ id: users.id }).from(users).where(eq(users.status, "active"));
  await notifyUsers(
    rows.map((r) => r.id),
    { title: ev.title, eventId: ev.id, message: `イベント「${ev.title}」が始まりました。あなたの色で1ピクセルを撮りに行こう` },
    ev.startsAt,
  );
}

// ------------------------------------------------------------------ 毎日のモザイクアート（朝5時に始まり、翌朝5時まで受け付ける）
async function activeUserCount(at: Date): Promise<number> {
  const [row] = await db
    .select({ n: sql<number>`count(distinct ${posts.userId})::int` })
    .from(posts)
    .where(gte(posts.createdAt, new Date(at.getTime() - 14 * DAY)));
  return row?.n ?? 0;
}

/**
 * 1日で埋められるマス目の大きさ（8×8・16×16・24×24）。用意された絵（8×8）を縦横そのまま・2倍・3倍に広げた大きさで、
 * 最近投稿した人が1人2枚ほど撮れば埋まるときだけ大きくする
 */
export async function suggestedGridSize(at: Date): Promise<number> {
  const n = await activeUserCount(at);
  const scale = Math.max(1, Math.min(3, Math.floor(Math.sqrt(n * 2) / PRESET_SIZE)));
  return PRESET_SIZES[scale - 1];
}

/** その日の絵を選ぶ（最近使った絵は避ける） */
async function pickPreset(): Promise<string> {
  const recent = await db
    .select({ key: events.presetKey })
    .from(events)
    .where(eq(events.source, "auto"))
    .orderBy(desc(events.startsAt))
    .limit(Math.floor(PRESET_KEYS.length * 0.7));
  const used = new Set(recent.map((r) => r.key));
  const candidates = PRESET_KEYS.filter((k) => !used.has(k));
  return candidates[Math.floor(Math.random() * candidates.length)];
}

/** 時刻 at の日のモザイクアートの内容（始まりは既定でその日の朝5時） */
async function dailyEventInput(at: Date, startsAt = currentThemeDayStart(at)): Promise<EventInput> {
  const [presetKey, size] = await Promise.all([pickPreset(), suggestedGridSize(at)]);
  const preset = PRESETS[presetKey];
  return {
    title: preset.name,
    description: `${preset.description}。指定された色が多く写った写真で、みんなで1枚の絵を完成させよう。`,
    art: preset.build(size),
    startsAt,
    endsAt: nextThemeChange(at),
    source: "auto",
    presetKey,
  };
}

/** その日のモザイクアートがもう作られているか（早めに終了させたものも含む） */
async function hasDailyEvent(at: Date, ex: Executor = db): Promise<boolean> {
  const rows = await ex
    .select({ id: events.id })
    .from(events)
    .where(and(eq(events.source, "auto"), gte(events.startsAt, currentThemeDayStart(at)), lt(events.startsAt, nextThemeChange(at))))
    .limit(1);
  return rows.length > 0;
}

/**
 * 毎日のモザイクアートを（無ければ）始める。朝5時以降の最初のアクセスで1つだけ作る（cron 不要）。
 * 管理者のイベントの開催中は始めず、終わったあとに始める。早めに終了させた日は作り直さない。
 */
export async function ensureDailyEvent(at: Date): Promise<void> {
  if ((await findCurrentEvent(at)) || !(await isDailyEnabled()) || (await hasDailyEvent(at))) return;
  const input = await dailyEventInput(at);
  await db.transaction(async (tx) => {
    // 同時にアクセスした人がいても1つだけになるよう、順番に確かめる
    await tx.execute(sql`SELECT pg_advisory_xact_lock(${DAILY_LOCK})`);
    if (!(await hasDailyEvent(at, tx))) await createEvent(input, tx);
  });
}

/** デバッグ: その日のモザイクアートを、新しい絵で今すぐ始める */
export async function startDailyEvent(at: Date): Promise<EventRow> {
  return createEvent(await dailyEventInput(at, at));
}

export const isDailyEnabled = () => getSetting<boolean>(DAILY_ENABLED_KEY, true);
export const setDailyEnabled = (enabled: boolean) => setSetting(DAILY_ENABLED_KEY, enabled);

/** 毎日の開催の設定と、次に始まる時刻 */
export async function getDailySchedule(at: Date) {
  const enabled = await isDailyEnabled();
  return { enabled, nextAt: enabled ? nextThemeChange(at).toISOString() : null };
}

// ------------------------------------------------------------------ 取得
/** 開催中（完成済みで期間内のものを含む）のイベント */
export async function findCurrentEvent(at: Date): Promise<EventRow | null> {
  const rows = await db
    .select()
    .from(events)
    .where(and(lte(events.startsAt, at), gt(events.endsAt, at)))
    .orderBy(desc(events.startsAt))
    .limit(1);
  return rows[0] ?? null;
}

/** 管理者が予約した、次のイベント */
async function findUpcoming(at: Date): Promise<EventRow | null> {
  const rows = await db
    .select()
    .from(events)
    .where(and(gt(events.startsAt, at), ne(events.source, "auto")))
    .orderBy(asc(events.startsAt))
    .limit(1);
  return rows[0] ?? null;
}

export async function getEventRow(id: string): Promise<EventRow> {
  if (!/^[0-9a-f-]{36}$/.test(id)) throw notFound("イベントが見つかりませんでした");
  const row = await db.query.events.findFirst({ where: eq(events.id, id) });
  if (!row) throw notFound("イベントが見つかりませんでした");
  return row;
}

export async function listEvents(at: Date) {
  const rows = await db.select().from(events).where(lte(events.startsAt, at)).orderBy(desc(events.startsAt)).limit(30);
  return Promise.all(rows.map((r) => toEventDTO(r, at)));
}

// ------------------------------------------------------------------ 色の割り当て
/**
 * 参加者に色を割り当てる。まだ埋まっていないマスが多く、担当者の少ない色を優先する
 * （みんなで協力して絵が完成するように、偏りなく割り振る）。
 */
export async function assignColor(eventId: string, userId: string): Promise<number> {
  const existing = await db.query.eventParticipants.findFirst({
    where: and(eq(eventParticipants.eventId, eventId), eq(eventParticipants.userId, userId)),
  });
  const stats = await colorStats(eventId);
  if (existing) {
    const s = stats.get(existing.colorIndex);
    if (s && s.filled < s.total) return existing.colorIndex;
  }
  const assigned = await db
    .select({ colorIndex: eventParticipants.colorIndex, n: sql<number>`count(*)::int` })
    .from(eventParticipants)
    .where(eq(eventParticipants.eventId, eventId))
    .groupBy(eventParticipants.colorIndex);
  const assignedMap = new Map(assigned.map((a) => [a.colorIndex, a.n]));
  let best = -1;
  let bestScore = -1;
  for (const [index, s] of stats) {
    const remaining = s.total - s.filled;
    if (remaining <= 0) continue;
    const score = remaining / (1 + (assignedMap.get(index) ?? 0)) + Math.random() * 0.01;
    if (score > bestScore) {
      bestScore = score;
      best = index;
    }
  }
  if (best < 0) return existing?.colorIndex ?? 0; // すべて埋まっている（完成）
  if (existing) {
    await db
      .update(eventParticipants)
      .set({ colorIndex: best, assignedAt: new Date() })
      .where(and(eq(eventParticipants.eventId, eventId), eq(eventParticipants.userId, userId)));
    return best;
  }
  await db.insert(eventParticipants).values({ eventId, userId, colorIndex: best }).onConflictDoNothing();
  const row = await db.query.eventParticipants.findFirst({
    where: and(eq(eventParticipants.eventId, eventId), eq(eventParticipants.userId, userId)),
  });
  return row?.colorIndex ?? best;
}

/** 閲覧者の担当色（開催中なら必要に応じて割り当てる） */
async function myColorOf(ev: EventRow, userId: string, at: Date): Promise<MyEventColor> {
  if (eventStatus(ev, at) !== "active") {
    const p = await db.query.eventParticipants.findFirst({
      where: and(eq(eventParticipants.eventId, ev.id), eq(eventParticipants.userId, userId)),
    });
    if (!p) return null;
    return { index: p.colorIndex, ...ev.palette[p.colorIndex], myPosts: await countMyCells(ev.id, userId) };
  }
  const index = await assignColor(ev.id, userId);
  const c = ev.palette[index];
  return { index, hex: c.hex, name: c.name, myPosts: await countMyCells(ev.id, userId) };
}

async function countMyCells(eventId: string, userId: string) {
  const [row] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(eventCells)
    .where(and(eq(eventCells.eventId, eventId), eq(eventCells.userId, userId), isNotNull(eventCells.postId)));
  return row?.n ?? 0;
}

/**
 * 予約されていたイベントが始まっていたら、その日のモザイクアートを終えて、開始のお知らせを送る（cron 不要）。
 * 毎日のモザイクアートは、いつもホームに出るのでお知らせを送らない。
 */
export async function ensureStartNotifications(at: Date): Promise<void> {
  const due = await db
    .select()
    .from(events)
    .where(and(ne(events.source, "auto"), lte(events.startsAt, at), gt(events.endsAt, at), isNull(events.notifiedAt)));
  for (const ev of due) {
    await db
      .update(events)
      .set({ endsAt: ev.startsAt })
      .where(and(eq(events.source, "auto"), lt(events.startsAt, ev.startsAt), gt(events.endsAt, ev.startsAt)));
    await notifyEventStart(ev);
  }
}

/** 開催中のイベントをすべて終了する（新しいイベントを今すぐ始めるとき） */
export async function endActiveEvents(at: Date): Promise<number> {
  const active = await db
    .select({ id: events.id })
    .from(events)
    .where(and(lte(events.startsAt, at), gt(events.endsAt, at)));
  for (const e of active) await endEventNow(e.id, at);
  return active.length;
}

/** 管理者: イベントの名前・説明・終了日時を変更する */
export async function updateEvent(id: string, patch: { title?: string; description?: string; endsAt?: Date }) {
  const row = await getEventRow(id);
  if (patch.endsAt && patch.endsAt <= row.startsAt) throw badRequest("終了日時は開始日時より後にしてください");
  const [u] = await db
    .update(events)
    .set({
      ...(patch.title !== undefined ? { title: patch.title } : {}),
      ...(patch.description !== undefined ? { description: patch.description } : {}),
      ...(patch.endsAt ? { endsAt: patch.endsAt } : {}),
    })
    .where(eq(events.id, id))
    .returning();
  return u;
}

/** 管理者: 開始前のイベントを取り消す */
export async function deleteUpcomingEvent(id: string, at: Date) {
  if (!/^[0-9a-f-]{36}$/.test(id)) throw notFound("イベントが見つかりませんでした");
  const rows = await db
    .delete(events)
    .where(and(eq(events.id, id), gt(events.startsAt, at)))
    .returning({ id: events.id });
  if (rows.length === 0) throw badRequest("開始前のイベントのみ取り消せます");
}

/** 管理者: 予定・開催中・終了済みのすべてのイベント（新しい順） */
export async function listAllEvents(at: Date) {
  const rows = await db.select().from(events).orderBy(desc(events.startsAt)).limit(50);
  return Promise.all(rows.map((r) => toEventDTO(r, at)));
}

export async function getCurrentEventInfo(viewer: ViewerCtx, at: Date): Promise<CurrentEventResponse> {
  await ensureStartNotifications(at);
  await ensureDailyEvent(at);
  const [cur, upcoming, daily] = await Promise.all([findCurrentEvent(at), findUpcoming(at), getDailySchedule(at)]);
  return {
    event: cur ? await toEventDTO(cur, at) : null,
    myColor: cur ? await myColorOf(cur, viewer.id, at) : null,
    upcoming: upcoming ? await toEventDTO(upcoming, at) : null,
    nextDailyAt: daily.nextAt,
    serverNow: at.toISOString(),
  };
}

/** イベントの詳細（ピクセルアートの全マス） */
export async function getEventDetail(viewer: ViewerCtx, eventId: string, at: Date): Promise<EventDetailResponse> {
  const ev = await getEventRow(eventId);
  if (ev.startsAt > at && viewer.role !== "admin") throw notFound("イベントが見つかりませんでした");
  const cellRows = await db
    .select({ i: eventCells.cellIndex, c: eventCells.colorIndex, postId: eventCells.postId, tile: posts.tile, status: posts.status })
    .from(eventCells)
    .leftJoin(posts, eq(posts.id, eventCells.postId))
    .where(eq(eventCells.eventId, eventId))
    .orderBy(asc(eventCells.cellIndex));
  const cells: EventCellDTO[] = cellRows.map((r) => {
    const ok = r.postId && r.status === "visible";
    return { i: r.i, c: r.c, postId: ok ? r.postId : null, tile: ok ? r.tile : null };
  });
  return {
    event: await toEventDTO(ev, at),
    cells,
    myColor: await myColorOf(ev, viewer.id, at),
    serverNow: at.toISOString(),
  };
}

// ------------------------------------------------------------------ 投稿

/**
 * イベントに投稿する: 指定された色が画面に十分含まれているか判定し、合格ならその色の空いているマスを1つ埋める。
 */
export async function createEventPost(
  viewer: ViewerCtx,
  eventId: string,
  input: Omit<CreatePostInput, "themeId">,
  image: Buffer,
  at: Date,
): Promise<EventPostResult> {
  const ev = await getEventRow(eventId);
  const status = eventStatus(ev, at);
  if (status === "upcoming") throw badRequest("このイベントはまだ始まっていません");
  if (status === "ended") throw badRequest("このイベントは終了しました");
  if (status === "completed") throw conflict("この絵はすでに完成しました。ご協力ありがとうございました", "event_completed");

  const colorIndex = await assignColor(ev.id, viewer.id);
  const target = ev.palette[colorIndex];
  // マスの画像は、担当の色がいちばん多く写っている所を切り抜く（写真の色は変えない）
  const processed = await processPostImage(image, { tileWidth: mosaicTileWidth(ev.gridW), tileColor: { hex: target.hex, deltaE: ev.deltaE } });
  const coverage = colorCoverage(processed.analysis.data, 3, target.hex, ev.deltaE);
  if (coverage < ev.threshold) {
    throw badRequest(
      `指定の色「${target.name}」が足りません（写真の${Math.round(coverage * 100)}%。${Math.round(ev.threshold * 100)}%以上必要です）`,
      { coverage, required: ev.threshold, color: target },
    );
  }

  const row = await insertPost(viewer, { ...input, kind: "event", themeId: null, eventId: ev.id }, processed, at);
  // その色の空いているマスを1つ選んで埋める（同時に投稿されても重ならないようにロックする）
  const claimed = await db.execute<{ cell_index: number }>(sql`
    UPDATE ${eventCells} SET post_id = ${row.id}, user_id = ${viewer.id}, coverage = ${coverage}, filled_at = ${at.toISOString()}::timestamptz
    WHERE event_id = ${ev.id} AND cell_index = (
      SELECT cell_index FROM ${eventCells}
      WHERE event_id = ${ev.id} AND color_index = ${colorIndex} AND post_id IS NULL
      ORDER BY random() LIMIT 1 FOR UPDATE SKIP LOCKED
    )
    RETURNING cell_index
  `);
  if (claimed.length === 0) {
    // ちょうど同じ色のマスが埋まりきった
    await db.update(posts).set({ status: "deleted" }).where(eq(posts.id, row.id));
    await deletePostImages(row.imageKey);
    await assignColor(ev.id, viewer.id);
    throw conflict("あなたの色のマスはすべて埋まりました。新しい色を割り当てたので、もう一度撮ってみてください", "color_full");
  }

  const completed = await completeIfFilled(ev, at);
  const [post] = await hydratePosts([row], viewer, at);
  return { post, cellIndex: claimed[0].cell_index, coverage, completed };
}

/** すべてのマスが埋まっていたら完成にして、写真でマスを埋めた全員に知らせる（完成させたのがこの呼び出しなら true） */
export async function completeIfFilled(ev: EventRow, at: Date): Promise<boolean> {
  const [{ remaining }] = await db
    .select({ remaining: sql<number>`count(*)::int` })
    .from(eventCells)
    .where(and(eq(eventCells.eventId, ev.id), isNull(eventCells.postId)));
  if (remaining > 0) return false;
  const done = await db
    .update(events)
    .set({ completedAt: at })
    .where(and(eq(events.id, ev.id), isNull(events.completedAt)))
    .returning({ id: events.id });
  if (done.length === 0) return false;
  const ps = await db
    .selectDistinct({ id: users.id })
    .from(eventCells)
    .innerJoin(users, eq(users.id, eventCells.userId))
    .where(eq(eventCells.eventId, ev.id));
  await notifyUsers(
    ps.map((p) => p.id),
    { title: ev.title, eventId: ev.id, message: `モザイクアート「${ev.title}」が完成しました！ご協力ありがとうございました` },
    at,
  );
  return true;
}

/** 管理者・デバッグ: 今すぐ終了する */
export async function endEventNow(id: string, at: Date) {
  if (!/^[0-9a-f-]{36}$/.test(id)) throw notFound("イベントが見つかりませんでした");
  const [row] = await db
    .update(events)
    .set({ endsAt: at })
    .where(and(eq(events.id, id), lte(events.startsAt, at), gt(events.endsAt, at)))
    .returning();
  if (!row) throw badRequest("開催中のイベントではありません");
  return row;
}

import { sql } from "drizzle-orm";
import sharp from "sharp";
import { db } from "../db/client";
import { env } from "../env";
import { getClockOffsetMs, now } from "../clock";
import { nameKeySql } from "../db/schema";
import { randomId } from "../auth/tokens";
import { processPostImage } from "../images";
import { DEMO_PHOTOS, demoPhotoById, requireDemoPhoto } from "../debug/demo-photos";
import { deleteObject, getObject, putObject, StorageUnavailableError } from "../storage";
import { renderDemoMedia } from "../debug/demo-media";
import { getSetting, SETTING_KEYS } from "../settings";
import { DEFAULT_AUTO_HIDE } from "./moderation";
import { isLocked, type GateInfo } from "./posts";
import { getCurrentTheme } from "./themes";
import { popularity } from "./feed";
import { colorCoverage } from "@/lib/color";
import { collectTags, extractTags } from "@/lib/hashtags";
import { PRESET_SIZE, PRESETS, PRESET_KEYS } from "@/lib/pixel-art";
import { normalizeForSearch, splitQuery } from "@/lib/search";
import { nextThemeChange, themeDayKey } from "@/lib/time";

// =============================================================================
// デバッグモードの自己診断。サーバー側の各機能（DB・画像の保存・写真の処理・お題の切り替え計算など）を
// その環境で実際に動かして確かめる（デプロイ先での動作確認にも使う）。
// =============================================================================

export type SelfTestResult = { id: string; name: string; ok: boolean; detail: string; ms: number };

/** 保存先が使えないときの、原因と対処の説明（デバッグモードでは誰でも見られるので、接続先や鍵は書かない） */
function storageAdvice(e: StorageUnavailableError): string {
  if (env.storageDriver === "s3") {
    return (
      `S3 互換ストレージを使えません（${e.original}）。` +
      "S3_ENDPOINT・S3_REGION・S3_BUCKET・S3_ACCESS_KEY_ID・S3_SECRET_ACCESS_KEY を確認してください" +
      "（Cloudflare R2 なら S3_REGION は auto、API トークンには対象のバケットへの Object Read & Write の権限が必要です）"
    );
  }
  if (e.reason === "suspended") {
    return (
      `Vercel Blob のストアが停止しています（${e.original}）。` +
      "無料プラン（Hobby）では、月の上限（アップロードなどの操作 2,000回・キャッシュにない読み出し 10,000回・容量 1GB・転送量 10GB）を超えると止まり、" +
      "30日たつか Pro プランに上げるまで再開しません。Vercel のダッシュボードの Usage で、Blob の使用量を確認してください" +
      "（上限を超えていなければ、Vercel 側で止められた可能性があります）"
    );
  }
  return `Vercel Blob に接続できません（${e.original}）。BLOB_READ_WRITE_TOKEN と BLOB_ACCESS の設定を確認してください`;
}

/** 公開URL（S3_PUBLIC_URL）から、保存したファイルをブラウザと同じように（署名なしで）読めるか */
async function checkPublicUrl(base: string, key: string, expected: Buffer) {
  const hint =
    "バケットの公開設定（Cloudflare R2 なら、バケットの Settings で Public Development URL を有効にする）と、" +
    "表示された URL が S3_PUBLIC_URL と同じかを確認してください";
  let res: Response;
  try {
    res = await fetch(`${base}/${key}`, { cache: "no-store", signal: AbortSignal.timeout(15_000) });
  } catch (e) {
    throw new Error(`公開用の URL（S3_PUBLIC_URL）に接続できません（${e instanceof Error ? e.message : String(e)}）。${hint}`);
  }
  assert(res.ok, `公開用の URL（S3_PUBLIC_URL）から読み出せません（HTTP ${res.status}）。${hint}`);
  const bytes = Buffer.from(await res.arrayBuffer());
  assert(bytes.equals(expected), "公開用の URL（S3_PUBLIC_URL）から読んだ内容が、保存した内容と違います。同じバケットを指しているか確認してください");
}

/** 保存した画像をどこから配信しているか */
function storageDeliveryNote(publicUrl: string | null): string {
  if (publicUrl) return "。画像はブラウザが公開URLから直接読み込みます（公開URLからの読み出しも確認）";
  if (env.storageDriver !== "s3") return "";
  if (process.env.S3_PUBLIC_URL?.trim()) return "。S3_PUBLIC_URL が https:// で始まっていないため使わず、画像はアプリの /media から配信しています";
  return "。S3_PUBLIC_URL が無いため、画像はアプリの /media から配信しています（アプリのサーバーの転送量を使います）";
}

type Check = { id: string; name: string; run: () => Promise<string> };

function assert(cond: unknown, message: string): asserts cond {
  if (!cond) throw new Error(message);
}

const REQUIRED_TABLES = [
  "users", "sessions", "themes", "theme_pool", "posts", "hashtags", "likes", "bookmarks", "comments", "follows",
  "notifications", "mutes", "reports", "post_views", "events", "event_cells", "event_participants", "warnings", "audit_logs",
];

const CHECKS: Check[] = [
  {
    id: "db",
    name: "データベースに接続でき、必要な表がそろっている",
    run: async () => {
      const rows = await db.execute<{ name: string; ok: boolean }>(
        sql`SELECT t AS name, to_regclass(t) IS NOT NULL AS ok FROM unnest(${sql.raw(`ARRAY[${REQUIRED_TABLES.map((t) => `'${t}'`).join(",")}]`)}) AS t`,
      );
      const missing = rows.filter((r) => !r.ok).map((r) => r.name);
      assert(missing.length === 0, `足りない表: ${missing.join(", ")}（npm run db:migrate を実行してください）`);
      return `${REQUIRED_TABLES.length}個の表を確認`;
    },
  },
  {
    id: "storage",
    name: "画像の保存・読み出し・削除ができる（ストレージ）",
    run: async () => {
      const key = `selftest/${randomId(16)}.txt`;
      const body = Buffer.from(`hitokoma selftest ${Date.now()}`);
      const publicUrl = env.mediaPublicUrl;
      try {
        await putObject(key, body, "text/plain");
        const got = await getObject(key);
        assert(got, "保存したファイルを読み出せません");
        const bytes =
          got.body instanceof Uint8Array ? Buffer.from(got.body) : Buffer.from(await new Response(got.body as ReadableStream).arrayBuffer());
        assert(bytes.equals(body), "読み出した内容が保存した内容と違います");
        // ブラウザが直接読みに行く公開URLからも、同じ内容が読めるか
        if (publicUrl) await checkPublicUrl(publicUrl, key, body);
      } catch (e) {
        if (e instanceof StorageUnavailableError) throw new Error(storageAdvice(e));
        throw e;
      } finally {
        await deleteObject(key);
      }
      const where = { blob: "Vercel Blob", s3: "S3 互換ストレージ", local: "ローカル（.data/uploads）" }[env.storageDriver];
      return `${where} に ${body.length} バイトを保存して読み出し、削除${storageDeliveryNote(publicUrl)}`;
    },
  },
  {
    id: "bundled",
    name: "デバッグ用の写真は、保存先を使わずに配信できる（ダミー投稿・マス・テスト用ユーザーのアイコン）",
    run: async () => {
      const photo = demoPhotoById("gJILnne_HFg") ?? DEMO_PHOTOS[0];
      const sizes = await Promise.all(
        (["lg", "sm", "avatar"] as const).map(async (v) => {
          const body = await renderDemoMedia(`demo/${photo.id}/${v}.webp`);
          assert(body, `「${photo.title}」の ${v} を作れません`);
          const meta = await sharp(body).metadata();
          assert(meta.format === "webp", `${v} が WebP ではありません`);
          return `${v} ${meta.width}×${meta.height}`;
        }),
      );
      return `「${photo.title}」: ${sizes.join(" / ")}（保存先へのアップロードなし）`;
    },
  },
  {
    id: "image",
    name: "写真の処理（向きの補正・3サイズのWebP・位置情報などのメタデータの削除）",
    run: async () => {
      // Unsplash の写真に撮影情報（EXIF）を付けて、投稿と同じ処理にかける
      const photo = demoPhotoById("gJILnne_HFg") ?? DEMO_PHOTOS[0];
      const source = await requireDemoPhoto(photo);
      const size = await sharp(source).metadata();
      const jpeg = await sharp(source)
        .withExif({ IFD0: { Make: "SelfTest", Model: "Cam", Software: "secret" } })
        .jpeg()
        .toBuffer();
      const p = await processPostImage(jpeg, { tileWidth: 120 });
      const meta = await sharp(p.lg).metadata();
      assert(meta.format === "webp", "WebP に変換されていません");
      assert(p.width === size.width && p.height === size.height, `大きさが違います（${p.width}×${p.height}）`);
      assert(!meta.exif, "撮影情報（EXIF）が残っています");
      assert(p.tile?.startsWith("data:image/webp"), "モザイクアートのマス用の小さな画像が作られていません");
      return `「${photo.title}」: lg ${p.lg.length}B / md ${p.md.length}B / sm ${p.sm.length}B、EXIFなし、代表色 ${p.colors.dominant.join(" ")}`;
    },
  },
  {
    id: "rollover",
    name: "お題は日本時間の朝5時に切り替わる（日付の計算）",
    run: async () => {
      const before = new Date("2026-11-18T04:59:59+09:00");
      const after = new Date("2026-11-18T05:00:00+09:00");
      assert(themeDayKey(before) === "2026-11-17", `4:59 のお題の日が ${themeDayKey(before)} になっています`);
      assert(themeDayKey(after) === "2026-11-18", `5:00 のお題の日が ${themeDayKey(after)} になっています`);
      assert(nextThemeChange(before).getTime() === after.getTime(), "4:59 の次の切り替えが 5:00 になっていません");
      return "4:59:59 → 前日のお題、5:00:00 → 当日のお題";
    },
  },
  {
    id: "theme",
    name: "今のお題が決まっている",
    run: async () => {
      const at = await now();
      const t = await getCurrentTheme(at);
      assert(t.startsAt <= at && t.endsAt > at, "今の時刻を含むお題がありません");
      assert(t.title.trim().length > 0, "お題が空になっています");
      return `「${t.title}」（${t.source}）`;
    },
  },
  {
    id: "gate",
    name: "今日のお題への他の人の投稿は、自分が投稿するまで見えない",
    run: async () => {
      const row = { kind: "theme" as const, themeId: "today", userId: "other" };
      const notYet: GateInfo = { currentThemeId: "today", viewerPostedCurrent: false };
      const posted: GateInfo = { currentThemeId: "today", viewerPostedCurrent: true };
      assert(isLocked(row, { id: "me", role: "user" }, notYet), "投稿前なのに見えてしまいます");
      assert(!isLocked(row, { id: "me", role: "user" }, posted), "投稿したのに見えません");
      assert(!isLocked({ ...row, themeId: "yesterday" }, { id: "me", role: "user" }, notYet), "過去のお題の投稿が見えません");
      assert(!isLocked({ ...row, userId: "me" }, { id: "me", role: "user" }, notYet), "自分の投稿が見えません");
      assert(!isLocked(row, { id: "admin", role: "admin" }, notYet), "管理者が確認できません");
      return "投稿前: 見えない / 投稿後: 見える / 過去のお題・自分の投稿・管理者: 見える";
    },
  },
  {
    id: "color",
    name: "モザイクアートの色の判定（指定の色が画面に多く写っているか）",
    run: async () => {
      // 赤い花の写真と星空の写真（Unsplash）で、指定の色の割合を測る
      const analysis = async (id: string) => (await processPostImage(await requireDemoPhoto(demoPhotoById(id) ?? DEMO_PHOTOS[0]))).analysis.data;
      const [red, night] = await Promise.all([analysis("TapDWPQUsQY"), analysis("Cq5NaI0yKBE")]);
      const hit = colorCoverage(red, 3, "#d64545", 22);
      const miss = colorCoverage(night, 3, "#d64545", 22);
      const dark = colorCoverage(night, 3, "#12131c", 22);
      assert(hit > 0.8, `赤い花の写真なのに赤の割合が ${hit.toFixed(2)} です`);
      assert(miss < 0.05, `星空の写真なのに赤の割合が ${miss.toFixed(2)} です`);
      assert(dark > 0.8, `星空の写真なのに黒の割合が ${dark.toFixed(2)} です`);
      for (const k of PRESET_KEYS) {
        const art = PRESETS[k].build();
        assert(art.cells.length === PRESET_SIZE * PRESET_SIZE && art.cells.every((c) => c >= 0 && c < art.palette.length), `絵「${k}」のデータが正しくありません`);
      }
      return `赤い花の写真 × 赤: ${(hit * 100).toFixed(0)}% / 星空の写真 × 赤: ${(miss * 100).toFixed(0)}%・× 黒: ${(dark * 100).toFixed(0)}%、絵 ${PRESET_KEYS.length}種類`;
    },
  },
  {
    id: "search",
    name: "検索語・ハッシュタグの正規化（全角・大文字・空白のゆれ）",
    run: async () => {
      assert(normalizeForSearch("  ＳＫＹ　Blue ") === "sky blue", "全角・大文字・空白が正規化されていません");
      assert(splitQuery("空　 夕焼け ＃海").join("|") === "空|夕焼け|#海", "検索語の分割が正しくありません");
      assert(extractTags("きれい #夕焼け と ＃ＳＵＮ").join("|") === "夕焼け|sun", "キャプション中のハッシュタグを取り出せません");
      assert(collectTags("#空 空, 海", "#海").join("|") === "空|海", "ハッシュタグの重複がまとめられていません");
      return "「ＳＫＹ　Blue」→「sky blue」、#夕焼け ＃ＳＵＮ → 夕焼け, sun";
    },
  },
  {
    id: "feed",
    name: "フィードの人気度（いいね・閲覧が多い新しい投稿ほど高い）",
    run: async () => {
      const at = new Date();
      const base = { likeCount: 0, commentCount: 0, bookmarkCount: 0, viewCount: 0, createdAt: at };
      const liked = popularity({ ...base, likeCount: 20, viewCount: 100 }, at);
      const plain = popularity(base, at);
      const old = popularity({ ...base, likeCount: 20, viewCount: 100, createdAt: new Date(at.getTime() - 7 * 86400_000) }, at);
      assert(liked > plain, "いいね・閲覧が多い投稿の人気度が高くなっていません");
      assert(liked > old, "新しい投稿のほうが高くなっていません");
      return `人気 ${liked.toFixed(2)} > 新着 ${plain.toFixed(2)}、1週間前 ${old.toFixed(2)}`;
    },
  },
  {
    id: "names",
    name: "ユーザー名の重なりの判定（全角・大文字・空白のゆれを同じ名前とみなす）",
    run: async () => {
      const key = (s: string) => nameKeySql(sql`${s}::text`);
      const [row] = await db.execute<{ a: string; b: string; c: string; has_index: boolean }>(
        sql`SELECT ${key("ＨＡＲＵ　テスト")} AS a, ${key(" haru  テスト")} AS b, ${key("ハル")} AS c,
          to_regclass('users_name_key_idx') IS NOT NULL AS has_index`,
      );
      assert(row.has_index, "同じユーザー名を防ぐ仕組み（索引）がありません（npm run db:migrate を実行してください）");
      assert(row.a === row.b, "全角・大文字・空白のゆれがそろえられていません");
      assert(row.a !== row.c, "ちがう名前が同じ名前とみなされています");
      const [dup] = await db.execute<{ n: number }>(
        sql`SELECT count(*)::int AS n FROM (SELECT 1 FROM users WHERE status = 'active' GROUP BY name_key HAVING count(*) > 1) d`,
      );
      assert(dup.n === 0, `同じユーザー名のアカウントが ${dup.n} 組あります`);
      return `「ＨＡＲＵ　テスト」と「 haru  テスト」を、同じ名前「${row.a}」と判定`;
    },
  },
  {
    id: "clock",
    name: "仮想時計（デバッグ用に時刻を進められる）",
    run: async () => {
      const offset = await getClockOffsetMs();
      const t = await now();
      assert(Math.abs(t.getTime() - (Date.now() + offset)) < 5000, "アプリの時刻が仮想時計とずれています");
      const h = Math.round(offset / 3600_000);
      return offset === 0 ? "実際の時刻で動作中" : `実際の時刻から ${h >= 0 ? "+" : ""}${h}時間ずらして動作中`;
    },
  },
  {
    id: "settings",
    name: "アプリの設定（投稿数の上限・通報による自動非表示）を読める",
    run: async () => {
      const limit = await getSetting<number | null>(SETTING_KEYS.dailyPostLimit, null);
      const hide = await getSetting<number>(SETTING_KEYS.autoHideReports, DEFAULT_AUTO_HIDE);
      return `1日の投稿上限: ${limit ?? "なし"}、自動非表示: ${hide > 0 ? `${hide}件` : "しない"}`;
    },
  },
];

export async function runSelfTests(): Promise<SelfTestResult[]> {
  const out: SelfTestResult[] = [];
  for (const c of CHECKS) {
    const t0 = performance.now();
    try {
      const detail = await c.run();
      out.push({ id: c.id, name: c.name, ok: true, detail, ms: Math.round(performance.now() - t0) });
    } catch (e) {
      out.push({ id: c.id, name: c.name, ok: false, detail: e instanceof Error ? e.message : String(e), ms: Math.round(performance.now() - t0) });
    }
  }
  return out;
}

import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import sharp from "sharp";
import { BlobError, BlobStoreSuspendedError } from "@vercel/blob";
import { closeDb, db } from "@/server/db/client";
import { posts } from "@/server/db/schema";
import { getObject, putObject } from "@/server/storage";
import { createThemePost } from "@/server/services/posts";
import { seedThemePool } from "@/server/services/themes";
import { runSelfTests } from "@/server/services/selftest";
import { GET } from "@/app/media/[...key]/route";
import { resetDb } from "./support/db";
import { makeImage, makeUser } from "./support/factories";

// Vercel Blob の呼び出しだけを差し替える（エラーの種類は本物を使う）
const blob = vi.hoisted(() => ({ put: vi.fn(), get: vi.fn(), del: vi.fn() }));
vi.mock("@vercel/blob", async (importOriginal) => ({ ...(await importOriginal<typeof import("@vercel/blob")>()), ...blob }));

/** /media/<path> を開く */
const media = (path: string) =>
  GET(new NextRequest(`http://localhost/media/${path}`), { params: Promise.resolve({ key: path.split("?")[0].split("/") }) });

const PHOTO = "gJILnne_HFg"; // 同梱の写真（夏の入道雲）

describe("画像の保存先（Vercel Blob のストアが停止したとき）", () => {
  beforeEach(async () => {
    await resetDb();
    await seedThemePool();
    vi.clearAllMocks();
    blob.del.mockResolvedValue(undefined);
    process.env.STORAGE_DRIVER = "blob";
  });
  afterEach(() => {
    process.env.STORAGE_DRIVER = "local";
  });
  afterAll(closeDb);

  it("ストアが停止していると、保存は原因の分かるエラー（503）になる", async () => {
    blob.put.mockRejectedValue(new BlobStoreSuspendedError());
    await expect(putObject("posts/a/lg.webp", Buffer.from("x"))).rejects.toMatchObject({
      status: 503,
      code: "storage_suspended",
      reason: "suspended",
      message: expect.stringContaining("停止"),
    });
  });

  it("ストアが停止していると、写真の投稿は 503 になり、投稿は作られない", async () => {
    blob.put.mockRejectedValue(new BlobStoreSuspendedError());
    const a = await makeUser();
    await expect(
      createThemePost(a.viewer, { title: "空", caption: "", tags: "", meta: { mode: "auto" } }, await makeImage(), new Date()),
    ).rejects.toMatchObject({ status: 503, code: "storage_suspended" });
    expect(await db.select().from(posts)).toHaveLength(0);
  });

  it("読み出しは、画像が無ければ null、保存先の失敗なら例外になる（画像が無いことにしない）", async () => {
    blob.get.mockResolvedValueOnce(null);
    expect(await getObject("posts/a/lg.webp")).toBeNull();
    blob.get.mockRejectedValueOnce(new BlobError("Failed to fetch blob: 403 Forbidden"));
    await expect(getObject("posts/a/lg.webp")).rejects.toMatchObject({ status: 503, code: "storage_unavailable" });
  });

  it("/media は、保存先の失敗なら 503、画像が無ければ 404、あれば CDN にも1日置ける形で返す", async () => {
    blob.get.mockRejectedValueOnce(new BlobError("Failed to fetch blob: 403 Forbidden"));
    const down = await media("posts/a/lg.webp");
    expect(down.status).toBe(503);
    expect(down.headers.get("cache-control")).toBe("no-store");

    blob.get.mockResolvedValueOnce(null);
    expect((await media("posts/a/lg.webp")).status).toBe(404);

    blob.get.mockResolvedValueOnce({ statusCode: 200, stream: new Response("webp").body, blob: { contentType: "image/webp", size: 4 } });
    const ok = await media("posts/a/lg.webp");
    expect(ok.status).toBe(200);
    expect(await ok.text()).toBe("webp");
    expect(ok.headers.get("cache-control")).toBe("public, max-age=31536000, immutable");
    expect(ok.headers.get("vercel-cdn-cache-control")).toBe("max-age=86400");

    // 「?」以降を付けて CDN のキャッシュを避けた読み出しは受け付けない（保存先を読みに行かない）
    blob.get.mockClear();
    expect((await media("posts/a/lg.webp?x=1")).status).toBe(404);
    expect(blob.get).not.toHaveBeenCalled();
  });

  it("自己診断は、ストアの停止の原因と確認する場所を表示する", async () => {
    blob.put.mockRejectedValue(new BlobStoreSuspendedError());
    const storage = (await runSelfTests()).find((r) => r.id === "storage");
    expect(storage?.ok).toBe(false);
    expect(storage?.detail).toContain("This store has been suspended");
    expect(storage?.detail).toContain("Usage");
  });
});

describe("デバッグ用の写真（保存先を使わずに配信する）", () => {
  beforeEach(() => vi.clearAllMocks());

  it("/media/demo/... は同梱の写真を各サイズで返し、CDN に長く置ける", async () => {
    const sizes: Record<string, { width?: number; height?: number }> = {};
    for (const v of ["lg", "md", "sm", "avatar"]) {
      const res = await media(`demo/${PHOTO}/${v}.webp`);
      expect(res.status).toBe(200);
      expect(res.headers.get("content-type")).toBe("image/webp");
      expect(res.headers.get("vercel-cdn-cache-control")).toBe("max-age=31536000");
      const m = await sharp(Buffer.from(await res.arrayBuffer())).metadata();
      expect(m.format).toBe("webp");
      sizes[v] = { width: m.width, height: m.height };
    }
    expect(Math.max(sizes.lg.width!, sizes.lg.height!)).toBe(1280);
    expect(Math.max(sizes.md.width!, sizes.md.height!)).toBe(1080);
    expect(Math.max(sizes.sm.width!, sizes.sm.height!)).toBe(480);
    expect(sizes.avatar).toEqual({ width: 320, height: 320 });
    // 無い写真・無いサイズは 404
    expect((await media("demo/nothing-here/sm.webp")).status).toBe(404);
    expect((await media(`demo/${PHOTO}/xl.webp`)).status).toBe(404);
    expect(blob.get).not.toHaveBeenCalled();
  });
});

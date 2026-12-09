import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { closeDb, db } from "@/server/db/client";
import { posts } from "@/server/db/schema";
import { deleteObject, getObject, mediaUrl, putObject } from "@/server/storage";
import { createThemePost } from "@/server/services/posts";
import { seedThemePool } from "@/server/services/themes";
import { runSelfTests } from "@/server/services/selftest";
import { GET } from "@/app/media/[...key]/route";
import { resetDb } from "./support/db";
import { makeImage, makeUser } from "./support/factories";
import { startFakeS3 } from "./support/fake-s3";

const BUCKET = "frame-test";
const SECRET = "test-secret-key-0123456789";
const S3_VARS = ["STORAGE_DRIVER", "S3_ENDPOINT", "S3_REGION", "S3_BUCKET", "S3_ACCESS_KEY_ID", "S3_SECRET_ACCESS_KEY", "S3_PUBLIC_URL"];

/** /media/<path> を開く */
const media = (path: string) => GET(new NextRequest(`http://localhost/media/${path}`), { params: Promise.resolve({ key: path.split("/") }) });
const readAll = async (body: ReadableStream<Uint8Array> | Uint8Array) =>
  body instanceof Uint8Array ? Buffer.from(body) : Buffer.from(await new Response(body).arrayBuffer());

describe("画像の保存先（Cloudflare R2 などの S3 互換ストレージ）", () => {
  let s3: Awaited<ReturnType<typeof startFakeS3>>;
  const saved: Record<string, string | undefined> = {};

  beforeAll(async () => {
    s3 = await startFakeS3(BUCKET, { accessKeyId: "AKTEST", secretAccessKey: SECRET });
    for (const k of S3_VARS) saved[k] = process.env[k];
  });
  beforeEach(async () => {
    await resetDb();
    await seedThemePool();
    s3.objects.clear();
    s3.requests.length = 0;
    Object.assign(process.env, {
      STORAGE_DRIVER: "s3",
      S3_ENDPOINT: s3.endpoint,
      S3_REGION: "auto",
      S3_BUCKET: BUCKET,
      S3_ACCESS_KEY_ID: "AKTEST",
      S3_SECRET_ACCESS_KEY: SECRET,
    });
    delete process.env.S3_PUBLIC_URL;
  });
  afterEach(() => {
    for (const k of S3_VARS) {
      if (saved[k] === undefined) delete process.env[k];
      else process.env[k] = saved[k];
    }
  });
  afterAll(async () => {
    await s3.close();
    await closeDb();
  });

  it("保存・読み出し・削除が、正しく署名されたリクエストでバケットに届く", async () => {
    const body = Buffer.from("webp-bytes");
    await putObject("posts/abc/lg.webp", body);
    const stored = s3.objects.get("posts/abc/lg.webp");
    expect(stored?.body.equals(body)).toBe(true);
    expect(stored?.contentType).toBe("image/webp");
    // 直接配信したときにブラウザに長く置いてもらう（内容は変わらない）
    expect(stored?.cacheControl).toBe("public, max-age=31536000, immutable");
    const put = s3.requests[0];
    expect(put.method).toBe("PUT");
    expect(put.path).toBe(`/${BUCKET}/posts/abc/lg.webp`);
    expect(put.authorization).toMatch(/^AWS4-HMAC-SHA256 Credential=AKTEST\/\d{8}\/auto\/s3\/aws4_request, SignedHeaders=.+, Signature=[0-9a-f]{64}$/);
    expect(put.contentSha256).toBe("UNSIGNED-PAYLOAD");

    const got = await getObject("posts/abc/lg.webp");
    expect(got?.contentType).toBe("image/webp");
    expect(got?.size).toBe(body.length);
    expect((await readAll(got!.body)).equals(body)).toBe(true);

    await deleteObject("posts/abc/lg.webp");
    expect(s3.objects.has("posts/abc/lg.webp")).toBe(false);
    expect(await getObject("posts/abc/lg.webp")).toBeNull();
  });

  it("保存先のエラー・接続の失敗・設定の不足は、原因の分かる 503 になる（画像が無いことにしない）", async () => {
    // 5xx は1回だけやり直してから諦める
    s3.failNext(500, "InternalError", "We encountered an internal error.", 2);
    await expect(putObject("posts/a/lg.webp", Buffer.from("x"))).rejects.toMatchObject({
      status: 503,
      code: "storage_unavailable",
      original: "保存: HTTP 500 InternalError - We encountered an internal error.",
    });
    expect(s3.requests.filter((r) => r.method === "PUT")).toHaveLength(2);

    // 鍵が違うと、保存先が署名を受け付けない
    process.env.S3_SECRET_ACCESS_KEY = "wrong-secret";
    await expect(getObject("posts/a/lg.webp")).rejects.toMatchObject({ status: 503, original: expect.stringContaining("HTTP 403 SignatureDoesNotMatch") });
    process.env.S3_ACCESS_KEY_ID = "AKOTHER";
    await expect(getObject("posts/a/lg.webp")).rejects.toMatchObject({ original: expect.stringContaining("InvalidAccessKeyId") });
    process.env.S3_ACCESS_KEY_ID = "AKTEST";
    process.env.S3_SECRET_ACCESS_KEY = SECRET;

    process.env.S3_ENDPOINT = "http://127.0.0.1:1"; // だれも待ち受けていない
    await expect(getObject("posts/a/lg.webp")).rejects.toMatchObject({ status: 503, code: "storage_unavailable" });

    delete process.env.S3_BUCKET;
    delete process.env.S3_SECRET_ACCESS_KEY;
    await expect(putObject("posts/a/lg.webp", Buffer.from("x"))).rejects.toMatchObject({
      status: 503,
      original: "S3_BUCKET・S3_SECRET_ACCESS_KEY が設定されていません",
    });
    // 削除の失敗は投稿の削除などを止めない
    await expect(deleteObject("posts/a/lg.webp")).resolves.toBeUndefined();
  });

  it("公開URLがあれば画像の URL はそこを指し、無ければ /media を指す（同梱の写真はいつも /media）", async () => {
    expect(mediaUrl("posts/a/lg.webp")).toBe("/media/posts/a/lg.webp");
    process.env.S3_PUBLIC_URL = "https://pub-0123.r2.dev/";
    expect(mediaUrl("posts/a/lg.webp")).toBe("https://pub-0123.r2.dev/posts/a/lg.webp");
    expect(mediaUrl("demo/gJILnne_HFg/sm.webp")).toBe("/media/demo/gJILnne_HFg/sm.webp");
    expect(mediaUrl(null)).toBeNull();
    // https:// で始まらない値は使わない
    process.env.S3_PUBLIC_URL = "pub-0123.r2.dev";
    expect(mediaUrl("posts/a/lg.webp")).toBe("/media/posts/a/lg.webp");
    // ほかの保存先のときは使わない
    process.env.S3_PUBLIC_URL = "https://pub-0123.r2.dev";
    process.env.STORAGE_DRIVER = "local";
    expect(mediaUrl("posts/a/lg.webp")).toBe("/media/posts/a/lg.webp");
  });

  it("公開URLが無いときは、/media がバケットから読み出して返す", async () => {
    await putObject("posts/abc/sm.webp", Buffer.from("small"));
    const ok = await media("posts/abc/sm.webp");
    expect(ok.status).toBe(200);
    expect(ok.headers.get("content-type")).toBe("image/webp");
    expect(await ok.text()).toBe("small");
    expect((await media("posts/nothing/sm.webp")).status).toBe(404);
    s3.failNext(500, "InternalError", "boom", 2);
    expect((await media("posts/abc/sm.webp")).status).toBe(503);
  });

  it("写真の投稿は3つのサイズをバケットに保存し、投稿の画像は公開URLから読む", async () => {
    process.env.S3_PUBLIC_URL = s3.publicUrl;
    const a = await makeUser();
    const { post, row } = await createThemePost(a.viewer, { title: "空", caption: "", tags: "", meta: { mode: "auto" } }, await makeImage(), new Date());
    const keys = [...s3.objects.keys()].sort();
    expect(keys).toEqual(["lg", "md", "sm"].map((v) => `${row.imageKey}/${v}.webp`));
    expect(post.image?.lg).toBe(`${s3.publicUrl}/${row.imageKey}/lg.webp`);
    // 公開URLから、保存した画像がそのまま読める
    const res = await fetch(post.image!.sm);
    expect(res.status).toBe(200);
    expect(Buffer.from(await res.arrayBuffer()).equals(s3.objects.get(`${row.imageKey}/sm.webp`)!.body)).toBe(true);
    expect(await db.select().from(posts)).toHaveLength(1);
  });

  it("Next.js のサーバーの fetch でも、PUT に Content-Length が付く（R2 は無いと 411 で断る）", async () => {
    // Next.js の fetch は、Request オブジェクトを渡されると本文をストリームにして作り直す（長さが分からなくなる）。
    // 同じことをする fetch に差し替えて、写真を投稿する
    const original = globalThis.fetch;
    globalThis.fetch = ((input: RequestInfo | URL, init?: RequestInit) => {
      if (input instanceof Request) {
        const { method, headers, body, signal } = input;
        return original(new Request(input.url, { method, headers, body, signal, duplex: "half" } as RequestInit));
      }
      return original(input, init);
    }) as typeof fetch;
    try {
      const a = await makeUser();
      const { row } = await createThemePost(a.viewer, { title: "空", caption: "", tags: "", meta: { mode: "auto" } }, await makeImage(), new Date());
      const puts = s3.requests.filter((r) => r.method === "PUT");
      expect(puts).toHaveLength(3);
      for (const v of ["lg", "md", "sm"]) {
        const stored = s3.objects.get(`${row.imageKey}/${v}.webp`)!;
        const put = puts.find((r) => r.path === `/${BUCKET}/${row.imageKey}/${v}.webp`)!;
        expect(put.contentLength).toBe(String(stored.body.length));
      }
    } finally {
      globalThis.fetch = original;
    }
  });

  it("保存先が使えないと、写真の投稿は 503 になり、投稿は作られない", async () => {
    s3.failNext(503, "ServiceUnavailable", "Please reduce your request rate.", 10);
    const a = await makeUser();
    await expect(
      createThemePost(a.viewer, { title: "空", caption: "", tags: "", meta: { mode: "auto" } }, await makeImage(), new Date()),
    ).rejects.toMatchObject({ status: 503, code: "storage_unavailable" });
    expect(await db.select().from(posts)).toHaveLength(0);
  });

  it("自己診断: 保存・読み出し・削除と、公開URLからの読み出しを確かめ、接続先や鍵は表示しない", async () => {
    process.env.S3_PUBLIC_URL = s3.publicUrl;
    const ok = (await runSelfTests()).find((r) => r.id === "storage");
    expect(ok?.ok).toBe(true);
    expect(ok?.detail).toContain("S3 互換ストレージ");
    expect(ok?.detail).toContain("公開URLからの読み出しも確認");
    expect(s3.objects.size).toBe(0); // 確認に使ったファイルは消す

    // 公開URLが別の場所を指している
    process.env.S3_PUBLIC_URL = `${s3.endpoint}/wrong`;
    const wrongUrl = (await runSelfTests()).find((r) => r.id === "storage");
    expect(wrongUrl?.ok).toBe(false);
    expect(wrongUrl?.detail).toContain("S3_PUBLIC_URL");
    expect(s3.objects.size).toBe(0);

    // 鍵が違う
    process.env.S3_SECRET_ACCESS_KEY = "wrong-secret";
    const denied = (await runSelfTests()).find((r) => r.id === "storage");
    expect(denied?.ok).toBe(false);
    expect(denied?.detail).toContain("SignatureDoesNotMatch");
    expect(denied?.detail).toContain("S3_ACCESS_KEY_ID");
    for (const r of [ok, wrongUrl, denied]) {
      expect(r?.detail).not.toContain(SECRET);
      expect(r?.detail).not.toContain("wrong-secret");
      expect(r?.detail).not.toContain(s3.endpoint.replace("http://", ""));
    }
  });
});

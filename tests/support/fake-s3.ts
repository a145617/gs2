import { createHash, createHmac } from "node:crypto";
import { createServer, type IncomingMessage } from "node:http";
import type { AddressInfo } from "node:net";

/**
 * テスト用の小さな S3 互換サーバー（Cloudflare R2 などの代わり）。
 * - /<バケット>/<キー> への PUT・GET・DELETE。AWS 署名バージョン4 の署名を、AWS の公開している手順どおりに
 *   秘密鍵から計算し直して確かめる（一致しなければ本物と同じく 403 SignatureDoesNotMatch）
 * - Cloudflare R2 と同じく、PUT に Content-Length が無ければ（chunked で送られたら）411 MissingContentLength
 * - /public/<キー> への GET は、バケットの公開URLの代わり（署名なしで読める）
 */
export type FakeS3Object = { body: Buffer; contentType: string; cacheControl: string };
export type FakeS3Request = {
  method: string;
  path: string;
  authorization: string;
  contentSha256: string;
  /** Content-Length ヘッダー（無ければ null） */
  contentLength: string | null;
};

const hmac = (key: Buffer | string, data: string) => createHmac("sha256", key).update(data, "utf8").digest();
const sha256hex = (data: Buffer | string) => createHash("sha256").update(data).digest("hex");
const rfc3986 = (s: string) => encodeURIComponent(s).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);

/** 署名を確かめる。問題なければ null、だめならその理由（S3 のエラーコード） */
function verifySigV4(req: IncomingMessage, body: Buffer, secrets: Map<string, string>): string | null {
  const auth = String(req.headers.authorization ?? "");
  const m = /^AWS4-HMAC-SHA256 Credential=([^/]+)\/(\d{8})\/([^/]+)\/s3\/aws4_request, SignedHeaders=([a-z0-9;-]+), Signature=([0-9a-f]{64})$/.exec(auth);
  if (!m) return "AuthorizationHeaderMalformed";
  const [, accessKeyId, date, region, signedHeaders, signature] = m;
  const secret = secrets.get(accessKeyId);
  if (!secret) return "InvalidAccessKeyId";
  const names = signedHeaders.split(";");
  const amzDate = String(req.headers["x-amz-date"] ?? "");
  if (!names.includes("host") || !names.includes("x-amz-date") || !amzDate.startsWith(date)) return "AuthorizationHeaderMalformed";
  const payloadHash = String(req.headers["x-amz-content-sha256"] ?? "");
  if (payloadHash !== "UNSIGNED-PAYLOAD" && payloadHash !== sha256hex(body)) return "XAmzContentSHA256Mismatch";

  const url = new URL(req.url ?? "/", "http://localhost");
  const canonicalUri = decodeURIComponent(url.pathname).split("/").map(rfc3986).join("/");
  const canonicalQuery = [...url.searchParams].map(([k, v]) => `${rfc3986(k)}=${rfc3986(v)}`).sort().join("&");
  const canonicalHeaders = names.map((h) => `${h}:${String(req.headers[h] ?? "").trim().replace(/\s+/g, " ")}\n`).join("");
  const canonicalRequest = [req.method, canonicalUri, canonicalQuery, canonicalHeaders, signedHeaders, payloadHash].join("\n");
  const scope = `${date}/${region}/s3/aws4_request`;
  const stringToSign = ["AWS4-HMAC-SHA256", amzDate, scope, sha256hex(canonicalRequest)].join("\n");
  const signingKey = hmac(hmac(hmac(hmac(`AWS4${secret}`, date), region), "s3"), "aws4_request");
  return createHmac("sha256", signingKey).update(stringToSign, "utf8").digest("hex") === signature ? null : "SignatureDoesNotMatch";
}

export async function startFakeS3(bucket: string, credentials: { accessKeyId: string; secretAccessKey: string }) {
  const objects = new Map<string, FakeS3Object>();
  const requests: FakeS3Request[] = [];
  const secrets = new Map([[credentials.accessKeyId, credentials.secretAccessKey]]);
  /** 次の n 回の呼び出しを、このステータスのエラーにする */
  const failures = { status: 0, code: "", message: "", times: 0 };

  const xmlError = (code: string, message: string) =>
    `<?xml version="1.0" encoding="UTF-8"?><Error><Code>${code}</Code><Message>${message}</Message></Error>`;

  const server = createServer(async (req, res) => {
    const chunks: Buffer[] = [];
    for await (const chunk of req) chunks.push(chunk as Buffer);
    const body = Buffer.concat(chunks);
    const path = decodeURIComponent(new URL(req.url ?? "/", "http://localhost").pathname);
    const method = req.method ?? "GET";
    requests.push({
      method,
      path,
      authorization: String(req.headers.authorization ?? ""),
      contentSha256: String(req.headers["x-amz-content-sha256"] ?? ""),
      contentLength: req.headers["content-length"] ?? null,
    });
    const send = (status: number, data: string | Buffer = "", headers: Record<string, string> = {}) => {
      res.writeHead(status, headers);
      res.end(data);
    };
    const sendError = (status: number, code: string, message: string) =>
      send(status, xmlError(code, message), { "Content-Type": "application/xml" });

    if (failures.times > 0) {
      failures.times--;
      return sendError(failures.status, failures.code, failures.message);
    }

    // 公開URL（署名なしで読める）
    if (path.startsWith("/public/")) {
      const obj = method === "GET" ? objects.get(path.slice("/public/".length)) : undefined;
      if (!obj) return send(404, "Not Found");
      return send(200, obj.body, { "Content-Type": obj.contentType, "Cache-Control": obj.cacheControl });
    }

    const denied = verifySigV4(req, body, secrets);
    if (denied) return sendError(403, denied, "The request signature we calculated does not match the signature you provided.");
    const prefix = `/${bucket}/`;
    if (!path.startsWith(prefix)) return sendError(404, "NoSuchBucket", "The specified bucket does not exist");
    const key = path.slice(prefix.length);
    if (method === "PUT") {
      if (req.headers["content-length"] === undefined) {
        return sendError(411, "MissingContentLength", "You must provide the Content-Length HTTP header.");
      }
      objects.set(key, {
        body,
        contentType: String(req.headers["content-type"] ?? ""),
        cacheControl: String(req.headers["cache-control"] ?? ""),
      });
      return send(200);
    }
    if (method === "GET") {
      const obj = objects.get(key);
      if (!obj) return sendError(404, "NoSuchKey", "The specified key does not exist.");
      return send(200, obj.body, { "Content-Type": obj.contentType, "Content-Length": String(obj.body.length) });
    }
    if (method === "DELETE") {
      objects.delete(key);
      return send(204);
    }
    return send(405);
  });

  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;
  return {
    endpoint: `http://127.0.0.1:${port}`,
    publicUrl: `http://127.0.0.1:${port}/public`,
    objects,
    requests,
    failNext(status: number, code: string, message: string, times = 1) {
      Object.assign(failures, { status, code, message, times });
    },
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
}

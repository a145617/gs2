import type { NextConfig } from "next";

const isProd = process.env.NODE_ENV === "production";

/**
 * 保存した画像を S3 互換ストレージ（Cloudflare R2 など）の公開URLから直接読むときは、その配信元の画像も許可する。
 * （ビルドのときの値が使われるので、S3_PUBLIC_URL を変えたらビルドし直す）
 */
function mediaOrigin(): string | null {
  if (process.env.STORAGE_DRIVER !== "s3" || !process.env.S3_PUBLIC_URL) return null;
  try {
    const url = new URL(process.env.S3_PUBLIC_URL.trim());
    return url.protocol === "https:" || url.protocol === "http:" ? url.origin : null;
  } catch {
    return null;
  }
}

// 本番のみ Content-Security-Policy を付ける（開発時はHMRがevalを使うため）
const csp = [
  "default-src 'self'",
  ["img-src 'self' data: blob:", mediaOrigin()].filter(Boolean).join(" "),
  "media-src 'self' blob:",
  "connect-src 'self'",
  "font-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'",
  "worker-src 'self' blob:",
  "manifest-src 'self'",
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "object-src 'none'",
].join("; ");

const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "X-Frame-Options", value: "DENY" },
  {
    key: "Permissions-Policy",
    value: "camera=(self), microphone=(), geolocation=(), accelerometer=(self), gyroscope=(self)",
  },
  ...(isProd ? [{ key: "Content-Security-Policy", value: csp }] : []),
];

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  poweredByHeader: false,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
};

export default nextConfig;

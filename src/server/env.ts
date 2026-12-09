// サーバー側の環境変数をまとめて扱う。

/** S3 互換ストレージ（Cloudflare R2・Supabase Storage など）の接続設定。足りない項目は missing に入る */
export type S3Settings = {
  endpoint: string;
  region: string;
  bucket: string;
  accessKeyId: string;
  secretAccessKey: string;
  /** 設定されていない環境変数の名前 */
  missing: string[];
};

const trimSlash = (s: string) => s.trim().replace(/\/+$/, "");

/** DEBUG_PASSWORD の最低の長さ */
export const DEBUG_PASSWORD_MIN_LENGTH = 8;

export const env = {
  get databaseUrl(): string {
    const url = process.env.DATABASE_URL;
    if (!url) throw new Error("DATABASE_URL が設定されていません（.env.local を確認してください）");
    return url;
  },
  get isProduction(): boolean {
    return process.env.NODE_ENV === "production";
  },
  /** デバッグモード。true のとき全ユーザーにデバッグパネルを表示する */
  get debugMode(): boolean {
    return process.env.DEBUG_MODE === "true";
  },
  /**
   * 管理者がデバッグモードを使うためのパスワード（DEBUG_PASSWORD）。DEBUG_MODE=false の公開中の環境でも、
   * これを入力した管理者は、そのログインでだけデバッグモードを使える。
   * 前後の空白は除き、短すぎる（8文字未満）ときは設定されていないものとして扱う。
   */
  get debugPassword(): string | null {
    const value = (process.env.DEBUG_PASSWORD ?? "").trim();
    return value.length >= DEBUG_PASSWORD_MIN_LENGTH ? value : null;
  },
  get storageDriver(): "local" | "blob" | "s3" {
    const driver = process.env.STORAGE_DRIVER;
    return driver === "blob" || driver === "s3" ? driver : "local";
  },
  /** STORAGE_DRIVER=s3 のときの接続先 */
  get s3(): S3Settings {
    const values = {
      S3_ENDPOINT: trimSlash(process.env.S3_ENDPOINT ?? ""),
      S3_BUCKET: (process.env.S3_BUCKET ?? "").trim(),
      S3_ACCESS_KEY_ID: (process.env.S3_ACCESS_KEY_ID ?? "").trim(),
      S3_SECRET_ACCESS_KEY: (process.env.S3_SECRET_ACCESS_KEY ?? "").trim(),
    };
    return {
      endpoint: values.S3_ENDPOINT,
      // Cloudflare R2 は auto。Supabase Storage などはプロジェクトのリージョン（例: ap-southeast-1）
      region: (process.env.S3_REGION ?? "").trim() || "auto",
      bucket: values.S3_BUCKET,
      accessKeyId: values.S3_ACCESS_KEY_ID,
      secretAccessKey: values.S3_SECRET_ACCESS_KEY,
      missing: Object.entries(values)
        .filter(([, v]) => !v)
        .map(([k]) => k),
    };
  },
  /**
   * 保存した画像をブラウザが直接読みに行く URL（STORAGE_DRIVER=s3 で S3_PUBLIC_URL があるとき。末尾の / は付けない）。
   * 無ければ null で、画像はアプリの /media/... から配信する。
   */
  get mediaPublicUrl(): string | null {
    if (this.storageDriver !== "s3") return null;
    const url = trimSlash(process.env.S3_PUBLIC_URL ?? "");
    // https:// などで始まらない値は使わない（自己診断で知らせる）
    return /^https?:\/\/[^/]/.test(url) ? url : null;
  },
};

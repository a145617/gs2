import { z } from "zod";
import { TEMPLATE_KEYS } from "./templates";

// クライアントとサーバーで共有する入力チェック

/** 制御文字を取り除き、前後の空白を詰める */
export const cleanText = (s: string) =>
  s
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "")
    .trim();

export const LIMITS = {
  displayName: 30,
  bio: 160,
} as const;

/** 削除されたアカウントの表示に使う名前（ほかの人はこの名前を使えない） */
export const DELETED_USER_NAME = "削除されたユーザー";

/**
 * ユーザー名を比べるときの形（全角・半角、英字の大文字・小文字、空白の続き方のゆれをそろえる）。
 * DB の users.name_key と同じ考え方で、退会時の名前の確認などに使う。
 */
export const nameKey = (s: string) => s.normalize("NFKC").toLowerCase().replace(/\s+/g, " ").trim();

/** 入力されたユーザー名（前後の空白を詰め、1〜30文字） */
const nameInputSchema = z
  .string("ユーザー名を入力してください")
  .transform(cleanText)
  .pipe(
    z
      .string()
      .min(1, "ユーザー名を入力してください")
      .max(LIMITS.displayName, `ユーザー名は${LIMITS.displayName}文字以内にしてください`),
  );

/** 新しく付けるユーザー名（ほかの人と重ならないかは、サーバーが登録・変更のときに確かめる） */
export const displayNameSchema = nameInputSchema.refine(
  (s) => nameKey(s) !== nameKey(DELETED_USER_NAME),
  "このユーザー名は使えません",
);

export const bioSchema = z
  .string()
  .transform(cleanText)
  .pipe(z.string().max(LIMITS.bio, `自己紹介は${LIMITS.bio}文字以内にしてください`));

/** 新規登録（ユーザー名だけで登録する） */
export const signupSchema = z.object({
  displayName: displayNameSchema,
});

/** ログイン（ユーザー名だけでログインする） */
export const loginSchema = z.object({
  displayName: nameInputSchema,
});

export const profileUpdateSchema = z.object({
  displayName: displayNameSchema.optional(),
  bio: bioSchema.optional(),
});

/** 退会（確認のため、自分のユーザー名を入力してもらう） */
export const accountDeleteSchema = z.object({
  confirmName: z.string("ユーザー名を入力してください").max(200).transform(cleanText),
});

// ------------------------------------------------------------------ 投稿
export const POST_LIMITS = { title: 40, caption: 500, tagsInput: 400 } as const;

export const postTitleSchema = z
  .string("タイトルを入力してください")
  .transform(cleanText)
  .pipe(
    z
      .string()
      .min(1, "タイトルを入力してください")
      .max(POST_LIMITS.title, `タイトルは${POST_LIMITS.title}文字以内にしてください`),
  );

export const postCaptionSchema = z
  .string()
  .transform((s) => s.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "").trim())
  .pipe(z.string().max(POST_LIMITS.caption, `キャプションは${POST_LIMITS.caption}文字以内にしてください`));

export const postTagsSchema = z.union([
  z.string().max(POST_LIMITS.tagsInput, "ハッシュタグが長すぎます"),
  z.array(z.string().max(60)).max(20),
]);

export const postUpdateSchema = z.object({
  title: postTitleSchema.optional(),
  caption: postCaptionSchema.optional(),
  tags: postTagsSchema.optional(),
});

// ------------------------------------------------------------------ お題（管理者）
export const THEME_LIMITS = { title: 20, description: 200 } as const;

export const themeTitleSchema = z
  .string("お題を入力してください")
  .transform(cleanText)
  .pipe(
    z
      .string()
      .min(1, "お題を入力してください")
      .max(THEME_LIMITS.title, `お題は${THEME_LIMITS.title}文字以内にしてください`),
  );

export const themeDescriptionSchema = z
  .string()
  .transform(cleanText)
  .pipe(z.string().max(THEME_LIMITS.description, `説明は${THEME_LIMITS.description}文字以内にしてください`));

export const templateKeySchema = z.enum(TEMPLATE_KEYS, "表示テンプレートを選んでください");

export const hexColorSchema = z.string().regex(/^#[0-9a-fA-F]{6}$/, "色は #RRGGBB の形式で指定してください");

export const themeInputSchema = z.object({
  title: themeTitleSchema,
  description: themeDescriptionSchema.default(""),
  template: templateKeySchema,
  accent: hexColorSchema.optional(),
});

/** 日時（ISO 8601、タイムゾーン付き） */
export const isoDateSchema = z.iso
  .datetime({ offset: true, message: "日時の形式が正しくありません" })
  .transform((s) => new Date(s));

-- アカウントの作成とログインを、メールアドレスとパスワードを使わず「ユーザー名」だけで行うようにする。
-- ユーザー名を比べるときの形（全角・半角、英字の大文字・小文字、空白の続き方のゆれをそろえたもの）を、自動で計算する列を加える。
ALTER TABLE "users" ADD COLUMN "name_key" text GENERATED ALWAYS AS (btrim(regexp_replace(lower(normalize("display_name", NFKC)), '[[:space:]]+', ' ', 'g'))) STORED;--> statement-breakpoint
-- これまでは同じユーザー名を何人でも使えたので、重なっている名前を、ほかと重ならないように変える。
-- 管理者 → テスト用でないアカウント → 登録が早いアカウントの順に1人だけ元の名前のまま残し、ほかのアカウントは
-- 名前の後ろに「@ユーザーID」を付ける（例: テスト太郎@a2b3c4d5。30文字に収まるよう、元の名前を切り詰める）。
UPDATE "users" AS u
SET "display_name" = left(u."display_name", 30 - 1 - length(u."handle")) || '@' || u."handle", "updated_at" = now()
FROM (
  SELECT "id", row_number() OVER (
    PARTITION BY "name_key"
    ORDER BY ("role" = 'admin') DESC, "is_test_user", "created_at", "id"
  ) AS "n"
  FROM "users"
  WHERE "status" = 'active'
) AS d
WHERE u."id" = d."id" AND d."n" > 1;--> statement-breakpoint
-- 削除されたアカウント（名前は「削除されたユーザー」になる）は除いて、同じユーザー名を使えないようにする
CREATE UNIQUE INDEX "users_name_key_idx" ON "users" USING btree ("name_key") WHERE "users"."status" = 'active';

-- お題ごとの表示テンプレート（窓・額縁など）とその色はやめて、投稿の写真をそのまま表示するようにしたので、保存していた列と型を消す。
ALTER TABLE "theme_pool" DROP COLUMN "template";--> statement-breakpoint
ALTER TABLE "theme_pool" DROP COLUMN "accent";--> statement-breakpoint
ALTER TABLE "themes" DROP COLUMN "template";--> statement-breakpoint
ALTER TABLE "themes" DROP COLUMN "accent";--> statement-breakpoint
DROP TYPE "public"."theme_template";
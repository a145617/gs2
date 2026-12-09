-- メールアドレスとパスワードは使わなくなったので、保存していたものを消す（使わない個人情報を持ち続けないため）。
ALTER TABLE "users" DROP CONSTRAINT "users_email_unique";--> statement-breakpoint
ALTER TABLE "users" DROP COLUMN "email";--> statement-breakpoint
ALTER TABLE "users" DROP COLUMN "password_hash";

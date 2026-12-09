-- イベントの自動開催を「1週間に1度ほど、3日間」から「毎日（朝5時〜翌朝5時）」に変える。
-- 以前の方式で始まった長い自動イベントが残っていると、終わるまで毎日の開催が始まらないので、ここで終える。
UPDATE "events" SET "ends_at" = now() WHERE "source" = 'auto' AND "starts_at" < now() AND "ends_at" > now() AND "ends_at" - "starts_at" > interval '1 day';--> statement-breakpoint
-- 次の自動開催の日時（使わなくなった設定）
DELETE FROM "app_settings" WHERE "key" = 'events.nextAutoAt';

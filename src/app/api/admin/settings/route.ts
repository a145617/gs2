import type { NextRequest } from "next/server";
import { z } from "zod";
import { route, json, readJson } from "@/server/http/respond";
import { assertSameOrigin } from "@/server/http/csrf";
import { requireAdmin } from "@/server/http/viewer";
import { getSetting, setSetting, SETTING_KEYS } from "@/server/settings";
import { audit } from "@/server/services/admin";
import { isDailyEnabled, setDailyEnabled } from "@/server/services/events";
import { DEFAULT_AUTO_HIDE } from "@/server/services/moderation";

async function readSettings() {
  const [dailyPostLimit, autoHideReports, dailyMosaic] = await Promise.all([
    getSetting<number | null>(SETTING_KEYS.dailyPostLimit, null),
    getSetting<number>(SETTING_KEYS.autoHideReports, DEFAULT_AUTO_HIDE),
    isDailyEnabled(),
  ]);
  return { dailyPostLimit, autoHideReports, dailyMosaic };
}

/** アプリ全体の設定 */
export const GET = route(async (req: NextRequest) => {
  await requireAdmin(req);
  return json(await readSettings());
});

const schema = z.object({
  /** 1日（お題1つ）あたりの投稿数の上限。null で無制限 */
  dailyPostLimit: z.number().int().min(1, "上限は1〜100にしてください").max(100, "上限は1〜100にしてください").nullable().optional(),
  /** 何件の通報で自動的に非表示にするか（0 で自動非表示しない） */
  autoHideReports: z.number().int().min(0, "0〜100にしてください").max(100, "0〜100にしてください").optional(),
  /** モザイクアートを毎日開催するか */
  dailyMosaic: z.boolean().optional(),
});

export const PATCH = route(async (req: NextRequest) => {
  assertSameOrigin(req);
  const admin = await requireAdmin(req);
  const input = schema.parse(await readJson(req));
  if (input.dailyPostLimit !== undefined) await setSetting(SETTING_KEYS.dailyPostLimit, input.dailyPostLimit);
  if (input.autoHideReports !== undefined) await setSetting(SETTING_KEYS.autoHideReports, input.autoHideReports);
  if (input.dailyMosaic !== undefined) await setDailyEnabled(input.dailyMosaic);
  await audit(admin.id, "settings.update", "settings", null, input);
  return json(await readSettings());
});

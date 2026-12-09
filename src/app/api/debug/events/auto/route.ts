import type { NextRequest } from "next/server";
import { route, json } from "@/server/http/respond";
import { assertSameOrigin } from "@/server/http/csrf";
import { requireDebug } from "@/server/http/debug";
import { now } from "@/server/clock";
import { toEventDTO } from "@/server/services/events";
import { triggerDailyEvent } from "@/server/services/debug";

/** デバッグ: 毎朝5時に始まるモザイクアートを、今すぐ新しい絵で始める */
export const POST = route(async (req: NextRequest) => {
  assertSameOrigin(req);
  await requireDebug(req);
  const at = await now();
  const ev = await triggerDailyEvent(at);
  return json({ event: await toEventDTO(ev, at) }, { status: 201 });
});

import type { NextRequest } from "next/server";
import { route, json } from "@/server/http/respond";
import { requireViewer } from "@/server/http/viewer";
import { now } from "@/server/clock";
import { listFollowingToday } from "@/server/services/feed";

/** ホームの上に並べる、フォロー中の人（今日のお題に投稿した人が先） */
export const GET = route(async (req: NextRequest) => {
  const viewer = await requireViewer(req);
  return json({ items: await listFollowingToday(viewer, await now()) });
});

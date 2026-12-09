import type { NextRequest } from "next/server";
import { route, json } from "@/server/http/respond";
import { requireViewer } from "@/server/http/viewer";
import { now } from "@/server/clock";
import { listThemeArchive, toThemeDTO } from "@/server/services/themes";

/** これまでのお題（開催中のお題が先頭、残りは新しい順） */
export const GET = route(async (req: NextRequest) => {
  await requireViewer(req);
  const at = await now();
  const beforeParam = req.nextUrl.searchParams.get("before");
  const before = beforeParam ? new Date(beforeParam) : undefined;
  const validBefore = before && !Number.isNaN(before.getTime()) ? before : undefined;
  const { rows, nextCursor } = await listThemeArchive(at, { before: validBefore });
  return json({ items: rows.map((t) => toThemeDTO(t, at)), nextCursor: nextCursor?.toISOString() ?? null });
});

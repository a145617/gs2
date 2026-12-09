"use client";

import Link from "next/link";
import useSWR from "swr";
import { Avatar } from "@/components/ui/avatar";
import type { FollowingToday } from "@/lib/types";

/**
 * フォロー中の人のアイコンを横に並べる。
 * 今日のお題に投稿した人は枠がティールになり、押すとその写真を開く（まだの人はプロフィールを開く）。
 */
export function FollowingRow() {
  const { data } = useSWR<{ items: FollowingToday[] }>("/api/feed/following");
  if (!data?.items.length) return null;
  return (
    // 影や枠が切れないように、はみ出す分の余白を付けて打ち消す
    <ul className="no-scrollbar -mx-[21px] flex gap-3.5 overflow-x-auto px-[21px] py-1" aria-label="フォロー中の人" data-testid="following-row">
      {data.items.map((u) => (
        <li key={u.id} className="shrink-0">
          <Link
            href={u.todayPostId ? `/p/${u.todayPostId}` : `/u/${u.handle}`}
            aria-label={u.todayPostId ? `${u.displayName}（今日のお題に投稿しました）` : u.displayName}
            className="block rounded-full active:opacity-60"
            data-posted={!!u.todayPostId}
          >
            <Avatar src={u.avatarUrl} name={u.displayName} size={66} ring={u.todayPostId ? "accent" : "beige"} />
          </Link>
        </li>
      ))}
    </ul>
  );
}

"use client";

import { useServerNow } from "@/lib/client/theme";
import { formatCountdown } from "@/lib/time";

/** 指定時刻までの残り時間（サーバー時刻とのずれ skew を考慮） */
export function Countdown({ target, skew = 0, className }: { target: string; skew?: number; className?: string }) {
  const now = useServerNow(skew);
  return <span className={className}>{now === null ? "--:--:--" : formatCountdown(new Date(target).getTime() - now)}</span>;
}

"use client";

import { Camera } from "lucide-react";
import { LinkButton } from "@/components/ui/button";
import { useServerNow } from "@/lib/client/theme";
import { formatJstSchedule, THEME_CHANGE_HOUR } from "@/lib/time";
import type { EventDTO, MyEventColor } from "@/lib/types";

/** 担当の色の見本（モザイクアートの1マスと同じ、縦長の形） */
export function ColorTile({ hex, width = 42 }: { hex: string; width?: number }) {
  return (
    <span
      aria-hidden="true"
      className="inline-block aspect-[3/4] shrink-0 rounded-[2px] border-mat"
      style={{ width, borderWidth: Math.max(2, Math.round(width * 0.07)), background: hex }}
    />
  );
}

/** 画面での呼び名（毎日のものは「今日のモザイクアート」） */
export function mosaicName(event: Pick<EventDTO, "source">) {
  return event.source === "auto" ? "今日のモザイクアート" : "モザイクアートのイベント";
}

/** 絵の下に出す、完成までの見通し */
export function MosaicStatus({ event, skew }: { event: EventDTO; skew: number }) {
  const now = useServerNow(skew, 10_000);
  if (now === null) return <div className="h-[76px]" />;
  const left = event.totalCells - event.filledCells;

  const lines = (): { main: string; time?: string; sub: string } => {
    switch (event.status) {
      case "completed":
        return { main: "完成！", sub: "みんなの写真が、一枚の絵になりました" };
      case "ended":
        return { main: "終了", sub: `${event.totalCells}マスのうち${event.filledCells}マスが埋まりました` };
      case "upcoming":
        return { main: "開始予定時刻", time: formatJstSchedule(event.startsAt, new Date(now)), sub: "もうすこしお待ちください" };
      case "active":
        // 完成予定時刻を過ぎても、終わりの時刻までは受け付ける
        return new Date(event.dueAt).getTime() > now
          ? { main: "完成予定時刻", time: formatJstSchedule(event.dueAt, new Date(now)), sub: "またあとで見にこよう" }
          : { main: `あと${left}マス`, sub: `朝${THEME_CHANGE_HOUR}時まで受け付けています` };
    }
  };
  const { main, time, sub } = lines();
  return (
    <div className="flex flex-col items-center gap-1 pt-5 text-center" data-testid={event.status === "completed" ? "event-completed" : undefined}>
      <p className="font-display flex flex-wrap items-baseline justify-center gap-x-6 text-[26px] leading-snug font-bold tracking-normal text-ink" data-testid="event-status">
        {main}
        {time && <span className="text-accent tabular-nums">{time}</span>}
      </p>
      <p className="title text-[15px]">{sub}</p>
    </div>
  );
}

/** 自分の担当の色と、その色での撮影への入り口 */
export function MyColorCard({ event, myColor, showCamera = true }: { event: EventDTO; myColor: NonNullable<MyEventColor>; showCamera?: boolean }) {
  const open = event.status === "active";
  return (
    <section className="neu flex flex-col gap-2.5 p-3.5" aria-label="あなたの色" data-testid="my-color">
      <div className="flex items-center gap-3.5">
        <ColorTile hex={myColor.hex} width={40} />
        <div className="min-w-0 flex-1">
          <p className="text-xs text-ink-3">あなたの色{myColor.myPosts > 0 && ` ・ 写真 ${myColor.myPosts}枚`}</p>
          <p className="font-display truncate text-xl leading-snug font-bold text-ink">{myColor.name}</p>
        </div>
        {showCamera && open && (
          <LinkButton href="/event/camera" variant="accent" size="sm" icon={<Camera size={16} />} className="shrink-0">
            この色で撮る
          </LinkButton>
        )}
      </div>
      {open && <p className="text-xs leading-snug text-ink-2">写真の{Math.round(event.threshold * 100)}%以上がこの色なら、1マス埋まります</p>}
    </section>
  );
}

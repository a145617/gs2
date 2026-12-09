"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChevronRight } from "lucide-react";
import { useCurrentEvent, useEventDetail } from "@/lib/client/event";
import { formatJstDateTime } from "@/lib/time";
import { MosaicStatus, MyColorCard, mosaicName } from "./event-parts";
import { Mosaic, MosaicSkeleton } from "./mosaic";

/** ホームに出す、開催中のモザイクアート。マスを押すとその写真を開く */
export function TodayMosaic() {
  const router = useRouter();
  const { data: current, error } = useCurrentEvent();
  const { data, skew } = useEventDetail(current?.event?.id);
  if (error) return null;
  if (current && !current.event) {
    // 毎日の開催を止めていて、イベントもないときは何も出さない
    if (!current.nextDailyAt) return null;
    return (
      <section className="flex flex-col items-center gap-2 py-4 text-center" data-testid="home-mosaic">
        <h2 className="title">今日のモザイクアート</h2>
        <p className="text-sm text-ink-2">次の絵は {formatJstDateTime(current.nextDailyAt)} に始まります</p>
      </section>
    );
  }
  return (
    <section className="flex flex-col" data-testid="home-mosaic">
      <h2 className="title mb-4 text-center">{current?.event ? mosaicName(current.event) : "今日のモザイクアート"}</h2>
      {data ? (
        <>
          <Mosaic event={data.event} cells={data.cells} myColor={data.myColor?.index} onOpen={(id) => router.push(`/p/${id}`)} />
          <MosaicStatus event={data.event} skew={skew} />
          {data.myColor && (
            <div className="mt-5">
              <MyColorCard event={data.event} myColor={data.myColor} />
            </div>
          )}
          <Link href="/event" className="mt-3 inline-flex items-center gap-0.5 self-center px-3 py-2 text-[13px] font-bold text-accent">
            色ごとの進み具合と、これまでの絵
            <ChevronRight size={15} />
          </Link>
        </>
      ) : (
        <MosaicSkeleton />
      )}
    </section>
  );
}

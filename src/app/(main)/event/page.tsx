"use client";

import Link from "next/link";
import useSWR from "swr";
import { CalendarClock, ChevronRight, Palette } from "lucide-react";
import { mosaicName } from "@/components/event/event-parts";
import { EventView } from "@/components/event/event-view";
import { PageHeader } from "@/components/shell/page-header";
import { SectionTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty";
import { PageSpinner } from "@/components/ui/spinner";
import { useCurrentEvent } from "@/lib/client/event";
import { formatJstDate, formatJstDateTime } from "@/lib/time";
import type { EventDTO } from "@/lib/types";

function PastEvents({ excludeId }: { excludeId?: string }) {
  const { data } = useSWR<{ items: EventDTO[] }>("/api/events");
  const items = (data?.items ?? []).filter((e) => e.id !== excludeId);
  if (items.length === 0) return null;
  return (
    <section>
      <SectionTitle>これまでの絵</SectionTitle>
      <ul className="neu divide-y divide-line px-4">
        {items.map((e) => (
          <li key={e.id}>
            <Link href={`/events/${e.id}`} className="flex items-center gap-3 py-3 active:opacity-60">
              {/* 絵に使われている色 */}
              <span className="grid w-7 shrink-0 grid-cols-2 gap-px bg-mat p-[2px]" aria-hidden="true">
                {[0, 1, 2, 3].map((i) => (
                  <span key={i} className="aspect-[3/4]" style={{ background: e.palette[i % e.palette.length]?.hex }} />
                ))}
              </span>
              <span className="min-w-0 flex-1">
                <span className="font-display block truncate font-bold text-ink">{e.title}</span>
                <span className="block text-xs text-ink-3">
                  {formatJstDate(e.startsAt)} ・ {e.completedAt ? "完成" : `${e.filledCells} / ${e.totalCells}マス`}
                </span>
              </span>
              <ChevronRight size={18} className="shrink-0 text-ink-3" />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** モザイクアート（開催中のものを表示。無ければ次の予定とこれまでの絵） */
export default function EventPage() {
  const { data, error } = useCurrentEvent();
  if (error) return <EmptyState title="モザイクアートを読み込めませんでした" />;
  if (!data) return <PageSpinner />;
  return (
    <div className="mx-auto flex w-full max-w-md flex-col gap-3">
      <PageHeader title={data.event ? mosaicName(data.event) : "モザイクアート"} back="/" />
      <div className="flex flex-col gap-8">
        {data.event ? (
          <EventView eventId={data.event.id} />
        ) : (
          <div className="neu flex flex-col items-center gap-3 px-5 py-9 text-center" data-testid="no-event">
            <Palette size={28} className="text-accent" />
            <p className="title">いまは開催していません</p>
            {data.nextDailyAt && <p className="text-sm text-ink-2">次のモザイクアートは {formatJstDateTime(data.nextDailyAt)} に始まります</p>}
            {data.upcoming && (
              <p className="inline-flex items-center gap-1 text-xs text-ink-3">
                <CalendarClock size={13} /> 次のイベント「{data.upcoming.title}」: {formatJstDateTime(data.upcoming.startsAt)}〜
              </p>
            )}
          </div>
        )}
        <PastEvents excludeId={data.event?.id} />
      </div>
    </div>
  );
}

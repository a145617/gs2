"use client";

import { useRouter } from "next/navigation";
import { SectionTitle } from "@/components/ui/card";
import { PostGrid } from "@/components/post/post-grid";
import { useEventDetail } from "@/lib/client/event";
import { formatJstDateTime } from "@/lib/time";
import { ColorTile, MosaicStatus, MyColorCard } from "./event-parts";
import { Mosaic, MosaicSkeleton } from "./mosaic";

/** モザイクアートの詳しい画面（絵・担当の色・色ごとの進み具合・集まった写真） */
export function EventView({ eventId, showCamera = true }: { eventId: string; showCamera?: boolean }) {
  const router = useRouter();
  const { data, error, skew } = useEventDetail(eventId);
  if (error) return <p className="py-10 text-center text-sm text-danger">モザイクアートを読み込めませんでした</p>;
  if (!data) return <MosaicSkeleton />;
  const { event, cells, myColor } = data;

  return (
    <div className="animate-fade-up flex flex-col gap-8" data-testid="event-view">
      <div>
        <Mosaic event={event} cells={cells} myColor={myColor?.index} onOpen={(id) => router.push(`/p/${id}`)} />
        <MosaicStatus event={event} skew={skew} />
        {event.description && <p className="mt-3 text-center text-sm whitespace-pre-wrap text-ink-2">{event.description}</p>}
        <p className="mt-2 text-center text-xs text-ink-3">
          {formatJstDateTime(event.startsAt)} 〜 {formatJstDateTime(event.endsAt)} ・ {event.participants}人が参加
        </p>
      </div>

      {myColor && <MyColorCard event={event} myColor={myColor} showCamera={showCamera} />}

      <section>
        <SectionTitle>色ごとの進み具合</SectionTitle>
        <ul className="neu grid grid-cols-2 gap-x-5 gap-y-3.5 p-4">
          {event.palette.map((c) => (
            <li key={c.index} className="flex items-center gap-2.5">
              <ColorTile hex={c.hex} width={26} />
              <span className="min-w-0 flex-1">
                <span className="flex items-baseline justify-between gap-1 text-xs">
                  <span className="truncate font-bold text-ink">
                    {c.name}
                    {myColor?.index === c.index && <span className="text-accent">（担当）</span>}
                  </span>
                  <span className="shrink-0 text-[11px] text-ink-3 tabular-nums">
                    {c.filled}/{c.total}
                  </span>
                </span>
                <span className="neu-inset neu-sm mt-1 block h-1.5 overflow-hidden rounded-full">
                  <span className="block h-full rounded-full bg-accent transition-[width]" style={{ width: `${c.total ? (c.filled / c.total) * 100 : 0}%` }} />
                </span>
              </span>
            </li>
          ))}
        </ul>
      </section>

      <section>
        <SectionTitle>集まった写真</SectionTitle>
        <PostGrid endpoint={`/api/events/${event.id}/posts`} emptyText="まだ写真はありません" />
      </section>
    </div>
  );
}

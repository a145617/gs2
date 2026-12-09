"use client";

import Link from "next/link";
import useSWRInfinite from "swr/infinite";
import { ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { SectionTitle } from "@/components/ui/card";
import { Spinner } from "@/components/ui/spinner";
import { formatDayKey } from "@/lib/time";
import type { ThemeDTO } from "@/lib/types";

/** 日付の札 例: 12/9（水） */
function DayMark({ dayKey }: { dayKey: string }) {
  const [, m, d] = dayKey.split("-").map(Number);
  return (
    <span className="flex w-12 shrink-0 flex-col items-center leading-tight" aria-hidden="true">
      <span className="font-display text-[17px] font-bold tracking-normal text-accent tabular-nums">
        {m}/{d}
      </span>
      <span className="text-[11px] text-ink-3">{formatDayKey(dayKey).slice(-2, -1)}</span>
    </span>
  );
}

type Page = { items: ThemeDTO[]; nextCursor: string | null };

/** これまでのお題の一覧 */
export function ThemeArchive() {
  const { data, size, setSize, isLoading, isValidating } = useSWRInfinite<Page>((index, prev) => {
    if (index === 0) return "/api/themes";
    if (!prev?.nextCursor) return null;
    return `/api/themes?before=${encodeURIComponent(prev.nextCursor)}`;
  });
  const items = data?.flatMap((p) => p.items) ?? [];
  const hasMore = !!data?.[data.length - 1]?.nextCursor;

  return (
    <section>
      <SectionTitle>これまでのお題</SectionTitle>
      {isLoading ? (
        <div className="flex justify-center py-8 text-ink-3">
          <Spinner />
        </div>
      ) : (
        <ul className="neu divide-y divide-line px-3" data-testid="theme-archive">
          {items.map((t) => (
            <li key={t.id}>
              <Link href={`/themes/${t.id}`} className="flex items-center gap-3 py-3 active:opacity-60">
                <DayMark dayKey={t.dayKey} />
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="font-display truncate text-lg leading-snug font-bold text-ink">{t.title}</span>
                  <span className="flex gap-2 text-xs text-ink-3">
                    <span className="sr-only">{formatDayKey(t.dayKey)} ・ </span>
                    {t.description && <span className="truncate">{t.description}</span>}
                    {t.isCurrent && <span className="shrink-0 font-bold text-accent">開催中</span>}
                    {t.source !== "auto" && <span className="shrink-0">（{t.source === "admin" ? "管理者" : "デバッグ"}）</span>}
                  </span>
                </span>
                <ChevronRight size={18} className="shrink-0 text-ink-3" />
              </Link>
            </li>
          ))}
        </ul>
      )}
      {hasMore && (
        <div className="mt-4 flex justify-center">
          <Button size="sm" loading={isValidating} onClick={() => setSize(size + 1)}>
            もっと見る
          </Button>
        </div>
      )}
    </section>
  );
}

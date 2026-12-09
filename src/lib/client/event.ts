"use client";

import { useEffect } from "react";
import useSWR from "swr";
import type { CurrentEventResponse, EventDetailResponse } from "@/lib/types";
import { useServerSkew } from "./theme";

const POLL_MS = 20_000;

/** 開催中のモザイクアート（イベント）と自分の担当色。次の朝5時になったら読み直す */
export function useCurrentEvent() {
  const swr = useSWR<CurrentEventResponse>("/api/events/current", { refreshInterval: POLL_MS });
  const { data, mutate } = swr;
  const skew = useServerSkew(data?.serverNow);
  const until = data?.event?.endsAt ?? data?.nextDailyAt ?? null;

  useEffect(() => {
    if (!until) return;
    const wait = new Date(until).getTime() - (Date.now() + skew) + 1500;
    const id = window.setTimeout(() => mutate(), Math.max(1000, Math.min(wait, 2 ** 31 - 1)));
    return () => window.clearTimeout(id);
  }, [until, skew, mutate]);

  return { ...swr, skew };
}

/**
 * モザイクアートの全マス。マスの写真を含んで重いので、定期的には読み直さず、
 * 開催中のものは進み具合が変わったときだけ読み直す。
 */
export function useEventDetail(eventId: string | null | undefined) {
  const swr = useSWR<EventDetailResponse>(eventId ? `/api/events/${eventId}` : null);
  const { data, mutate } = swr;
  const { data: current, skew } = useCurrentEvent();
  const live = current?.event?.id === eventId ? current?.event : null;
  const stale = !!live && !!data && (live.filledCells !== data.event.filledCells || live.status !== data.event.status);

  useEffect(() => {
    if (stale) void mutate();
  }, [stale, mutate]);

  return { ...swr, skew };
}

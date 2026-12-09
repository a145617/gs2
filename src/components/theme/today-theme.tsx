"use client";

import { Camera } from "lucide-react";
import { LinkButton } from "@/components/ui/button";
import { Plate } from "@/components/ui/plate";
import { Countdown } from "./countdown";
import type { CurrentThemeResponse } from "@/lib/types";

/** 今日のお題と、次のお題までの残り時間・撮影への入り口 */
export function TodayTheme({ data, skew }: { data: CurrentThemeResponse; skew: number }) {
  const { theme, myPostCount, postCount } = data;
  const posted = myPostCount > 0;
  return (
    <section aria-label="今日のお題" className="flex flex-col gap-2.5 pt-1" data-testid="today-theme">
      <Plate label="今日のお題" size="lg" testId="theme-title">
        {theme.title}
      </Plate>
      {theme.description && <p className="font-display px-1.5 text-sm leading-relaxed font-medium text-ink-2">{theme.description}</p>}
      <div className="flex items-center justify-between gap-3 px-1.5">
        <p className="text-[13px] leading-snug text-ink-2">
          次のお題まで <Countdown target={data.nextChangeAt} skew={skew} className="font-display text-base font-bold text-ink tabular-nums" />
        </p>
        <LinkButton href="/camera" variant={posted ? "neu" : "accent"} size="sm" icon={<Camera size={16} />}>
          {posted ? "もう1枚撮る" : "このお題で撮る"}
        </LinkButton>
      </div>
      <p className="px-1.5 text-xs text-ink-3" data-testid="theme-status">
        {posted ? `投稿済み（${myPostCount}枚）・ みんなの投稿 ${postCount}件` : `みんなの投稿 ${postCount}件 ・ 投稿すると見られるようになります`}
      </p>
    </section>
  );
}

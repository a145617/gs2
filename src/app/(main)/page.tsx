"use client";

import { TodayMosaic } from "@/components/event/today-mosaic";
import { Feed } from "@/components/feed/feed";
import { FollowingRow } from "@/components/feed/following-row";
import { TodayTheme } from "@/components/theme/today-theme";
import { EmptyState } from "@/components/ui/empty";
import { PageSpinner } from "@/components/ui/spinner";
import { useFeedDebug } from "@/lib/client/debug-flags";
import { useMe } from "@/lib/client/session";
import { useCurrentTheme } from "@/lib/client/theme";

/** ホーム（今日のお題・モザイクアート・みんなの投稿） */
export default function HomePage() {
  const { data, error, skew } = useCurrentTheme();
  const { debugMode } = useMe();
  const feedDebug = useFeedDebug();
  if (error && !data) return <EmptyState title="お題を読み込めませんでした">通信状態を確認してください。</EmptyState>;
  if (!data) return <PageSpinner label="今日のお題を読み込み中…" />;
  return (
    <div className="animate-fade-up mx-auto flex w-full max-w-md flex-col gap-9">
      <h1 className="sr-only">ホーム</h1>
      <TodayTheme data={data} skew={skew} />
      <TodayMosaic />
      <section className="flex flex-col gap-5" aria-label="みんなの投稿">
        <FollowingRow />
        <Feed key={`${data.theme.id}-${data.myPostCount > 0}`} debug={debugMode && feedDebug} />
      </section>
    </div>
  );
}

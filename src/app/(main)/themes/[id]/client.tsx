"use client";

import { useParams } from "next/navigation";
import useSWR from "swr";
import { Camera } from "lucide-react";
import { PageHeader } from "@/components/shell/page-header";
import { LinkButton } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty";
import { PageSpinner } from "@/components/ui/spinner";
import { PostGrid } from "@/components/post/post-grid";
import { TEMPLATES } from "@/lib/templates";
import { formatDayKey, formatJstDateTime } from "@/lib/time";
import type { ApiError } from "@/lib/client/api";
import type { ThemeDTO } from "@/lib/types";

/** お題ごとのページ（そのお題への投稿の一覧） */
export function ThemePage() {
  const { id } = useParams<{ id: string }>();
  const { data, error, isLoading } = useSWR<{ theme: ThemeDTO }, ApiError>(`/api/themes/${id}`);
  if (isLoading) return <PageSpinner />;
  if (error || !data) {
    return (
      <div className="mx-auto w-full max-w-md">
        <PageHeader title="お題" />
        <EmptyState title="お題が見つかりませんでした" />
      </div>
    );
  }
  const t = data.theme;
  return (
    <div className="animate-fade-up mx-auto flex w-full max-w-md flex-col gap-5 px-[7px]">
      <PageHeader title={`「${t.title}」`} subtitle={`${formatDayKey(t.dayKey)}のお題`} />
      <div className="flex flex-col items-center gap-3 text-center">
        {t.description && <p className="font-display text-[15px] leading-relaxed font-medium text-ink">{t.description}</p>}
        <p className="text-xs leading-relaxed text-ink-3">
          写真の見せ方: {t.templateName}（{TEMPLATES[t.template].description}）
          <br />
          {formatJstDateTime(t.startsAt)} 〜 {formatJstDateTime(t.endsAt)}
        </p>
        {t.isCurrent && (
          <LinkButton href="/camera" variant="accent" size="sm" icon={<Camera size={16} />}>
            このお題で撮る
          </LinkButton>
        )}
      </div>
      <PostGrid endpoint={`/api/themes/${t.id}/posts`} emptyText="このお題の投稿はまだありません" />
    </div>
  );
}

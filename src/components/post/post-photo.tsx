"use client";

import Link from "next/link";
import { Camera } from "lucide-react";
import { EventStage } from "@/components/event/event-stage";
import { ThemeStage } from "@/components/stage/theme-stage";
import { LinkButton } from "@/components/ui/button";
import { formatDayKey } from "@/lib/time";
import type { PostDTO } from "@/lib/types";
import { LockedImage } from "./post-parts";

/**
 * 投稿の写真。お題の投稿は、その日のお題の表示テンプレート（窓・額縁・フィルムなど）で表示する。
 * 今日のお題にまだ投稿していない人には、ぼかして表示する。
 */
export function PostPhoto({ post, variant = "card" }: { post: PostDTO; variant?: "card" | "detail" }) {
  const { image, event, theme } = post;
  if (post.locked || !image) {
    return (
      <LockedImage post={post} className="aspect-[4/5] w-full">
        <p className="text-sm font-bold">今日のお題に投稿すると見られます</p>
        <LinkButton href="/camera" variant="glass" size="sm" icon={<Camera size={16} />}>
          撮りに行く
        </LinkButton>
      </LockedImage>
    );
  }
  const src = variant === "detail" ? image.lg : image.md;
  const photo = event ? (
    <EventStage post={{ ...post, image, event }} src={src} />
  ) : theme ? (
    <ThemeStage
      template={theme.template}
      accent={theme.accent}
      src={src}
      width={image.width}
      height={image.height}
      title={post.title}
      authorName={post.author.displayName}
      dayLabel={formatDayKey(theme.dayKey)}
      variant={variant}
    />
  ) : (
    <Link href={`/p/${post.id}`} className="block" aria-label={post.title}>
      {/* eslint-disable-next-line @next/next/no-img-element -- 同一オリジンで配信する画像 */}
      <img
        src={src}
        alt={post.title}
        width={image.width}
        height={image.height}
        loading="lazy"
        decoding="async"
        className="w-full object-cover"
        style={{ aspectRatio: `${image.width} / ${image.height}`, background: `url(${post.placeholder}) center/cover` }}
      />
    </Link>
  );
  return variant === "detail" ? <div data-testid="post-image">{photo}</div> : photo;
}

"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { Camera } from "lucide-react";
import { EventStage } from "@/components/event/event-stage";
import { LinkButton } from "@/components/ui/button";
import type { PostDTO } from "@/lib/types";
import { LockedImage } from "./post-parts";

/**
 * 投稿の写真。写真はそのまま（飾りや効果を付けず、元の縦横比で）表示する。
 * モザイクアートの投稿には、どの絵のどの色の1マスかを添える。
 * 今日のお題にまだ投稿していない人には、ぼかして表示する。
 */
export function PostPhoto({ post, variant = "card" }: { post: PostDTO; variant?: "card" | "detail" }) {
  const { image, event } = post;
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
  let photo: ReactNode;
  if (event) {
    photo = <EventStage post={{ ...post, image, event }} src={src} />;
  } else {
    const img = (
      // eslint-disable-next-line @next/next/no-img-element -- 同一オリジンで配信する画像
      <img
        src={src}
        alt={post.title}
        width={image.width}
        height={image.height}
        loading="lazy"
        decoding="async"
        className="w-full object-cover"
        style={{ aspectRatio: `${image.width} / ${image.height}`, background: `url(${post.placeholder}) center/cover` }}
        data-testid="post-photo"
      />
    );
    // フィードでは、写真を押すと投稿の画面を開く
    photo =
      variant === "card" ? (
        <Link href={`/p/${post.id}`} className="block" aria-label={post.title}>
          {img}
        </Link>
      ) : (
        img
      );
  }
  return variant === "detail" ? <div data-testid="post-image">{photo}</div> : photo;
}

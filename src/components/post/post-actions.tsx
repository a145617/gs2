"use client";

import { useState } from "react";
import Link from "next/link";
import clsx from "clsx";
import { Bookmark, Heart, MessageCircle, Share2 } from "lucide-react";
import { useToast } from "@/components/ui/toast";
import { useReactions } from "@/lib/client/reactions";
import { formatRelative } from "@/lib/time";
import type { PostDTO } from "@/lib/types";

const item = "inline-flex h-11 min-w-9 items-center justify-center gap-1.5 text-[13px] text-ink-2 transition-transform active:scale-90 disabled:opacity-40";

/** 写真のすぐ下に並べる、いいね・コメント・ブックマーク・共有と、投稿してからの時間 */
export function PostActions({ post }: { post: PostDTO }) {
  const { liked, likes, bookmarked, disabled, toggleLike, toggleBookmark } = useReactions(post);
  const [popping, setPopping] = useState(false);
  const toast = useToast();

  async function share() {
    const url = `${window.location.origin}/p/${post.id}`;
    try {
      if (navigator.share) {
        await navigator.share({ title: post.title, url });
        return;
      }
      await navigator.clipboard.writeText(url);
      toast.show("リンクをコピーしました");
    } catch {
      // 共有をキャンセルした場合など
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-x-3" data-testid="post-actions">
      <button
        type="button"
        onClick={() => {
          setPopping(!liked);
          void toggleLike();
        }}
        disabled={disabled}
        aria-pressed={liked}
        aria-label={liked ? "いいねを取り消す" : "いいね"}
        className={item}
        data-testid="like-button"
      >
        <Heart size={27} className={clsx("text-cue", liked && "fill-cue", popping && liked && "animate-pop")} />
        <span className="tabular-nums" data-testid="like-count">
          {likes}
        </span>
      </button>
      <Link
        href={`/p/${post.id}#comments`}
        aria-label={`コメント（${post.counts.comments}件）`}
        className={clsx(item, disabled && "pointer-events-none opacity-40")}
      >
        <MessageCircle size={26} />
        <span className="tabular-nums">{post.counts.comments}</span>
      </Link>
      <button
        type="button"
        onClick={() => void toggleBookmark()}
        disabled={disabled}
        aria-pressed={bookmarked}
        aria-label={bookmarked ? "ブックマークを外す" : "ブックマーク"}
        className={item}
        data-testid="bookmark-button"
      >
        <Bookmark size={25} className={bookmarked ? "fill-accent text-accent" : undefined} />
      </button>
      <button type="button" onClick={share} aria-label="共有" className={item}>
        <Share2 size={23} />
      </button>
      <time dateTime={post.createdAt} className="ml-auto text-[13px] whitespace-nowrap text-ink-3">
        {formatRelative(post.createdAt)}
      </time>
    </div>
  );
}

"use client";

import { useState } from "react";
import type { ReactNode } from "react";
import Link from "next/link";
import clsx from "clsx";
import { Hash, Heart, Lock } from "lucide-react";
import { Avatar } from "@/components/ui/avatar";
import { useReactions } from "@/lib/client/reactions";
import { splitCaption } from "@/lib/hashtags";
import { CAPTURE_MODE_LABEL, formatPhotoMeta } from "@/lib/photo-meta";
import { formatRelative } from "@/lib/time";
import type { PostDTO } from "@/lib/types";

/** 投稿した人（丸いアイコンとユーザー名）。lg は投稿の詳細画面で、写真の名札として大きく出す */
export function PostAuthorRow({ post, size = "md" }: { post: PostDTO; size?: "md" | "lg" }) {
  const { handle, displayName, avatarUrl } = post.author;
  const lg = size === "lg";
  return (
    <Link href={`/u/${handle}`} className={clsx("flex min-w-0 flex-1 items-center active:opacity-60", lg ? "gap-3.5" : "gap-2.5")}>
      <Avatar src={avatarUrl} name={displayName} size={lg ? 104 : 44} ring="beige" />
      <span className="flex min-w-0 flex-col">
        <span
          className={clsx(
            "font-display font-bold text-ink",
            !lg ? "truncate text-[17px] leading-snug" : displayName.length > 8 ? "line-clamp-2 text-xl leading-tight break-words" : "truncate text-[27px] leading-tight",
          )}
        >
          {displayName}
        </span>
        <span className="truncate text-xs text-ink-3">
          @{handle}
          {post.locked && ` ・ ${formatRelative(post.createdAt)}`}
        </span>
      </span>
    </Link>
  );
}

/** キャプション（#タグ はリンクにする） */
export function Caption({ text }: { text: string }) {
  return (
    <p className="text-[15px] leading-relaxed whitespace-pre-wrap text-ink-2">
      {splitCaption(text).map((p, i) =>
        p.type === "tag" ? (
          <Link key={i} href={`/tags/${encodeURIComponent(p.value.normalize("NFKC").toLowerCase())}`} className="text-accent">
            #{p.value}
          </Link>
        ) : (
          <span key={i}>{p.value}</span>
        ),
      )}
    </p>
  );
}

export function TagList({ tags }: { tags: string[] }) {
  if (tags.length === 0) return null;
  return (
    <ul className="flex flex-wrap gap-2" aria-label="ハッシュタグ">
      {tags.map((t) => (
        <li key={t}>
          <Link
            href={`/tags/${encodeURIComponent(t)}`}
            className="inline-flex items-center gap-0.5 rounded-full bg-accent-soft px-3 py-1 text-[13px] text-accent active:opacity-60"
          >
            <Hash size={12} />
            {t}
          </Link>
        </li>
      ))}
    </ul>
  );
}

/** 撮影の情報（撮り方・シャッタースピード・ISO・絞りなど） */
export function MetaLine({ post }: { post: PostDTO }) {
  if (!post.meta) return null;
  const camera = [post.meta.make, post.meta.model].filter(Boolean).join(" ");
  return (
    <p className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-ink-3" data-testid="post-meta">
      <span className="font-bold text-ink-2">{CAPTURE_MODE_LABEL[post.meta.mode]}</span>
      {formatPhotoMeta(post.meta).map((p) => (
        <span key={p} className="tabular-nums">
          {p}
        </span>
      ))}
      {camera && <span>{camera}</span>}
    </p>
  );
}

/** 今日のお題に投稿するまで見られない写真（ぼかしたプレビュー） */
export function LockedImage({ post, className, children }: { post: PostDTO; className?: string; children?: ReactNode }) {
  return (
    <div className={clsx("relative overflow-hidden bg-mat", className)} data-testid="locked-post">
      {/* eslint-disable-next-line @next/next/no-img-element -- ぼかし用の極小プレビュー */}
      <img src={post.placeholder} alt="" className="h-full w-full scale-125 object-cover blur-xl" />
      <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-[rgb(46_36_33/.3)] p-3 text-center text-white">
        <Lock size={24} />
        {children}
      </div>
    </div>
  );
}

/** 一覧の1枚（縦長の写真）。右下のハートで、一覧のままいいねできる */
export function PostTile({ post }: { post: PostDTO }) {
  const { liked, disabled, toggleLike } = useReactions(post);
  const [popping, setPopping] = useState(false);
  return (
    <div className="relative">
      <Link
        href={`/p/${post.id}`}
        className="block aspect-[110/142] overflow-hidden rounded-[5px] bg-beige active:opacity-80"
        aria-label={post.locked ? "今日のお題に投稿すると見られる写真" : post.title}
      >
        {post.locked || !post.image ? (
          <LockedImage post={post} className="h-full w-full" />
        ) : (
          // eslint-disable-next-line @next/next/no-img-element -- 同一オリジンで配信する縮小画像
          <img
            src={post.image.sm}
            alt=""
            loading="lazy"
            decoding="async"
            className="h-full w-full object-cover"
            style={{ background: `url(${post.placeholder}) center/cover` }}
          />
        )}
      </Link>
      {!post.locked && (
        <button
          type="button"
          onClick={() => {
            setPopping(!liked);
            void toggleLike();
          }}
          disabled={disabled}
          aria-pressed={liked}
          aria-label={liked ? `「${post.title}」のいいねを取り消す` : `「${post.title}」にいいね`}
          className="on-photo absolute right-0 bottom-0 rounded-[5px] pt-3.5 pr-[5px] pb-1 pl-3.5 text-white transition-transform active:scale-90 disabled:opacity-0"
          data-testid="tile-like"
        >
          <Heart size={25} strokeWidth={1.8} className={clsx(liked && "fill-cue", popping && liked && "animate-pop")} />
        </button>
      )}
    </div>
  );
}

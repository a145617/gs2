"use client";

import Link from "next/link";
import { ContentMenu } from "@/components/moderation/content-menu";
import { useViewTracker } from "@/lib/client/view-tracker";
import { formatDayKey } from "@/lib/time";
import type { FeedPost } from "@/lib/types";
import { PostActions } from "./post-actions";
import { Caption, MetaLine, PostAuthorRow, TagList } from "./post-parts";
import { PostPhoto } from "./post-photo";

/** フィードの1件（白い額に入れた写真） */
export function PostCard({ post, showDebug }: { post: FeedPost; showDebug?: boolean }) {
  const ref = useViewTracker(post.id, !post.locked && !post.viewer.isMine);
  return (
    <article
      ref={(el) => {
        ref.current = el;
      }}
      className="neu flex flex-col p-2 pb-4"
      data-testid="feed-item"
      data-post-id={post.id}
      data-section={post.feedSection}
    >
      <PostPhoto post={post} />
      <div className="flex flex-col gap-2.5 px-1.5">
        {post.locked ? <span className="h-0.5" /> : <PostActions post={post} />}
        <div className="flex items-center justify-between gap-2">
          <PostAuthorRow post={post} />
          {!post.viewer.isMine && (
            <ContentMenu
              targetType="post"
              targetId={post.id}
              label="この投稿のメニュー"
              user={{ handle: post.author.handle, displayName: post.author.displayName }}
            />
          )}
        </div>
        {!post.locked && (
          <>
            <Link href={`/p/${post.id}`} className="active:opacity-60">
              <h3 className="font-display text-lg leading-snug font-bold text-ink">{post.title}</h3>
            </Link>
            {post.caption && (
              <div className="line-clamp-3">
                <Caption text={post.caption} />
              </div>
            )}
            <TagList tags={post.tags} />
            <MetaLine post={post} />
            {post.theme && (
              <Link href={`/themes/${post.theme.id}`} className="self-start text-xs text-ink-3 active:opacity-60">
                {formatDayKey(post.theme.dayKey)}のお題「{post.theme.title}」
              </Link>
            )}
          </>
        )}
        {showDebug && post.feedDebug && (
          <pre className="neu-inset neu-sm overflow-x-auto p-2 text-[10px] leading-snug text-ink-2" data-testid="feed-debug">
            {JSON.stringify(post.feedDebug, null, 1)}
          </pre>
        )}
      </div>
    </article>
  );
}

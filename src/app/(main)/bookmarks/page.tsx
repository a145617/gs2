"use client";

import { PageHeader } from "@/components/shell/page-header";
import { PostGrid } from "@/components/post/post-grid";

/** 自分がブックマークした投稿 */
export default function BookmarksPage() {
  return (
    <div className="animate-fade-up mx-auto flex w-full max-w-md flex-col gap-3 px-[7px]">
      <PageHeader title="ブックマーク" />
      <PostGrid endpoint="/api/me/bookmarks" emptyText="ブックマークはまだありません" />
    </div>
  );
}

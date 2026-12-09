"use client";

import { useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import useSWR, { useSWRConfig } from "swr";
import { ShieldCheck, Trash } from "lucide-react";
import { PostAdminSheet } from "@/components/admin/post-admin-sheet";
import { mosaicName } from "@/components/event/event-parts";
import { ContentMenu } from "@/components/moderation/content-menu";
import { Comments } from "@/components/post/comments";
import { PostActions } from "@/components/post/post-actions";
import { Caption, MetaLine, PostAuthorRow, TagList } from "@/components/post/post-parts";
import { PostPhoto } from "@/components/post/post-photo";
import { PageHeader } from "@/components/shell/page-header";
import { Button, IconButton } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty";
import { Sheet } from "@/components/ui/sheet";
import { PageSpinner } from "@/components/ui/spinner";
import { useToast } from "@/components/ui/toast";
import { api, ApiError } from "@/lib/client/api";
import { useCurrentEvent } from "@/lib/client/event";
import { useMe } from "@/lib/client/session";
import { useCurrentTheme } from "@/lib/client/theme";
import { formatDayKey } from "@/lib/time";
import type { PostDTO } from "@/lib/types";

/** 画面の見出し（何に投稿された写真か） */
function usePostHeading(post: PostDTO | undefined) {
  const { data: current } = useCurrentEvent();
  const { data: today } = useCurrentTheme();
  if (post?.event) return current?.event?.id === post.event.id ? mosaicName(current.event) : "モザイクアート";
  if (post?.theme) return `${today?.theme.id === post.theme.id ? "今日" : formatDayKey(post.theme.dayKey)}のお題「${post.theme.title}」`;
  return "写真";
}

/** 投稿の詳細ページ */
export function PostPage() {
  const { id } = useParams<{ id: string }>();
  const { data, error, isLoading } = useSWR<{ post: PostDTO }, ApiError>(`/api/posts/${id}`);
  const [confirm, setConfirm] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [adminOpen, setAdminOpen] = useState(false);
  const router = useRouter();
  const toast = useToast();
  const { mutate } = useSWRConfig();
  const { me } = useMe();
  const isAdmin = me?.role === "admin";
  const heading = usePostHeading(data?.post);

  if (isLoading) return <PageSpinner />;
  if (error || !data) {
    return (
      <div className="mx-auto w-full max-w-md">
        <PageHeader title="写真" />
        <EmptyState title={error?.status === 404 ? "投稿が見つかりませんでした" : "読み込めませんでした"} />
      </div>
    );
  }
  const post = data.post;

  async function remove() {
    setDeleting(true);
    try {
      await api(`/api/posts/${post.id}`, { method: "DELETE" });
      await mutate((key) => typeof key === "string" && key.startsWith("/api/"), undefined, { revalidate: true });
      toast.success("投稿を削除しました");
      router.replace("/me");
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : "削除できませんでした");
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div className="animate-fade-up mx-auto flex w-full max-w-md flex-col gap-3">
      <PageHeader
        title={heading}
        right={
          !post.viewer.isMine && (
            <div className="-mr-2 flex items-center">
              {isAdmin && (
                <IconButton label="投稿を管理" variant="ghost" size={36} onClick={() => setAdminOpen(true)} data-testid="admin-post-menu">
                  <ShieldCheck size={21} />
                </IconButton>
              )}
              <ContentMenu
                targetType="post"
                targetId={post.id}
                label="この投稿のメニュー"
                user={{ handle: post.author.handle, displayName: post.author.displayName }}
                onReported={(hidden) => {
                  if (hidden) toast.show("通報が集まったため、この投稿は確認が済むまで非表示になりました");
                  void mutate(`/api/posts/${post.id}`);
                }}
                onMuteChange={(muted) => {
                  if (muted) router.back();
                }}
              />
            </div>
          )
        }
      />
      {isAdmin && (
        <PostAdminSheet
          postId={adminOpen ? post.id : null}
          showLink={false}
          onClose={() => setAdminOpen(false)}
          onChanged={() => void mutate(`/api/posts/${post.id}`)}
          onDeleted={() => {
            setAdminOpen(false);
            void mutate((key) => typeof key === "string" && key.startsWith("/api/"), undefined, { revalidate: true });
            router.back();
          }}
        />
      )}

      <article className="neu flex flex-col p-2 pb-6">
        <PostPhoto post={post} variant="detail" />
        <div className="flex flex-col gap-3 px-2.5 pt-3">
          <PostAuthorRow post={post} size="lg" />
          {!post.locked && (
            <>
              <PostActions post={post} />
              <h2 className="font-display text-[22px] leading-snug font-bold text-ink" data-testid="post-title">
                {post.title}
              </h2>
              {post.caption && <Caption text={post.caption} />}
              <TagList tags={post.tags} />
              <MetaLine post={post} />
              {post.status === "hidden" && <p className="text-xs font-bold text-warn">この投稿は現在非表示です（通報または管理者の操作）</p>}
              {post.editedByAdmin && <p className="text-xs text-ink-3">管理者が編集しました</p>}
              {post.theme && (
                <Link href={`/themes/${post.theme.id}`} className="self-start text-[13px] font-bold text-accent active:opacity-60">
                  お題「{post.theme.title}」の投稿をもっと見る
                </Link>
              )}
            </>
          )}
        </div>
      </article>

      <div className="mt-3 flex flex-col gap-6">
        <Comments post={post} />
        {post.viewer.isMine && (
          <Button variant="danger" className="self-center" icon={<Trash size={17} />} onClick={() => setConfirm(true)}>
            この投稿を削除
          </Button>
        )}
      </div>
      <Sheet open={confirm} onClose={() => setConfirm(false)} title="投稿を削除しますか？">
        <p className="mb-4 text-sm text-ink-2">削除した投稿は元に戻せません。</p>
        <Button variant="danger" className="w-full" loading={deleting} onClick={remove}>
          削除する
        </Button>
      </Sheet>
    </div>
  );
}

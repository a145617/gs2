"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import useSWR from "swr";
import { Bookmark, ChevronLeft, Plus, Settings, ShieldCheck } from "lucide-react";
import { UserAdminSheet } from "@/components/admin/user-admin-sheet";
import { ContentMenu } from "@/components/moderation/content-menu";
import { PostGrid } from "@/components/post/post-grid";
import { PageHeader } from "@/components/shell/page-header";
import { Avatar } from "@/components/ui/avatar";
import { IconButton, IconLink } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty";
import { PencilIcon } from "@/components/ui/icons";
import { Sheet } from "@/components/ui/sheet";
import { PageSpinner } from "@/components/ui/spinner";
import type { ApiError } from "@/lib/client/api";
import { useMe } from "@/lib/client/session";
import type { ProfileResponse } from "@/lib/types";
import { AvatarPicker } from "./avatar-picker";
import { FollowButton } from "./follow-button";
import { ProfileForm } from "./profile-form";

function formatJoined(iso: string) {
  const d = new Date(iso);
  return `${d.getFullYear()}年${d.getMonth() + 1}月から利用`;
}

function Count({ href, label, value, testId }: { href?: string; label: string; value: number; testId: string }) {
  const inner = (
    <>
      <span className="font-display text-lg leading-tight font-bold text-ink tabular-nums" data-testid={testId}>
        {value}
      </span>
      <span className="text-[11px] text-ink-3">{label}</span>
    </>
  );
  const box = "flex min-w-[76px] flex-col items-center px-2 py-1";
  return href ? (
    <Link href={href} className={`${box} active:opacity-50`}>
      {inner}
    </Link>
  ) : (
    <span className={box}>{inner}</span>
  );
}

/** アイコンの右下の「＋」（自分のプロフィールで、アイコンを変える） */
function ChangeAvatarButton() {
  return (
    <AvatarPicker>
      {(pick) => (
        <button
          type="button"
          onClick={pick}
          aria-label="アイコンを変更"
          // 見た目は小さいので、まわりも押せるようにする
          className="absolute right-[-2px] bottom-[10px] flex h-[37px] w-[37px] items-center justify-center rounded-full bg-accent text-bg transition-transform after:absolute after:-inset-2 after:rounded-full active:scale-90"
        >
          <Plus size={24} strokeWidth={1.8} />
        </button>
      )}
    </AvatarPicker>
  );
}

/** プロフィール（丸いアイコンを重ねた白いカードと、投稿の一覧） */
export function ProfileView({ handle }: { handle: string }) {
  const { data, error, isLoading, mutate } = useSWR<ProfileResponse, ApiError>(`/api/users/${encodeURIComponent(handle)}`);
  const { me } = useMe();
  const router = useRouter();
  const isAdmin = me?.role === "admin";
  const [adminOpen, setAdminOpen] = useState(false);
  const [editing, setEditing] = useState(false);

  if (isLoading) return <PageSpinner />;
  if (error || !data) {
    return (
      <div className="mx-auto w-full max-w-md">
        <PageHeader title="プロフィール" />
        <EmptyState title={error?.status === 404 ? "ユーザーが見つかりませんでした" : "読み込めませんでした"} />
      </div>
    );
  }
  const { user, isMe, counts } = data;
  const base = `/u/${encodeURIComponent(user.handle)}`;

  return (
    <div className="animate-fade-up mx-auto flex w-full max-w-md flex-col gap-[15px] px-[7px]">
      <div className="relative flex flex-col items-center pt-1">
        <div className="absolute inset-x-0 top-8 flex items-center justify-between">
          {isMe ? (
            <>
              <IconLink href="/bookmarks" label="ブックマーク" size={46}>
                <Bookmark size={21} />
              </IconLink>
              <IconLink href="/settings" label="設定" size={46}>
                <Settings size={21} />
              </IconLink>
            </>
          ) : (
            <>
              <IconButton label="戻る" variant="ghost" size={44} className="-ml-3 text-ink" onClick={() => (window.history.length > 1 ? router.back() : router.push("/"))}>
                <ChevronLeft size={28} strokeWidth={2.4} />
              </IconButton>
              <span className="-mr-2 flex items-center">
                {isAdmin && (
                  <IconButton label="アカウントを管理" variant="ghost" size={40} onClick={() => setAdminOpen(true)} data-testid="admin-user-menu">
                    <ShieldCheck size={21} />
                  </IconButton>
                )}
                <ContentMenu
                  targetType="user"
                  targetId={user.id}
                  label="このユーザーのメニュー"
                  user={{ handle: user.handle, displayName: user.displayName, muted: data.muted }}
                  onMuteChange={() => mutate()}
                />
              </span>
            </>
          )}
        </div>

        <div className="relative z-10 rounded-full">
          <Avatar src={user.avatarUrl} name={user.displayName} size={148} ring="beige" />
          {isMe && <ChangeAvatarButton />}
        </div>

        <section className="neu -mt-[45px] flex w-full flex-col items-center gap-1.5 px-3 pt-[54px] pb-4 text-center">
          <div className="grid w-full grid-cols-[minmax(40px,1fr)_minmax(0,auto)_minmax(40px,1fr)] items-center">
            <h1
              className={`font-display col-start-2 leading-snug font-bold break-words text-ink ${user.displayName.length > 8 ? "text-xl" : "text-[30px]"}`}
              data-testid="profile-name"
            >
              {user.displayName}
            </h1>
            {isMe && (
              <IconButton label="プロフィールを編集" variant="ghost" size={40} className="text-beige" onClick={() => setEditing(true)}>
                <PencilIcon size={21} />
              </IconButton>
            )}
          </div>
          <p className="flex flex-wrap justify-center gap-x-2 text-[13px] text-ink-3">
            <span data-testid="profile-handle">@{user.handle}</span>
            <span>{formatJoined(user.createdAt)}</span>
          </p>
          {user.bio && <p className="max-w-sm text-sm leading-relaxed whitespace-pre-wrap text-ink-2">{user.bio}</p>}
          <div className="mt-1 flex justify-center gap-2">
            <Count label="投稿" value={counts.posts} testId="count-posts" />
            <Count href={`${base}/followers`} label="フォロワー" value={counts.followers} testId="count-followers" />
            <Count href={`${base}/following`} label="フォロー中" value={counts.following} testId="count-following" />
          </div>
          {!isMe && (
            <div className="mt-2 flex flex-col items-center gap-2">
              <FollowButton key={String(data.following)} handle={user.handle} following={data.following} onChange={() => mutate()} size="md" />
              {data.followsMe && <p className="text-xs text-ink-3">あなたをフォローしています</p>}
            </div>
          )}
        </section>
      </div>

      <section aria-label="投稿">
        {data.muted ? (
          <p className="neu p-5 text-center text-sm text-ink-2" data-testid="muted-notice">
            ミュート中のため、このユーザーの投稿は表示していません。
          </p>
        ) : (
          <PostGrid endpoint={`/api/users/${encodeURIComponent(user.handle)}/posts`} />
        )}
      </section>

      {isMe && me && (
        <Sheet open={editing} onClose={() => setEditing(false)} title="プロフィールを編集">
          <ProfileForm me={me} onSaved={() => setEditing(false)} />
        </Sheet>
      )}
      {isAdmin && !isMe && <UserAdminSheet userId={adminOpen ? user.id : null} onClose={() => setAdminOpen(false)} onChanged={() => mutate()} />}
    </div>
  );
}

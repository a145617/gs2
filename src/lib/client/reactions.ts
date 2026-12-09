"use client";

import { useSyncExternalStore } from "react";
import { useToast } from "@/components/ui/toast";
import { api, ApiError } from "./api";
import type { PostDTO } from "@/lib/types";

// いいねとブックマークの状態。
// 同じ投稿がフィード・一覧・詳細に同時に表示されていても、どこかで押した結果がすべてに反映されるように、画面の外に持つ。

type Reaction = { liked?: boolean; bookmarked?: boolean };

const store = new Map<string, Reaction>();
const pending = new Set<string>();
const listeners = new Set<() => void>();

function emit() {
  for (const l of listeners) l();
}

function set(postId: string, patch: Reaction) {
  store.set(postId, { ...store.get(postId), ...patch });
  emit();
}

function subscribe(l: () => void) {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
}

/** すべて忘れる（ログインしている人が変わったとき） */
export function resetReactions() {
  store.clear();
  emit();
}

/** 投稿へのいいね・ブックマークの今の状態と、切り替える操作 */
export function useReactions(post: PostDTO) {
  const own = useSyncExternalStore(
    subscribe,
    () => store.get(post.id),
    () => undefined,
  );
  const toast = useToast();
  const liked = own?.liked ?? post.viewer.liked;
  const bookmarked = own?.bookmarked ?? post.viewer.bookmarked;
  const likes = post.counts.likes + Number(liked) - Number(post.viewer.liked);
  const disabled = post.locked || post.status !== "visible";

  /** 先に画面へ反映し、失敗したら元に戻す。送信中に続けて押しても無視する */
  async function toggle(kind: keyof Reaction, path: string, now: boolean, failed: string) {
    const key = `${post.id}/${path}`;
    if (disabled || pending.has(key)) return null;
    pending.add(key);
    set(post.id, { [kind]: !now });
    try {
      await api(`/api/posts/${post.id}/${path}`, { method: now ? "DELETE" : "POST" });
      return !now;
    } catch (e) {
      set(post.id, { [kind]: now });
      toast.error(e instanceof ApiError ? e.message : failed);
      return null;
    } finally {
      pending.delete(key);
    }
  }

  return {
    liked,
    likes,
    bookmarked,
    disabled,
    toggleLike: () => toggle("liked", "like", liked, "いいねできませんでした"),
    async toggleBookmark() {
      const saved = await toggle("bookmarked", "bookmark", bookmarked, "保存できませんでした");
      if (saved !== null) toast.show(saved ? "ブックマークに保存しました" : "ブックマークを外しました");
    },
  };
}

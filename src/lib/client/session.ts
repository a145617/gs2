"use client";

import { useCallback } from "react";
import useSWR, { useSWRConfig } from "swr";
import type { Me, MeResponse } from "@/lib/types";
import type { ApiError } from "./api";

/** ログイン中のユーザー情報（/api/me） */
export function useMe() {
  const { data, error, isLoading, mutate } = useSWR<MeResponse, ApiError>("/api/me", {
    revalidateOnFocus: true,
    dedupingInterval: 5000,
  });
  return {
    me: data?.user ?? null,
    debugMode: data?.debugMode ?? false,
    debugAccess: data?.debugAccess ?? null,
    debugUnlockAvailable: data?.debugUnlockAvailable ?? false,
    serverNow: data?.serverNow ?? null,
    impersonator: data?.impersonator ?? null,
    unread: data?.unreadNotifications ?? 0,
    isLoading,
    error,
    unauthorized: error?.status === 401,
    mutate,
  };
}

/** 自分のプロフィールを変えたあとに呼ぶ。表示中の自分の情報をすべて新しくする */
export function useUpdateMe() {
  const { mutate } = useSWRConfig();
  return useCallback(
    async (user: Me) => {
      await mutate<MeResponse>("/api/me", (d) => d && { ...d, user }, { revalidate: false });
      await mutate(`/api/users/${user.handle}`);
    },
    [mutate],
  );
}

/** 安全な遷移先か（外部サイトへのリダイレクトを防ぐ） */
export function safeNext(next: string | null | undefined, fallback = "/"): string {
  if (!next || !next.startsWith("/") || next.startsWith("//") || next.startsWith("/\\")) return fallback;
  return next;
}

"use client";

import { Suspense, useEffect } from "react";
import type { ReactNode } from "react";
import { usePathname, useRouter } from "next/navigation";
import { Bell, Bug, Search, ShieldCheck } from "lucide-react";
import { ImpersonationBanner } from "@/components/debug/impersonation-banner";
import { WarningGate } from "@/components/moderation/warning-gate";
import { resetReactions } from "@/lib/client/reactions";
import { useMe } from "@/lib/client/session";
import { useCurrentTheme } from "@/lib/client/theme";
import { Header, HeaderLink } from "./header";
import { TabBar, TabBarView } from "./tab-bar";

/** セッションが切れていたらログイン画面へ */
function AuthRedirect({ unauthorized }: { unauthorized: boolean }) {
  const router = useRouter();
  const pathname = usePathname();
  useEffect(() => {
    if (unauthorized) {
      const next = pathname && pathname !== "/" ? `?next=${encodeURIComponent(pathname)}` : "";
      router.replace(`/login${next}`);
    }
  }, [unauthorized, pathname, router]);
  return null;
}

/** 今日のお題にまだ投稿していなければ、タブバーの「撮る」に合図を出す */
function TabBarWithCue() {
  const { data } = useCurrentTheme();
  return <TabBar cue={data?.myPostCount === 0} />;
}

/** ログイン後の画面共通の枠（上の帯・本文・タブバー） */
export function AppShell({ children }: { children: ReactNode }) {
  const { me, unauthorized, unread, debugMode, impersonator } = useMe();
  const myId = me?.id;
  // 操作する人が変わったら、前の人の「いいね」などの状態を忘れる
  useEffect(() => resetReactions, [myId]);

  return (
    <>
      {me && <WarningGate />}
      <Suspense fallback={null}>
        <AuthRedirect unauthorized={unauthorized} />
      </Suspense>
      <Header
        right={
          <>
            {me && debugMode && (
              <HeaderLink href="/debug" label="デバッグ" testId="debug-link">
                <Bug size={22} />
              </HeaderLink>
            )}
            {me?.role === "admin" && (
              <HeaderLink href="/admin" label="管理画面">
                <ShieldCheck size={23} />
              </HeaderLink>
            )}
            <HeaderLink href="/explore" label="さがす">
              <Search size={23} />
            </HeaderLink>
            <HeaderLink href="/notifications" label={unread > 0 ? `お知らせ（未読${unread}件）` : "お知らせ"}>
              <Bell size={24} />
              {unread > 0 && (
                <span className="absolute top-2 right-1.5 h-[11px] w-[11px] rounded-full bg-cue ring-2 ring-accent" data-testid="unread-badge">
                  <span className="sr-only">{unread > 99 ? "99+" : unread}</span>
                </span>
              )}
            </HeaderLink>
          </>
        }
      />
      {me && impersonator && <ImpersonationBanner me={me} original={impersonator} />}
      <main className="safe-bottom mx-auto w-full max-w-2xl px-[21px] pt-[13px]">{children}</main>
      {/* 現在のURLを読む部品は Suspense で囲む（Next.js の静的シェルを壊さないため） */}
      <Suspense fallback={<TabBarView pathname="" />}>{me ? <TabBarWithCue /> : <TabBar />}</Suspense>
    </>
  );
}

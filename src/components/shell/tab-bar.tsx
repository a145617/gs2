"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import clsx from "clsx";
import { CameraIcon, HomeIcon, ProfileIcon } from "@/components/ui/icons";

type Tab = "/" | "/camera" | "/me";

const ITEMS: { href: Tab; label: string; icon: typeof HomeIcon }[] = [
  { href: "/", label: "ホーム", icon: HomeIcon },
  { href: "/camera", label: "撮る", icon: CameraIcon },
  { href: "/me", label: "マイページ", icon: ProfileIcon },
];

/** 開いているページが、どのタブの中にあるか */
function tabOf(pathname: string): Tab | null {
  const under = (...paths: string[]) => paths.some((p) => pathname === p || pathname.startsWith(`${p}/`));
  if (under("/camera", "/event/camera")) return "/camera";
  if (under("/me", "/settings", "/bookmarks")) return "/me";
  if (!pathname || under("/admin", "/debug", "/design")) return null;
  return "/";
}

type Props = {
  /** 今日のお題にまだ投稿していないとき、「撮る」に合図の印を付ける */
  cue?: boolean;
};

/** 画面下に浮かぶタブバー */
export function TabBar(props: Props) {
  return <TabBarView {...props} pathname={usePathname() ?? ""} />;
}

export function TabBarView({ cue = false, pathname }: Props & { pathname: string }) {
  const current = tabOf(pathname);
  return (
    <nav
      aria-label="メインメニュー"
      className="pointer-events-none fixed inset-x-0 bottom-0 z-40 flex justify-center px-2.5"
      style={{ paddingBottom: "var(--tabbar-gap)" }}
    >
      <ul
        className="pointer-events-auto flex w-full max-w-[420px] items-stretch rounded-full border-[6px] border-beige bg-white/85 px-3 shadow-[0_8px_24px_rgba(64,46,46,.12)] backdrop-blur-xl backdrop-saturate-150"
        style={{ height: "var(--tabbar-h)" }}
      >
        {ITEMS.map(({ href, label, icon: Icon }) => {
          const active = href === current;
          const notice = href === "/camera" && cue && !active;
          return (
            <li key={href} className="flex flex-1">
              <Link
                href={href}
                aria-label={notice ? `${label}（今日のお題にまだ投稿していません）` : label}
                aria-current={pathname === href ? "page" : active ? "true" : undefined}
                onClick={(e) => {
                  // 開いているタブをもう一度押したら、いちばん上に戻る
                  if (pathname !== href) return;
                  e.preventDefault();
                  window.scrollTo({ top: 0, behavior: "smooth" });
                }}
                className={clsx(
                  "relative flex flex-1 items-center justify-center rounded-full transition-[color,transform] active:scale-95",
                  active ? "text-accent" : "text-beige",
                )}
              >
                <Icon size={46} />
                {notice && (
                  <span
                    className="absolute top-1/2 left-1/2 h-3 w-3 translate-x-[14px] -translate-y-[24px] rounded-full bg-cue ring-[3px] ring-white"
                    data-testid="camera-cue"
                  />
                )}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

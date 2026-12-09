import Link from "next/link";
import type { ReactNode } from "react";
import { Logo } from "./logo";

/** 画面上部の帯（左にロゴ、右に検索・お知らせなど） */
export function Header({ right }: { right?: ReactNode }) {
  return (
    <header
      className="sticky top-0 z-40 bg-accent text-bg shadow-[0_2px_14px_rgba(15,118,110,.22)]"
      style={{ height: "var(--header-h)", paddingTop: "var(--safe-top)" }}
    >
      <div className="mx-auto flex h-full max-w-2xl items-center justify-between gap-2 pr-2 pl-[17px]">
        <Link href="/" aria-label="FRAME ホーム" className="py-3 focus-visible:outline-bg">
          <Logo aria-hidden="true" className="w-[clamp(112px,39vw,158px)]" />
        </Link>
        <div className="flex items-center">{right}</div>
      </div>
    </header>
  );
}

/** 帯の右側に並べるアイコンのリンク */
export function HeaderLink({ href, label, children, testId }: { href: string; label: string; children: ReactNode; testId?: string }) {
  return (
    <Link
      href={href}
      aria-label={label}
      className="relative flex h-11 w-10 items-center justify-center rounded-full transition-opacity focus-visible:outline-bg active:opacity-60"
      data-testid={testId}
    >
      {children}
    </Link>
  );
}

import type { ReactNode } from "react";
import { Logo } from "./logo";

/** ログイン前の画面の枠（ティールの面に大きなロゴを置き、白いカードを重ねる） */
export function BrandHero({ children }: { children: ReactNode }) {
  return (
    <main style={{ paddingBottom: "calc(var(--safe-bottom) + 32px)" }}>
      <div
        className="flex flex-col items-center gap-6 bg-accent px-5 pb-[104px] text-center text-bg"
        style={{ paddingTop: "calc(var(--safe-top) + clamp(36px, 9svh, 92px))" }}
      >
        <Logo className="w-[min(64vw,272px)]" />
        <p className="font-display text-[15px] leading-loose font-bold">
          毎朝5時、ひとつのお題が届く。
          <br />
          日常のなかの芸術を、一枚のフレームに。
        </p>
      </div>
      <div className="mx-auto -mt-[68px] w-full max-w-md px-[21px]">{children}</div>
    </main>
  );
}

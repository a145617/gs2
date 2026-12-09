import type { ReactNode } from "react";
import clsx from "clsx";

/** 見出しと、その内容を書いた白い札を1行に並べる（例: 今日のお題［空］）。札の中は中央揃え */
export function Plate({ label, size = "md", testId, children }: { label: string; size?: "md" | "lg"; testId?: string; children: ReactNode }) {
  return (
    <div className="flex items-center gap-3.5 pl-1.5">
      <span className="title shrink-0">{label}</span>
      <span
        className={clsx(
          "font-display neu-inset neu-sm flex min-w-0 flex-1 items-center justify-center gap-2 rounded-[3px] px-3 text-center leading-tight font-bold break-words text-ink",
          size === "lg" ? "min-h-11 py-1 text-[22px]" : "min-h-[33px] py-0.5 text-[17px]",
        )}
        data-testid={testId}
      >
        {children}
      </span>
    </div>
  );
}

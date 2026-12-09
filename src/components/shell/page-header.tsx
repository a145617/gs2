"use client";

import { useRouter } from "next/navigation";
import { ChevronLeft } from "lucide-react";
import type { ReactNode } from "react";

/** 画面の見出し（左に戻るボタン、中央に題） */
export function PageHeader({
  title,
  subtitle,
  back = true,
  onBack,
  backLabel = "戻る",
  right,
}: {
  title: ReactNode;
  subtitle?: ReactNode;
  /** 戻るボタンを出すか。文字列なら、前の画面ではなくその画面へ移る */
  back?: boolean | string;
  /** 戻るボタンを押したときの動きを変える（同じ画面の中で前の手順に戻るときなど） */
  onBack?: () => void;
  backLabel?: string;
  right?: ReactNode;
}) {
  const router = useRouter();
  function goBack() {
    if (onBack) onBack();
    else if (typeof back === "string") router.push(back);
    else if (window.history.length > 1) router.back();
    else router.push("/");
  }
  return (
    <div className="grid min-h-11 grid-cols-[minmax(min-content,1fr)_minmax(0,auto)_minmax(min-content,1fr)] items-center gap-1">
      <div className="flex">
        {back && (
          <button
            type="button"
            aria-label={backLabel}
            onClick={goBack}
            className="-ml-2 flex h-11 w-11 items-center justify-center rounded-full text-ink transition-opacity active:opacity-50"
          >
            <ChevronLeft size={28} strokeWidth={2.4} />
          </button>
        )}
      </div>
      <div className="min-w-0 text-center">
        <h1 className="title truncate">{title}</h1>
        {subtitle && <p className="line-clamp-2 text-xs leading-snug text-balance text-ink-3">{subtitle}</p>}
      </div>
      <div className="flex items-center justify-end gap-2">{right}</div>
    </div>
  );
}

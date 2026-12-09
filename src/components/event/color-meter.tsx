"use client";

import { useEffect, useState } from "react";
import { Check } from "lucide-react";
import { colorCoverage } from "@/lib/color";

/** 撮影枠に見えている範囲（映像は枠いっぱいに拡大され、はみ出した部分は見えない） */
function visiblePart(v: HTMLVideoElement): [x: number, y: number, w: number, h: number] {
  const scale = Math.max(v.clientWidth / v.videoWidth, v.clientHeight / v.videoHeight);
  const w = v.clientWidth / scale;
  const h = v.clientHeight / scale;
  return [(v.videoWidth - w) / 2, (v.videoHeight - h) / 2, w, h];
}

/** 撮影枠に重ねて、担当の色が画面の何%を占めているかをその場で表示する */
export function ColorMeter({
  video,
  hex,
  name,
  threshold,
  deltaE,
}: {
  video: HTMLVideoElement | null;
  hex: string;
  name: string;
  threshold: number;
  deltaE: number;
}) {
  const [ratio, setRatio] = useState(0);
  useEffect(() => {
    if (!video) return;
    const canvas = document.createElement("canvas");
    canvas.width = 36;
    canvas.height = 48;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) return;
    const id = window.setInterval(() => {
      if (video.readyState < 2 || !video.clientWidth) return;
      ctx.drawImage(video, ...visiblePart(video), 0, 0, canvas.width, canvas.height);
      const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
      setRatio(colorCoverage(data, 4, hex, deltaE));
    }, 400);
    return () => window.clearInterval(id);
  }, [video, hex, deltaE]);

  const ok = ratio >= threshold;
  const pct = Math.round(ratio * 100);
  const goal = Math.round(threshold * 100);
  return (
    <div className="glass-dark pointer-events-none absolute inset-x-2.5 bottom-[124px] flex items-center gap-3 rounded-full py-2 pr-2.5 pl-3" data-testid="color-meter">
      <span className="h-7 w-7 shrink-0 rounded-full ring-2 ring-white/80" style={{ background: hex }} />
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline justify-between gap-2 text-xs">
          <span className="truncate">「{name}」が画面の</span>
          <span className="font-bold tabular-nums" data-testid="color-meter-value">
            {pct}%
          </span>
        </div>
        {/* 目盛りは、必要な割合の位置 */}
        <div className="relative mt-1 h-1.5 rounded-full bg-white/30">
          <div className="h-full rounded-full bg-white transition-[width]" style={{ width: `${Math.min(100, pct)}%` }} />
          <span className="absolute -top-0.5 h-2.5 w-0.5 rounded-full bg-cue" style={{ left: `${goal}%` }} />
        </div>
      </div>
      <span
        className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[11px] font-bold tabular-nums ${ok ? "bg-accent" : "bg-white/20"}`}
        aria-label={ok ? "この色が十分に写っています" : `あと${Math.max(1, goal - pct)}%`}
      >
        {ok ? <Check size={18} strokeWidth={3} /> : `${goal}%`}
      </span>
    </div>
  );
}

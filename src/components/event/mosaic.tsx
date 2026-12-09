"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { MouseEvent as ReactMouseEvent, PointerEvent as ReactPointerEvent } from "react";
import { Maximize2, Minus, Plus } from "lucide-react";
import { CELL_ASPECT } from "@/lib/pixel-art";
import type { EventCellDTO, EventDTO } from "@/lib/types";

/** まだ埋まっていないマスの色（globals.css の --blank と同じ） */
const BLANK = "#d9d9d9";
/** マスのすき間（マスの幅・高さに対する割合） */
const GAP_X = 0.05;
const GAP_Y = 0.063;
/** これより細かい絵は、つまんで拡大できるようにする */
const ZOOM_FROM = 13;
const MAX_ZOOM = 8;

type View = { scale: number; x: number; y: number };
const WHOLE: View = { scale: 1, x: 0, y: 0 };

/** 台紙の上の i 番目のマスの範囲（端数のにじみが出ないように整数にそろえる） */
function span(i: number, count: number, length: number, gapRatio: number): [number, number] {
  const gap = (length / count) * gapRatio;
  const size = (length - gap * (count - 1)) / count;
  const from = Math.round(i * (size + gap));
  return [from, Math.max(1, Math.round(i * (size + gap) + size) - from)];
}

/**
 * モザイクアート（台紙に縦長のマスを並べた絵）。下の帯に、絵の題と進み具合を出す。
 * 埋まったマスは写真（担当の色に染めて表示）、まだのマスは灰色にし、自分の担当のマスには色の点を付ける。
 */
export function Mosaic({
  event,
  cells,
  myColor,
  onOpen,
}: {
  event: EventDTO;
  cells: EventCellDTO[];
  /** 閲覧者の担当の色の番号 */
  myColor?: number | null;
  /** 埋まっているマスを押したとき */
  onOpen: (postId: string) => void;
}) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [view, setView] = useState(WHOLE);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const gesture = useRef({ distance: 0, scale: 1, moved: false });
  const tiles = useRef(new Map<string, HTMLImageElement>());
  const [loaded, setLoaded] = useState(0);

  const { gridW, gridH } = event;
  const zoomable = gridW >= ZOOM_FROM;
  const finished = !!event.completedAt;
  const colors = useMemo(() => event.palette.map((p) => p.hex), [event.palette]);

  // マスの写真（小さな画像）を読み込む
  useEffect(() => {
    let pending = 0;
    for (const { tile } of cells) {
      if (!tile || tiles.current.has(tile)) continue;
      const img = new Image();
      pending++;
      img.onload = img.onerror = () => {
        pending--;
        if (pending % 20 === 0) setLoaded((n) => n + 1);
      };
      img.src = tile;
      tiles.current.set(tile, img);
    }
  }, [cells]);

  // 描画
  useEffect(() => {
    const canvas = canvasRef.current;
    const wrap = wrapRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !wrap || !ctx) return;
    const draw = () => {
      const resolution = Math.min(window.devicePixelRatio || 1, 3) * (zoomable ? 2 : 1);
      const w = Math.round(wrap.clientWidth * resolution);
      const h = Math.round(wrap.clientHeight * resolution);
      if (!w || !h) return;
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
      ctx.clearRect(0, 0, w, h);
      ctx.imageSmoothingQuality = "high";
      for (const c of cells) {
        const [x, cw] = span(c.i % gridW, gridW, w, GAP_X);
        const [y, ch] = span(Math.floor(c.i / gridW), gridH, h, GAP_Y);
        const hex = colors[c.c] ?? BLANK;
        const img = c.tile ? tiles.current.get(c.tile) : undefined;
        if (img?.complete && img.naturalWidth > 0) {
          // マスの縦横比に合わせて、中央を切り抜く
          const s = Math.min(img.naturalWidth / cw, img.naturalHeight / ch);
          ctx.drawImage(img, (img.naturalWidth - cw * s) / 2, (img.naturalHeight - ch * s) / 2, cw * s, ch * s, x, y, cw, ch);
          // 写真の明るさを残したまま、担当の色に染める
          ctx.globalCompositeOperation = "color";
          ctx.globalAlpha = 0.72;
          ctx.fillStyle = hex;
          ctx.fillRect(x, y, cw, ch);
          ctx.globalCompositeOperation = "source-over";
          ctx.globalAlpha = 1;
          continue;
        }
        // 写真を読み込み中、または完成したあとで写真が消されたマスは、担当の色で塗る
        const filled = !!c.postId || finished;
        ctx.fillStyle = filled ? hex : BLANK;
        ctx.fillRect(x, y, cw, ch);
        if (!filled && c.c === myColor) {
          ctx.fillStyle = hex;
          ctx.beginPath();
          ctx.arc(x + cw / 2, y + ch / 2, Math.max(1, cw * 0.13), 0, Math.PI * 2);
          ctx.fill();
        }
      }
    };
    draw();
    const ro = new ResizeObserver(draw);
    ro.observe(wrap);
    return () => ro.disconnect();
  }, [cells, colors, gridW, gridH, zoomable, finished, myColor, loaded]);

  function clampView(v: View): View {
    const wrap = wrapRef.current;
    const scale = Math.min(MAX_ZOOM, Math.max(1, v.scale));
    const maxX = ((scale - 1) * (wrap?.clientWidth ?? 0)) / 2;
    const maxY = ((scale - 1) * (wrap?.clientHeight ?? 0)) / 2;
    return { scale, x: Math.min(maxX, Math.max(-maxX, v.x)), y: Math.min(maxY, Math.max(-maxY, v.y)) };
  }
  const zoom = (factor: number) => setView((v) => clampView({ ...v, scale: v.scale * factor }));

  function pinchDistance() {
    const [a, b] = [...pointers.current.values()];
    return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0;
  }

  function onPointerDown(e: ReactPointerEvent<HTMLDivElement>) {
    e.currentTarget.setPointerCapture(e.pointerId);
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    gesture.current = { distance: pinchDistance(), scale: view.scale, moved: false };
  }

  function onPointerMove(e: ReactPointerEvent<HTMLDivElement>) {
    const last = pointers.current.get(e.pointerId);
    if (!last) return;
    const g = gesture.current;
    const dx = e.clientX - last.x;
    const dy = e.clientY - last.y;
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (g.distance > 0) {
      g.moved = true;
      setView((v) => clampView({ ...v, scale: (g.scale * pinchDistance()) / g.distance }));
      return;
    }
    if (Math.abs(dx) + Math.abs(dy) > 2) g.moved = true;
    if (view.scale > 1) setView((v) => clampView({ ...v, x: v.x + dx, y: v.y + dy }));
  }

  function onPointerEnd(e: ReactPointerEvent<HTMLDivElement>) {
    pointers.current.delete(e.pointerId);
    if (pointers.current.size === 0) gesture.current.distance = 0;
  }

  function onClick(e: ReactMouseEvent) {
    const canvas = canvasRef.current;
    if (!canvas || gesture.current.moved) return;
    const rect = canvas.getBoundingClientRect();
    const col = Math.floor(((e.clientX - rect.left) / rect.width) * gridW);
    const row = Math.floor(((e.clientY - rect.top) / rect.height) * gridH);
    if (col < 0 || row < 0 || col >= gridW || row >= gridH) return;
    const postId = cells.find((c) => c.i === row * gridW + col)?.postId;
    if (postId) onOpen(postId);
  }

  return (
    <div className="rounded-[5px] bg-mat px-[5px] pt-[5px] shadow-[0_6px_18px_rgba(64,46,46,.14)]">
      <div
        ref={wrapRef}
        className="relative overflow-hidden"
        style={{ aspectRatio: String((gridW * CELL_ASPECT) / gridH), touchAction: !zoomable ? "auto" : view.scale > 1 ? "none" : "pan-y" }}
        onClick={onClick}
        {...(zoomable && {
          onPointerDown,
          onPointerMove,
          onPointerUp: onPointerEnd,
          onPointerCancel: onPointerEnd,
        })}
        data-testid="mosaic"
        role="img"
        aria-label={`モザイクアート「${event.title}」（${event.totalCells}マスのうち${event.filledCells}マスが埋まっています）`}
      >
        <canvas
          ref={canvasRef}
          className="absolute inset-0 h-full w-full origin-center"
          style={{ transform: view === WHOLE ? undefined : `translate(${view.x}px, ${view.y}px) scale(${view.scale})` }}
        />
        {zoomable && (
          <div className="absolute right-2 bottom-2 flex gap-1.5" onClick={(e) => e.stopPropagation()} onPointerDown={(e) => e.stopPropagation()}>
            <ZoomButton label="拡大" onClick={() => zoom(1.6)}>
              <Plus size={17} />
            </ZoomButton>
            <ZoomButton label="縮小" onClick={() => zoom(1 / 1.6)}>
              <Minus size={17} />
            </ZoomButton>
            <ZoomButton label="全体を表示" onClick={() => setView(WHOLE)}>
              <Maximize2 size={15} />
            </ZoomButton>
          </div>
        )}
      </div>
      <div className="flex min-h-[47px] items-center justify-between gap-3 px-2 py-1.5 text-ink">
        <span className="font-display min-w-0 truncate text-[15px] font-bold">{event.title}</span>
        <span className="shrink-0 text-xs font-medium">
          <span className="font-display text-[15px] font-bold tabular-nums" data-testid="event-progress">
            {event.filledCells} / {event.totalCells}
          </span>{" "}
          マス
        </span>
      </div>
    </div>
  );
}

function ZoomButton({ label, onClick, children }: { label: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" aria-label={label} onClick={onClick} className="glass-dark flex h-9 w-9 items-center justify-center rounded-full">
      {children}
    </button>
  );
}

/** 読み込み中のモザイクアート（マスがすべて空いた台紙） */
export function MosaicSkeleton() {
  return (
    <div className="rounded-[5px] bg-mat px-[5px] pt-[5px]" aria-hidden="true">
      <div className="grid grid-cols-6 gap-x-[3px] gap-y-[5px]" style={{ aspectRatio: String(CELL_ASPECT) }}>
        {Array.from({ length: 36 }, (_, i) => (
          <span key={i} className="bg-blank" />
        ))}
      </div>
      <div className="h-[47px]" />
    </div>
  );
}

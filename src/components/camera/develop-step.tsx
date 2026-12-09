"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { RotateCw, Undo2 } from "lucide-react";
import { PageHeader } from "@/components/shell/page-header";
import { Button, IconButton } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Segmented } from "@/components/ui/segmented";
import { PageSpinner } from "@/components/ui/spinner";
import { useToast } from "@/components/ui/toast";
import {
  computeOutput,
  DEFAULT_ADJUSTMENTS,
  Developer,
  exportDeveloped,
  exportPlain,
  loadBitmap,
  type Adjustments,
  type DevelopSource,
  type Geometry,
} from "@/lib/client/develop";
import { CAPTURE_MODE_LABEL, formatPhotoMeta } from "@/lib/photo-meta";
import type { Captured, Viewfinder } from "./capture-step";

export type Developed = { blob: Blob; width: number; height: number };

type Tab = "light" | "color" | "effect" | "crop";

const SLIDERS: Record<Exclude<Tab, "crop">, { key: keyof Adjustments; label: string; min: number; max: number; step: number }[]> = {
  light: [
    { key: "exposure", label: "露出", min: -3, max: 3, step: 0.05 },
    { key: "contrast", label: "コントラスト", min: -1, max: 1, step: 0.02 },
    { key: "highlights", label: "ハイライト", min: -1, max: 1, step: 0.02 },
    { key: "shadows", label: "シャドウ", min: -1, max: 1, step: 0.02 },
  ],
  color: [
    { key: "temperature", label: "色温度", min: -1, max: 1, step: 0.02 },
    { key: "tint", label: "色かぶり", min: -1, max: 1, step: 0.02 },
    { key: "saturation", label: "彩度", min: -1, max: 1, step: 0.02 },
  ],
  effect: [{ key: "vignette", label: "周辺減光", min: 0, max: 1, step: 0.02 }],
};

/** 切り抜き方。view は撮影画面で見えていた範囲、full は撮った写真の全体、数値は縦横比 */
type Crop = "view" | "full" | number;

const CROPS: { label: string; value: Crop }[] = [
  { label: "画面のとおり", value: "view" },
  { label: "写真の全体", value: "full" },
  { label: "1:1", value: 1 },
  { label: "4:5", value: 4 / 5 },
  { label: "3:4", value: 3 / 4 },
  { label: "3:2", value: 3 / 2 },
  { label: "16:9", value: 16 / 9 },
];

/** 撮影画面で見えていた範囲の縦横比（端末を横に構えて撮ると、写真は映像と縦横が入れ替わる） */
function viewAspect(v: Viewfinder, photo: { width: number; height: number }) {
  const turned = v.videoWidth > v.videoHeight !== photo.width > photo.height;
  return turned ? v.height / v.width : v.width / v.height;
}

function formatValue(key: keyof Adjustments, v: number) {
  if (key === "exposure") return `${v > 0 ? "+" : ""}${v.toFixed(2)} EV`;
  return `${v > 0 ? "+" : ""}${Math.round(v * 100)}`;
}

/** 現像画面（RAW・撮影した写真の露出や色を調整する） */
export function DevelopStep({
  captured,
  onBack,
  onDone,
}: {
  captured: Captured;
  onBack: () => void;
  onDone: (d: Developed) => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const devRef = useRef<Developer | null>(null);
  const [source, setSource] = useState<DevelopSource | null>(null);
  const [supported] = useState(() => Developer.isSupported());
  const [adj, setAdj] = useState<Adjustments>(DEFAULT_ADJUSTMENTS);
  const [rotation, setRotation] = useState<Geometry["rotation"]>(0);
  const [crop, setCrop] = useState<Crop>(captured.view ? "view" : "full");
  const [tab, setTab] = useState<Tab>("light");
  const [compare, setCompare] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const toast = useToast();

  // 現像の元になる画像を用意する
  useEffect(() => {
    let cancelled = false;
    let bitmap: ImageBitmap | null = null;
    (async () => {
      try {
        if (captured.raw?.kind === "linear") {
          const r = captured.raw;
          if (!cancelled) setSource({ kind: "linear", data: r.data, width: r.width, height: r.height });
          return;
        }
        const blob = captured.blob ?? (captured.raw?.kind === "jpeg" ? captured.raw.blob : null);
        if (!blob) throw new Error("画像がありません");
        bitmap = await loadBitmap(blob, 4096);
        if (!cancelled) setSource({ kind: "bitmap", image: bitmap, width: bitmap.width, height: bitmap.height });
      } catch {
        if (!cancelled) setLoadError("この画像は読み込めませんでした（HEICなどの場合はJPEGで保存してからお試しください）");
      }
    })();
    return () => {
      cancelled = true;
      bitmap?.close();
      // ほかの画面へ移って戻ってきたときは、ここからやり直す（閉じた画像や解放した WebGL を使わないように）
      setSource(null);
    };
  }, [captured]);

  // WebGL の準備
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !source || !supported) return;
    try {
      const dev = new Developer(canvas);
      dev.setSource(source);
      devRef.current = dev;
      return () => {
        dev.destroy();
        devRef.current = null;
      };
    } catch {
      const id = window.setTimeout(() => setLoadError("この端末では現像機能を使えません"), 0);
      return () => window.clearTimeout(id);
    }
  }, [source, supported]);

  const geo = useMemo<Geometry>(() => {
    if (crop === "full" || !source) return { rotation, aspect: null };
    if (crop !== "view" || !captured.view) return { rotation, aspect: crop === "view" ? null : crop };
    const aspect = viewAspect(captured.view, source);
    return { rotation, aspect: rotation % 2 === 1 ? 1 / aspect : aspect };
  }, [crop, rotation, source, captured.view]);

  const preview = useMemo(() => {
    if (!source) return null;
    const dpr = typeof window === "undefined" ? 1 : Math.min(window.devicePixelRatio || 1, 2);
    return computeOutput(source, geo, Math.round(560 * dpr));
  }, [source, geo]);

  // 調整のたびに描き直す
  useEffect(() => {
    const dev = devRef.current;
    if (!dev || !preview) return;
    const id = requestAnimationFrame(() => dev.draw(compare ? DEFAULT_ADJUSTMENTS : adj, geo, preview.width, preview.height));
    return () => cancelAnimationFrame(id);
  }, [adj, geo, preview, compare, source]);

  async function finish() {
    if (!source) return;
    setExporting(true);
    try {
      const out =
        supported
          ? await exportDeveloped(source, adj, geo)
          : await exportPlain((source as Extract<DevelopSource, { kind: "bitmap" }>).image as ImageBitmap);
      onDone(out);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "書き出しに失敗しました");
    } finally {
      setExporting(false);
    }
  }

  const metaLine = formatPhotoMeta({ mode: captured.mode, ...captured.meta });

  if (loadError) {
    return (
      <div className="flex flex-col gap-3">
        <PageHeader title="現像" onBack={onBack} backLabel="撮り直す" />
        <p className="neu p-5 text-sm leading-relaxed text-danger">{loadError}</p>
        <Button className="mt-2 self-center" onClick={onBack}>
          撮り直す
        </Button>
      </div>
    );
  }
  if (!source) return <PageSpinner label="写真を準備しています…" />;

  return (
    <div className="flex flex-col gap-3">
      <PageHeader
        title={captured.mode === "raw" ? "RAW現像" : "現像"}
        onBack={onBack}
        backLabel="撮り直す"
        right={
          <IconButton label="調整をリセット" variant="ghost" size={44} className="-mr-2" onClick={() => setAdj(DEFAULT_ADJUSTMENTS)}>
            <Undo2 size={22} />
          </IconButton>
        }
      />

      <figure className="neu p-2 pb-3">
        <div
          className="flex items-center justify-center bg-bg select-none"
          onPointerDown={() => setCompare(true)}
          onPointerUp={() => setCompare(false)}
          onPointerLeave={() => setCompare(false)}
          onPointerCancel={() => setCompare(false)}
        >
          {supported ? (
            <canvas
              ref={canvasRef}
              data-testid="develop-canvas"
              className="max-h-[50svh] max-w-full"
              style={{ aspectRatio: preview ? `${preview.width} / ${preview.height}` : undefined }}
              aria-label="現像のプレビュー（押している間は調整前を表示）"
            />
          ) : (
            <p className="p-6 text-sm text-ink-2">この端末では現像の調整ができません。このまま次へ進めます。</p>
          )}
        </div>
        <figcaption className="mt-2.5 flex flex-col gap-0.5 px-1.5 text-center text-xs text-ink-3">
          <span className="text-ink-2">
            {CAPTURE_MODE_LABEL[captured.mode]}
            {metaLine.length > 0 && ` ・ ${metaLine.join(" ・ ")}`}
            {captured.meta.rawPreview && " ・ 埋め込みプレビューから現像"}
          </span>
          {supported && <span>写真を押している間は、調整する前の状態を表示します</span>}
        </figcaption>
      </figure>

      {supported && (
        <Card className="flex flex-col gap-4 p-4">
          <Segmented<Tab>
            ariaLabel="調整の種類"
            value={tab}
            onChange={setTab}
            options={[
              { value: "light", label: "光" },
              { value: "color", label: "色" },
              { value: "effect", label: "効果" },
              { value: "crop", label: "切り抜き" },
            ]}
          />
          {tab === "crop" ? (
            <div className="flex flex-col gap-3">
              <div className="flex flex-wrap gap-2">
                {CROPS.filter((c) => c.value !== "view" || captured.view).map((c) => (
                  <Button key={c.label} size="sm" variant={crop === c.value ? "accent" : "neu"} aria-pressed={crop === c.value} onClick={() => setCrop(c.value)}>
                    {c.label}
                  </Button>
                ))}
              </div>
              <Button size="sm" className="self-start" icon={<RotateCw size={16} />} onClick={() => setRotation((r) => ((r + 1) % 4) as Geometry["rotation"])}>
                90°回転
              </Button>
            </div>
          ) : (
            <div className="flex flex-col gap-3">
              {SLIDERS[tab].map((s) => (
                <label key={s.key} className="flex flex-col gap-1">
                  <span className="flex items-baseline justify-between px-1 text-[13px] font-bold text-ink-2">
                    {s.label}
                    <button
                      type="button"
                      className="font-normal text-ink-3 tabular-nums"
                      onClick={() => setAdj((a) => ({ ...a, [s.key]: DEFAULT_ADJUSTMENTS[s.key] }))}
                      aria-label={`${s.label}を元に戻す`}
                    >
                      {formatValue(s.key, adj[s.key])}
                    </button>
                  </span>
                  <input
                    type="range"
                    className="neu-range"
                    min={s.min}
                    max={s.max}
                    step={s.step}
                    value={adj[s.key]}
                    aria-label={s.label}
                    onChange={(e) => setAdj((a) => ({ ...a, [s.key]: Number(e.target.value) }))}
                  />
                </label>
              ))}
            </div>
          )}
        </Card>
      )}

      <Button variant="accent" size="lg" className="mt-2" loading={exporting} onClick={finish} data-testid="develop-next">
        次へ
      </Button>
    </div>
  );
}

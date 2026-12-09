"use client";

import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import type { ReactNode, RefObject } from "react";
import clsx from "clsx";
import { Camera, Check, ChevronDown, FileImage, ImagePlus, ImageUp, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { CameraIcon, FlashIcon, FlipIcon } from "@/components/ui/icons";
import { Sheet } from "@/components/ui/sheet";
import { Spinner } from "@/components/ui/spinner";
import { useToast } from "@/components/ui/toast";
import {
  applySettings,
  capturePhoto,
  describeCameraError,
  detectCapabilities,
  isoOptions,
  openCamera,
  shutterOptions,
  type CameraCapabilities,
  type CameraError,
} from "@/lib/client/camera";
import { readPhotoMeta } from "@/lib/client/exif";
import { decodeRaw, isRawFile, RAW_EXTENSIONS, type RawResult } from "@/lib/client/raw";
import { formatShutter, type CaptureMode, type PhotoMeta } from "@/lib/photo-meta";

/** 撮影画面で見えていた範囲の大きさと、カメラの映像の大きさ */
export type Viewfinder = { width: number; height: number; videoWidth: number; videoHeight: number };

export type Captured = {
  blob: Blob | null;
  mode: CaptureMode;
  meta: Partial<PhotoMeta>;
  raw?: RawResult;
  /** この画面のカメラで撮ったとき */
  view?: Viewfinder;
};

/** カメラの起動元を差し替えられるようにする（デバッグ用の疑似カメラなど） */
export type StreamFactory = (facing: "environment" | "user") => Promise<MediaStream>;

type Props = {
  /** 映像の上に出す、お題や担当の色 */
  header?: ReactNode;
  /** 映像に重ねる表示（モザイクアートの色メーターなど）。video 要素を受け取る */
  overlay?: (video: HTMLVideoElement | null) => ReactNode;
  onCaptured: (c: Captured) => void;
  streamFactory?: StreamFactory;
  /** 疑似的な手動設定の対応状況（デバッグ用） */
  capabilityOverride?: (caps: CameraCapabilities) => CameraCapabilities;
};

/** 端末が選べる値の中から、希望にいちばん近いもの */
function nearest(values: number[], want: number): number {
  return values.reduce((a, b) => (Math.abs(Math.log(b / want)) < Math.abs(Math.log(a / want)) ? b : a), values[0] ?? want);
}

// ------------------------------------------------------------------ 撮影の設定（映像の上の帯）

function StatusRow({ label, ok, status, detail }: { label: string; ok: boolean; status?: string; detail?: string }) {
  return (
    <li className="flex items-start gap-2.5">
      <span
        className={clsx("mt-0.5 flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-full", ok ? "bg-accent" : "bg-white/25")}
        aria-hidden="true"
      >
        {ok ? <Check size={12} strokeWidth={3} /> : <X size={11} strokeWidth={3} />}
      </span>
      <span className="min-w-0 text-xs leading-relaxed text-white/80">
        <span className="block text-[13px] font-bold text-white">{label}</span>
        <span className="block">{status ?? (ok ? "手動で設定できます" : "この端末・ブラウザでは自動")}</span>
        {detail && <span className="block">{detail}</span>}
      </span>
    </li>
  );
}

/**
 * 手動設定の対応状況。
 * 仕様: 一部または全部が不可能な機種・ブラウザでは可能なものだけを有効にし、そのことを撮影画面で表示する。
 */
function CapabilityList({ caps }: { caps: CameraCapabilities }) {
  return (
    <ul aria-label="手動設定の対応状況" className="flex flex-col gap-2.5" data-testid="capability-panel">
      <StatusRow
        label="シャッタースピード"
        ok={!!caps.shutter}
        detail={caps.shutter ? `${formatShutter(caps.shutter.min / 10000)} 〜 ${formatShutter(caps.shutter.max / 10000)}` : undefined}
      />
      <StatusRow
        label="ISO感度"
        ok={!!caps.iso}
        detail={caps.iso ? `ISO ${caps.iso.min} 〜 ${caps.iso.max}` : undefined}
      />
      <StatusRow
        label="絞り（F値）"
        ok={false}
        detail="ブラウザから絞りを変える方法がなく、多くのスマホのレンズは絞りが固定です。"
      />
      <StatusRow
        label="RAW"
        ok={false}
        status="ブラウザでは撮れません"
        detail="カメラアプリなどで撮ったRAWを、右上のボタンから取り込んで現像できます。"
      />
    </ul>
  );
}

function StopPicker({
  label,
  values,
  value,
  onChange,
  format,
}: {
  label: string;
  values: number[];
  value: number;
  onChange: (v: number) => void;
  format: (v: number) => string;
}) {
  return (
    <label className="flex flex-col">
      <span className="flex items-baseline justify-between text-xs font-bold">
        {label}
        <span className="font-display text-[17px] tabular-nums">{format(value)}</span>
      </span>
      <input
        type="range"
        className="neu-range"
        min={0}
        max={values.length - 1}
        step={1}
        value={values.indexOf(value)}
        aria-valuetext={format(value)}
        onChange={(e) => onChange(values[Number(e.target.value)])}
      />
    </label>
  );
}

function StripCell({ label, value, on }: { label: string; value: string; on: boolean }) {
  return (
    <span className="flex min-w-0 flex-1 flex-col items-center leading-tight tracking-[-0.03em] whitespace-nowrap">
      <span className="text-[10px] text-white/75">{label}</span>
      <span className={clsx("max-w-full truncate text-xs tabular-nums", on ? "font-bold" : "text-white/75")}>{value}</span>
    </span>
  );
}

type Exposure = {
  manual: boolean;
  setManual: (v: boolean) => void;
  shutter: number;
  setShutter: (v: number) => void;
  iso: number;
  setIso: (v: number) => void;
};

/** いまの設定をいつも出しておく帯。押すと開き、映像を見ながら露出を変えられる */
function ExposureStrip({ caps, cameraOn, exposure: e }: { caps: CameraCapabilities; cameraOn: boolean; exposure: Exposure }) {
  const [open, setOpen] = useState(false);
  const panelId = useId();
  const adjustable = !!caps.shutter || !!caps.iso;
  return (
    <div className="glass-dark pointer-events-auto flex max-h-full min-w-0 flex-1 flex-col overflow-hidden rounded-[24px]">
      <button
        type="button"
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        aria-controls={panelId}
        className="flex h-12 shrink-0 items-center gap-0.5 pr-2 pl-2.5"
        data-testid="exposure-strip"
      >
        <span className="sr-only">撮影の設定</span>
        <StripCell label="シャッター" value={!caps.shutter ? "自動のみ" : e.manual ? formatShutter(e.shutter) : "オート"} on={!!caps.shutter} />
        <StripCell label="ISO" value={!caps.iso ? "自動のみ" : e.manual ? String(e.iso) : "オート"} on={!!caps.iso} />
        <StripCell label="絞り" value="自動のみ" on={false} />
        <StripCell label="RAW" value="取り込み" on={false} />
        <ChevronDown size={16} className={clsx("shrink-0 transition-transform", open && "rotate-180")} />
      </button>
      {cameraOn && !adjustable && (
        <p className="shrink-0 px-4 pb-2.5 text-center text-[11px] leading-snug" role="status">
          この端末・ブラウザは手動設定に対応していないため、通常の撮影（オート）になります
        </p>
      )}
      {open && (
        <div id={panelId} className="flex min-h-0 flex-col gap-3 overflow-y-auto overscroll-contain border-t border-white/20 px-4 pt-3 pb-4">
          {cameraOn && adjustable && (
            <div className="flex shrink-0 rounded-full bg-white/20 p-1" role="radiogroup" aria-label="露出の決め方">
              {[false, true].map((v) => (
                <button
                  key={String(v)}
                  type="button"
                  role="radio"
                  aria-checked={e.manual === v}
                  onClick={() => e.setManual(v)}
                  className={clsx("h-9 flex-1 rounded-full text-[13px] font-bold", e.manual === v && "bg-accent")}
                >
                  {v ? "マニュアル" : "オート"}
                </button>
              ))}
            </div>
          )}
          {cameraOn && e.manual ? (
            <>
              {caps.shutter && (
                <StopPicker label="シャッタースピード" values={shutterOptions(caps.shutter)} value={e.shutter} onChange={e.setShutter} format={formatShutter} />
              )}
              {caps.iso && <StopPicker label="ISO感度" values={isoOptions(caps.iso)} value={e.iso} onChange={e.setIso} format={(v) => `ISO ${v}`} />}
              <p className="text-[11px] text-white/80">絞りは、この端末・ブラウザでは変えられません</p>
            </>
          ) : (
            <CapabilityList caps={caps} />
          )}
        </div>
      )}
    </div>
  );
}

// ------------------------------------------------------------------ 撮影画面

/** 撮影（お題の札と、画面いっぱいの撮影枠） */
export function CaptureStep({ header, overlay, onCaptured, streamFactory, capabilityOverride }: Props) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [videoEl, setVideoEl] = useState<HTMLVideoElement | null>(null);
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [error, setError] = useState<CameraError | null>(null);
  const [facing, setFacing] = useState<"environment" | "user">("environment");
  const [capsVersion, setCapsVersion] = useState(0);
  const [manual, setManual] = useState(false);
  const [wantShutter, setShutter] = useState(1 / 125);
  const [wantIso, setIso] = useState(100);
  const [torch, setTorch] = useState(false);
  const [importing, setImporting] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const toast = useToast();
  const libraryRef = useRef<HTMLInputElement>(null);
  const rawRef = useRef<HTMLInputElement>(null);
  const nativeRef = useRef<HTMLInputElement>(null);

  const attachVideo = useCallback((el: HTMLVideoElement | null) => {
    videoRef.current = el;
    setVideoEl(el);
  }, []);

  const track = stream?.getVideoTracks()[0] ?? null;

  // 手動設定の対応状況（映像が始まってから値が出る端末もあるので、そのたびに調べ直す）
  const caps = useMemo<CameraCapabilities>(() => {
    void capsVersion;
    const detected = detectCapabilities(track);
    return capabilityOverride ? capabilityOverride(detected) : detected;
  }, [track, capsVersion, capabilityOverride]);
  const shutter = useMemo(() => (caps.shutter ? nearest(shutterOptions(caps.shutter), wantShutter) : wantShutter), [caps, wantShutter]);
  const iso = useMemo(() => (caps.iso ? nearest(isoOptions(caps.iso), wantIso) : wantIso), [caps, wantIso]);

  // カメラの起動と停止（ほかの画面へ移ったときも止まる）
  useEffect(() => {
    let cancelled = false;
    let current: MediaStream | null = null;
    (streamFactory ?? openCamera)(facing)
      .then((s) => {
        if (cancelled) {
          s.getTracks().forEach((t) => t.stop());
          return;
        }
        current = s;
        setError(null);
        setStream(s);
      })
      .catch((e: unknown) => {
        if (!cancelled) setError(typeof e === "string" ? (e as CameraError) : "unknown");
      });
    return () => {
      cancelled = true;
      current?.getTracks().forEach((t) => t.stop());
      setStream(null);
      setTorch(false);
    };
  }, [facing, streamFactory]);

  useEffect(() => {
    const v = videoRef.current;
    if (!v) return;
    v.srcObject = stream;
    if (stream) v.play().catch(() => {});
    const update = () => setCapsVersion((n) => n + 1);
    v.addEventListener("loadedmetadata", update);
    return () => v.removeEventListener("loadedmetadata", update);
  }, [stream]);

  // 手動の露出とフラッシュの反映
  useEffect(() => {
    if (!track || (!caps.shutter && !caps.iso && !caps.torch)) return;
    applySettings(track, caps, manual ? { shutterSec: shutter, iso } : null, torch).catch(() => {
      toast.error("この設定は端末で使えませんでした");
    });
  }, [track, caps, manual, shutter, iso, torch, toast]);

  const shoot = useCallback(async () => {
    const video = videoRef.current;
    if (!video) return;
    setBusy("撮影中…");
    try {
      const view = { width: video.clientWidth, height: video.clientHeight, videoWidth: video.videoWidth, videoHeight: video.videoHeight };
      const blob = await capturePhoto(video, track);
      const exif = await readPhotoMeta(blob);
      const meta: Partial<PhotoMeta> = { ...exif };
      if (manual) {
        if (caps.shutter) meta.exposureTime = shutter;
        if (caps.iso) meta.iso = iso;
      } else {
        const cur = detectCapabilities(track).current;
        if (!meta.exposureTime && cur.exposureTime) meta.exposureTime = cur.exposureTime / 10000;
        if (!meta.iso && cur.iso) meta.iso = Math.round(cur.iso);
      }
      onCaptured({ blob, mode: manual && (caps.shutter || caps.iso) ? "manual" : "auto", meta, view });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "撮影に失敗しました");
    } finally {
      setBusy(null);
    }
  }, [track, manual, caps, shutter, iso, onCaptured, toast]);

  async function onFile(file: File | undefined, mode: CaptureMode) {
    if (!file) return;
    if (mode === "raw" || isRawFile(file)) {
      setBusy("RAWを展開しています…");
      try {
        const raw = await decodeRaw(file);
        onCaptured({
          blob: raw.kind === "jpeg" ? raw.blob : null,
          mode: "raw",
          raw,
          meta: { ...raw.meta, rawFormat: file.name.split(".").pop()?.toUpperCase().slice(0, 10), rawPreview: raw.kind === "jpeg" },
        });
      } catch (e) {
        toast.error(`RAWを読み込めませんでした：${e instanceof Error ? e.message : ""}`);
      } finally {
        setBusy(null);
      }
      return;
    }
    if (!file.type.startsWith("image/")) {
      toast.error("画像ファイルを選んでください");
      return;
    }
    setBusy("読み込み中…");
    try {
      onCaptured({ blob: file, mode, meta: await readPhotoMeta(file) });
    } finally {
      setBusy(null);
    }
  }

  const cameraOn = !!stream && !error;

  /** カメラを使わずに写真を選ぶボタン（右上のボタンのシートと、カメラを使えないときの画面で共通） */
  const importButton = (label: string, icon: ReactNode, input: RefObject<HTMLInputElement | null>) => (
    <Button
      className="w-full justify-start px-5"
      icon={icon}
      onClick={() => {
        input.current?.click();
        setImporting(false);
      }}
    >
      {label}
    </Button>
  );
  const importButtons = (
    <div className="flex w-full flex-col gap-3">
      {importButton("写真を選ぶ", <ImageUp size={19} />, libraryRef)}
      {importButton("RAWファイルを取り込む", <FileImage size={19} />, rawRef)}
      {importButton("標準カメラで撮る", <Camera size={19} />, nativeRef)}
    </div>
  );

  return (
    // 撮影枠を、お題の札とタブバーの間いっぱいに広げる
    <div
      className="-mb-2 flex flex-col gap-[22px]"
      style={{ minHeight: "calc(100svh - var(--header-h) - var(--tabbar-h) - var(--tabbar-gap) - 29px)" }}
    >
      {header}
      <div className="relative min-h-[430px] flex-1 overflow-hidden rounded-[5px] bg-mat shadow-[0_6px_18px_rgba(64,46,46,.14)]">
        <video
          ref={attachVideo}
          playsInline
          muted
          autoPlay
          className={clsx("absolute inset-0 h-full w-full object-cover", !cameraOn && "invisible", facing === "user" && "-scale-x-100")}
          aria-label="カメラの映像"
          data-testid="camera-video"
        />
        {!cameraOn && (
          <div className="absolute inset-x-0 top-[68px] bottom-[126px] flex flex-col items-center justify-center gap-4 px-9 text-center text-sm font-bold text-ink">
            {error ? (
              <>
                <p>{describeCameraError(error)}</p>
                {importButtons}
              </>
            ) : (
              <>
                <Spinner size={26} />
                <p>カメラを起動しています…</p>
              </>
            )}
          </div>
        )}
        {cameraOn && overlay?.(videoEl)}

        {/* 撮影の設定を開いても、シャッターの上までに収める（高さを決めておき、中身はスクロール） */}
        <div className="pointer-events-none absolute inset-x-2.5 top-2.5 bottom-[136px] flex items-start gap-2">
          <ExposureStrip caps={caps} cameraOn={cameraOn} exposure={{ manual, setManual, shutter, setShutter, iso, setIso }} />
          <button
            type="button"
            onClick={() => setImporting(true)}
            aria-label="写真やRAWを取り込む"
            className="glass-dark pointer-events-auto flex h-12 w-12 shrink-0 items-center justify-center rounded-full transition-transform active:scale-95"
            data-testid="import-open"
          >
            <ImagePlus size={22} />
          </button>
        </div>

        <div className="absolute inset-x-0 bottom-5 grid grid-cols-3 items-center justify-items-center text-bg">
          <button
            type="button"
            aria-label="フラッシュ"
            aria-pressed={torch}
            aria-disabled={!caps.torch}
            disabled={!cameraOn}
            onClick={() => {
              if (caps.torch) setTorch(!torch);
              else toast.show("この端末・ブラウザでは、フラッシュを使えません");
            }}
            className={clsx("on-photo flex h-16 w-16 items-center justify-center rounded-full transition-transform active:scale-90", !caps.torch && "opacity-55")}
            data-testid="flash"
          >
            <FlashIcon size={50} className={torch ? "fill-cue" : undefined} />
          </button>
          <button
            type="button"
            onClick={shoot}
            disabled={!cameraOn || !!busy}
            aria-label="撮影する"
            className={clsx(
              "flex h-[90px] w-[90px] items-center justify-center rounded-full bg-accent shadow-[0_4px_16px_rgba(40,30,28,.3)] transition-[transform,box-shadow] active:scale-95",
              busy ? "ring-[6px] ring-cue" : "disabled:opacity-60",
            )}
            data-testid="shutter"
          >
            <CameraIcon size={51} />
          </button>
          <button
            type="button"
            onClick={() => setFacing(facing === "environment" ? "user" : "environment")}
            disabled={!cameraOn}
            aria-label="カメラを切り替え"
            className="on-photo flex h-16 w-16 items-center justify-center rounded-full transition-transform active:scale-90 disabled:opacity-55"
          >
            <FlipIcon size={50} />
          </button>
        </div>

        {busy && (
          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-3 bg-[rgb(46_36_33/.4)] text-sm font-bold text-white" role="status">
            <Spinner size={26} />
            {busy}
          </div>
        )}
      </div>

      <Sheet open={importing} onClose={() => setImporting(false)} title="写真を取り込む">
        {importButtons}
        <p className="mt-4 text-xs leading-relaxed text-ink-3">
          RAWは DNG・CR3・NEF・ARW・RAF などのファイルに対応しています。取り込んだあと、明るさや色を自分で決めて現像できます。
        </p>
      </Sheet>

      <input
        ref={libraryRef}
        type="file"
        accept="image/*"
        className="hidden"
        data-testid="library-input"
        onChange={(e) => {
          void onFile(e.target.files?.[0], "library");
          e.target.value = "";
        }}
      />
      <input
        ref={rawRef}
        type="file"
        accept={[...RAW_EXTENSIONS, "image/x-adobe-dng"].join(",")}
        className="hidden"
        data-testid="raw-input"
        onChange={(e) => {
          void onFile(e.target.files?.[0], "raw");
          e.target.value = "";
        }}
      />
      <input
        ref={nativeRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        data-testid="native-input"
        onChange={(e) => {
          void onFile(e.target.files?.[0], "native");
          e.target.value = "";
        }}
      />
    </div>
  );
}

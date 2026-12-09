"use client";

import { useCallback, useLayoutEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { CaptureStep, type Captured, type StreamFactory } from "./capture-step";
import { DevelopStep, type Developed } from "./develop-step";
import { DetailsStep, type PostFields } from "./details-step";
import { useToast } from "@/components/ui/toast";
import { fieldErrors } from "@/lib/client/api";
import { compactMeta } from "@/lib/client/exif";
import type { CameraCapabilities } from "@/lib/client/camera";
import type { PhotoMeta } from "@/lib/photo-meta";

type Step = "capture" | "develop" | "details";

export type SubmitPayload = { fields: PostFields; developed: Developed; meta: PhotoMeta };

/**
 * 撮影 → 現像 → 投稿内容の入力 の流れ。
 * 投稿先（今日のお題 / モザイクアート）は onSubmit で切り替える。
 */
export function CameraFlow({
  header,
  context,
  overlay,
  onSubmit,
  streamFactory,
  capabilityOverride,
  defaultTitle,
}: {
  header?: ReactNode;
  context?: ReactNode;
  overlay?: (video: HTMLVideoElement | null) => ReactNode;
  onSubmit: (p: SubmitPayload) => Promise<void>;
  streamFactory?: StreamFactory;
  capabilityOverride?: (caps: CameraCapabilities) => CameraCapabilities;
  defaultTitle?: string;
}) {
  const [step, setStep] = useState<Step>("capture");
  const [captured, setCaptured] = useState<Captured | null>(null);
  const [developed, setDeveloped] = useState<Developed | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const toast = useToast();
  const posted = useRef(false);

  // 投稿したあとに別の画面へ移っても、この画面は隠れたまま残る。次に開いたときは撮影から始める
  // （投稿せずに移ったときは、途中の内容を残しておく）
  useLayoutEffect(
    () => () => {
      if (!posted.current) return;
      posted.current = false;
      setStep("capture");
      setCaptured(null);
      setDeveloped(null);
    },
    [],
  );

  const onCaptured = useCallback((c: Captured) => {
    setCaptured(c);
    setStep("develop");
  }, []);

  const meta = captured ? compactMeta({ ...captured.meta, mode: captured.mode }) : null;

  async function submit(fields: PostFields) {
    if (!developed || !meta) return;
    setSubmitting(true);
    setErrors({});
    try {
      await onSubmit({ fields, developed, meta });
      posted.current = true;
    } catch (err) {
      setErrors(fieldErrors(err));
      toast.error(err instanceof Error ? err.message : "投稿できませんでした");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="animate-fade-up mx-auto w-full max-w-md">
      {step === "capture" && (
        <CaptureStep
          header={header}
          overlay={overlay}
          onCaptured={onCaptured}
          streamFactory={streamFactory}
          capabilityOverride={capabilityOverride}
        />
      )}
      {step === "develop" && captured && (
        <DevelopStep
          captured={captured}
          onBack={() => setStep("capture")}
          onDone={(d) => {
            setDeveloped(d);
            setStep("details");
          }}
        />
      )}
      {step === "details" && developed && meta && (
        <DetailsStep
          developed={developed}
          meta={meta}
          context={context}
          onBack={() => setStep("develop")}
          onSubmit={submit}
          errors={errors}
          submitting={submitting}
          defaultTitle={defaultTitle}
        />
      )}
    </div>
  );
}

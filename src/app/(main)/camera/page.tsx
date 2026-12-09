"use client";

import { useRouter } from "next/navigation";
import { useSWRConfig } from "swr";
import { CameraFlow, type SubmitPayload } from "@/components/camera/camera-flow";
import { EmptyState } from "@/components/ui/empty";
import { Plate } from "@/components/ui/plate";
import { PageSpinner } from "@/components/ui/spinner";
import { useToast } from "@/components/ui/toast";
import { api } from "@/lib/client/api";
import { useDebugCamera } from "@/lib/client/debug-camera";
import { useCurrentTheme } from "@/lib/client/theme";
import type { PostDTO } from "@/lib/types";

/** 撮影・投稿（今日のお題） */
export default function CameraPage() {
  const { data, error } = useCurrentTheme();
  const router = useRouter();
  const toast = useToast();
  const { mutate } = useSWRConfig();
  const debugCamera = useDebugCamera();

  if (error) return <EmptyState title="お題を読み込めませんでした" />;
  if (!data) return <PageSpinner />;
  const theme = data.theme;
  const limitReached = data.dailyLimit !== null && data.dailyLimit > 0 && data.myPostCount >= data.dailyLimit;
  if (limitReached) {
    return <EmptyState title="今日の投稿数の上限に達しました">次のお題をお楽しみに。</EmptyState>;
  }

  const plate = (
    <Plate label="今日のお題" testId="camera-theme">
      {theme.title}
    </Plate>
  );

  async function submit({ fields, developed, meta }: SubmitPayload) {
    const form = new FormData();
    form.append("image", developed.blob, "photo.jpg");
    form.append("title", fields.title);
    form.append("caption", fields.caption);
    form.append("tags", fields.tags);
    form.append("themeId", theme.id);
    form.append("meta", JSON.stringify(meta));
    const res = await api<{ post: PostDTO }>("/api/posts", { method: "POST", body: form });
    await mutate((key) => typeof key === "string" && (key.startsWith("/api/themes") || key.startsWith("/api/feed")));
    toast.success(`投稿しました。みんなの「${theme.title}」が見られるようになりました`);
    router.replace(`/p/${res.post.id}`);
  }

  return (
    <CameraFlow
      header={plate}
      context={plate}
      onSubmit={submit}
      streamFactory={debugCamera.streamFactory}
      capabilityOverride={debugCamera.capabilityOverride}
    />
  );
}

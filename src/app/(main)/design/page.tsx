"use client";

import { useState } from "react";
import clsx from "clsx";
import { Bookmark, Heart, MessageCircle, Sparkles } from "lucide-react";
import { requestMotionPermission } from "@/components/shell/light-source";
import { Logo } from "@/components/shell/logo";
import { PageHeader } from "@/components/shell/page-header";
import { Avatar } from "@/components/ui/avatar";
import { Button, IconButton } from "@/components/ui/button";
import { Card, GlassPanel, InsetPanel, SectionTitle } from "@/components/ui/card";
import { TextArea, TextField } from "@/components/ui/field";
import { CameraIcon, FlashIcon, FlipIcon, HomeIcon, ProfileIcon } from "@/components/ui/icons";
import { Plate } from "@/components/ui/plate";
import { Segmented } from "@/components/ui/segmented";
import { Sheet } from "@/components/ui/sheet";
import { useToast } from "@/components/ui/toast";
import { Toggle } from "@/components/ui/toggle";
import { useDynamicLight } from "@/lib/client/prefs";

const COLORS = [
  { name: "ミルクホワイト", className: "bg-bg", use: "背景・余白" },
  { name: "ディープティール", className: "bg-accent", use: "ロゴ・ボタン・選んでいるもの" },
  { name: "アプリコット", className: "bg-cue", use: "いいね・通知・撮影の合図だけ" },
  { name: "ベージュ", className: "bg-beige", use: "枠線・選んでいないアイコン" },
  { name: "台紙", className: "bg-mat", use: "モザイクアートの枠・写真のない所" },
  { name: "こげ茶", className: "bg-ink", use: "文字" },
];

/** デザインの見本（配色・文字と、ニューモーフィズム・グラスモーフィズムの部品の一覧） */
export default function DesignPage() {
  const [light, setLight] = useDynamicLight();
  const [tab, setTab] = useState<"a" | "b">("a");
  const [sheet, setSheet] = useState(false);
  const [liked, setLiked] = useState(false);
  const [saved, setSaved] = useState(true);
  const toast = useToast();

  return (
    <div className="animate-fade-up mx-auto flex w-full max-w-md flex-col gap-8">
      <PageHeader title="デザインの見本" />

      <section>
        <SectionTitle>色</SectionTitle>
        <Card className="flex flex-col gap-4 p-2 pb-4">
          {/* 使う量のめやす（ベース70%・メイン25%・アクセント5%） */}
          <div className="flex h-24 overflow-hidden" aria-hidden="true">
            <span className="flex flex-[70] items-center justify-center bg-bg">
              <Logo className="w-28 text-accent" />
            </span>
            <span className="flex-[25] bg-accent" />
            <span className="flex-[5] bg-cue" />
          </div>
          <ul className="flex flex-col gap-2.5 px-2">
            {COLORS.map((c) => (
              <li key={c.name} className="flex items-center gap-3">
                <span className={clsx("h-8 w-8 shrink-0 rounded-full border border-line", c.className)} aria-hidden="true" />
                <span className="min-w-0 text-sm leading-snug">
                  <span className="font-bold text-ink">{c.name}</span>
                  <span className="block text-xs text-ink-3">{c.use}</span>
                </span>
              </li>
            ))}
          </ul>
        </Card>
      </section>

      <section>
        <SectionTitle>文字</SectionTitle>
        <div className="flex flex-col gap-4">
          <Plate label="今日のお題" size="lg">
            空
          </Plate>
          <p className="font-display text-[27px] leading-tight font-bold text-ink">名前や題は明朝</p>
          <p className="text-[15px] leading-relaxed text-ink-2">説明やキャプションなど、読む文章はゴシックで組みます。</p>
        </div>
      </section>

      <section>
        <SectionTitle>アイコン</SectionTitle>
        <Card className="flex items-center justify-between text-accent">
          <HomeIcon size={44} />
          <CameraIcon size={44} />
          <ProfileIcon size={44} />
          <FlashIcon size={44} />
          <FlipIcon size={44} />
        </Card>
      </section>

      <section>
        <SectionTitle>ボタン</SectionTitle>
        <Card className="flex flex-wrap items-center gap-3">
          <Button variant="accent" icon={<Sparkles size={16} />}>
            投稿する
          </Button>
          <Button>ふつう</Button>
          <Button variant="danger">削除</Button>
          <Button loading>送信中</Button>
          <IconButton label="いいね" active={liked} onClick={() => setLiked(!liked)}>
            <Heart size={19} className={clsx("text-cue", liked && "fill-cue")} />
          </IconButton>
          <IconButton label="ブックマーク" active={saved} onClick={() => setSaved(!saved)}>
            <Bookmark size={18} fill={saved ? "currentColor" : "none"} />
          </IconButton>
          <IconButton label="コメント">
            <MessageCircle size={18} />
          </IconButton>
        </Card>
      </section>

      <section>
        <SectionTitle>入力</SectionTitle>
        <Card className="flex flex-col gap-4">
          <Segmented
            ariaLabel="切り替えの見本"
            value={tab}
            onChange={setTab}
            options={[
              { value: "a", label: "投稿" },
              { value: "b", label: "ユーザー" },
            ]}
          />
          <TextField label="タイトル" placeholder="例：放課後の窓" counter="0 / 40" />
          <TextArea label="キャプション" placeholder="写真について一言" hint="#ハッシュタグ も使えます" rows={3} />
          <TextField label="エラーの例" defaultValue="abc" error="8文字以上で入力してください" />
          <Toggle
            checked={light}
            onChange={async (v) => {
              if (v) await requestMotionPermission();
              setLight(v);
            }}
            label="光の向きを動かす"
            description="端末の傾きや指の位置に合わせて、影の向きが動きます"
          />
        </Card>
      </section>

      <section>
        <SectionTitle>面</SectionTitle>
        <div className="grid grid-cols-2 gap-4 text-sm">
          <Card>浮き出たカード</Card>
          <InsetPanel className="p-5">くぼんだパネル</InsetPanel>
          <div
            className="col-span-2 flex flex-col items-center gap-4 rounded-frame bg-cover bg-center p-6"
            style={{ backgroundImage: "url(/samples/sunset-sea.jpg)" }}
          >
            <GlassPanel>すりガラスのパネル</GlassPanel>
            <Button variant="glass" size="sm">
              写真の上のボタン
            </Button>
          </div>
        </div>
      </section>

      <section>
        <SectionTitle>人・シート・通知</SectionTitle>
        <Card className="flex flex-wrap items-center gap-4">
          <Avatar name="空" size={56} ring="accent" />
          <Avatar name="Taro" size={56} ring="beige" />
          <Button size="sm" onClick={() => setSheet(true)}>
            シートを開く
          </Button>
          <Button size="sm" onClick={() => toast.success("保存しました")}>
            通知を出す
          </Button>
        </Card>
      </section>

      <Sheet open={sheet} onClose={() => setSheet(false)} title="すりガラスのシート">
        <p className="mb-4 text-sm text-ink-2">画面の下から出ます。背景を押すか、Escキーで閉じます。</p>
        <Button variant="accent" className="w-full" onClick={() => setSheet(false)}>
          閉じる
        </Button>
      </Sheet>
    </div>
  );
}

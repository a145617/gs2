"use client";

import { useState } from "react";
import type { FormEvent } from "react";
import { useRouter } from "next/navigation";
import { useSWRConfig } from "swr";
import { ImageUp, LogOut, Trash } from "lucide-react";
import { AvatarPicker } from "@/components/profile/avatar-picker";
import { ProfileForm } from "@/components/profile/profile-form";
import { PageHeader } from "@/components/shell/page-header";
import { MutedUsers } from "@/components/settings/muted-users";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Card, SectionTitle } from "@/components/ui/card";
import { TextField } from "@/components/ui/field";
import { Sheet } from "@/components/ui/sheet";
import { PageSpinner } from "@/components/ui/spinner";
import { Toggle } from "@/components/ui/toggle";
import { useToast } from "@/components/ui/toast";
import { requestMotionPermission } from "@/components/shell/light-source";
import { api, ApiError } from "@/lib/client/api";
import { useDynamicLight } from "@/lib/client/prefs";
import { useMe, useUpdateMe } from "@/lib/client/session";
import type { Me } from "@/lib/types";

export default function SettingsPage() {
  const { me } = useMe();
  if (!me) return <PageSpinner />;
  return (
    // 操作する人が変わったら、入力途中の内容を引き継がずに作り直す
    <div key={me.id} className="animate-fade-up mx-auto flex w-full max-w-md flex-col gap-8">
      <PageHeader title="設定" />
      <ProfileSection me={me} />
      <DisplaySection />
      <MutedUsers />
      <AccountSection me={me} />
    </div>
  );
}

function ProfileSection({ me }: { me: Me }) {
  const updateMe = useUpdateMe();
  const toast = useToast();

  async function removeAvatar() {
    try {
      const res = await api<{ user: Me }>("/api/me/avatar", { method: "DELETE" });
      await updateMe(res.user);
      toast.success("アイコンを削除しました");
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "削除できませんでした");
    }
  }

  return (
    <section>
      <SectionTitle>プロフィール</SectionTitle>
      <Card className="flex flex-col gap-5">
        <div className="flex items-center gap-5">
          <Avatar src={me.avatarUrl} name={me.displayName} size={84} ring="beige" />
          <div className="flex flex-col items-start gap-1.5">
            <AvatarPicker>
              {(pick) => (
                <Button size="sm" icon={<ImageUp size={16} />} onClick={pick}>
                  アイコンを変更
                </Button>
              )}
            </AvatarPicker>
            {me.avatarUrl && (
              <Button size="sm" variant="ghost" icon={<Trash size={16} />} onClick={removeAvatar}>
                削除
              </Button>
            )}
          </div>
        </div>
        {/* プロフィール画面で編集されたときも、新しい内容で作り直す */}
        <ProfileForm key={`${me.displayName}
${me.bio}`} me={me}>
          <TextField label="ユーザーID（自動で割り振られ、変更できません）" value={`@${me.handle}`} readOnly disabled />
        </ProfileForm>
      </Card>
    </section>
  );
}

function DisplaySection() {
  const [light, setLight] = useDynamicLight();
  return (
    <section>
      <SectionTitle>表示</SectionTitle>
      <Card>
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
  );
}

function AccountSection({ me }: { me: Me }) {
  const router = useRouter();
  const { mutate } = useSWRConfig();
  const toast = useToast();
  const [delOpen, setDelOpen] = useState(false);

  async function logout() {
    await api("/api/auth/logout", { method: "POST" }).catch(() => {});
    await mutate(() => true, undefined, { revalidate: false });
    toast.show("ログアウトしました");
    router.replace("/login");
  }

  return (
    <section>
      <SectionTitle>アカウント</SectionTitle>
      <Card className="flex flex-col gap-3">
        <p className="px-1 text-sm text-ink-2" data-testid="login-name-note">
          ログインには、ユーザー名「<span className="font-bold break-all text-ink">{me.displayName}</span>
          」を使います（パスワードはありません）。ユーザー名を変えたら、次からは新しいユーザー名でログインしてください。
        </p>
        <Button icon={<LogOut size={16} />} onClick={logout}>
          ログアウト
        </Button>
        <Button variant="danger" icon={<Trash size={16} />} onClick={() => setDelOpen(true)}>
          アカウントを削除
        </Button>
      </Card>
      <DeleteSheet me={me} open={delOpen} onClose={() => setDelOpen(false)} />
    </section>
  );
}

function DeleteSheet({ me, open, onClose }: { me: Me; open: boolean; onClose: () => void }) {
  const [confirmName, setConfirmName] = useState("");
  const [error, setError] = useState<string>();
  const [saving, setSaving] = useState(false);
  const router = useRouter();
  const { mutate } = useSWRConfig();
  const toast = useToast();

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(undefined);
    try {
      await api("/api/me", { method: "DELETE", json: { confirmName } });
      await mutate(() => true, undefined, { revalidate: false });
      toast.show("アカウントを削除しました");
      router.replace("/signup");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "削除できませんでした");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Sheet open={open} onClose={onClose} title="アカウントを削除">
      <form onSubmit={onSubmit} className="flex flex-col gap-4">
        <p className="text-sm text-ink-2">
          削除すると、プロフィールとこれまでの投稿は表示されなくなり、元に戻せません。確認のため、ユーザー名「
          <span className="font-bold break-all text-ink">{me.displayName}</span>」を入力してください。
        </p>
        <TextField
          label="ユーザー名"
          autoComplete="off"
          value={confirmName}
          onChange={(e) => setConfirmName(e.target.value)}
          error={error}
        />
        <Button type="submit" variant="danger" loading={saving}>
          削除する
        </Button>
      </form>
    </Sheet>
  );
}

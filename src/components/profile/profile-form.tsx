"use client";

import { useState } from "react";
import type { FormEvent, ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { TextArea, TextField } from "@/components/ui/field";
import { useToast } from "@/components/ui/toast";
import { api, ApiError, fieldErrors } from "@/lib/client/api";
import { useUpdateMe } from "@/lib/client/session";
import { LIMITS } from "@/lib/validation";
import type { Me } from "@/lib/types";

/** ユーザー名と自己紹介の編集。children はユーザー名の下に出す */
export function ProfileForm({ me, onSaved, children }: { me: Me; onSaved?: () => void; children?: ReactNode }) {
  const [displayName, setDisplayName] = useState(me.displayName);
  const [bio, setBio] = useState(me.bio);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const updateMe = useUpdateMe();
  const toast = useToast();

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    setErrors({});
    try {
      const res = await api<{ user: Me }>("/api/me", { method: "PATCH", json: { displayName, bio } });
      await updateMe(res.user);
      toast.success("プロフィールを保存しました");
      onSaved?.();
    } catch (err) {
      setErrors(fieldErrors(err));
      toast.error(err instanceof ApiError ? err.message : "保存できませんでした");
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4">
      <TextField
        label="ユーザー名"
        value={displayName}
        onChange={(e) => setDisplayName(e.target.value)}
        maxLength={LIMITS.displayName}
        counter={`${displayName.length} / ${LIMITS.displayName}`}
        error={errors.displayName}
        hint="ログインにも使います。ほかの人と同じ名前は使えません"
      />
      {children}
      <TextArea
        label="自己紹介"
        value={bio}
        onChange={(e) => setBio(e.target.value)}
        maxLength={LIMITS.bio}
        counter={`${bio.length} / ${LIMITS.bio}`}
        error={errors.bio}
        rows={3}
      />
      <Button type="submit" variant="accent" loading={saving}>
        保存する
      </Button>
    </form>
  );
}

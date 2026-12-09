"use client";

import { useState } from "react";
import type { FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Bug } from "lucide-react";
import { Button, LinkButton } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { TextField } from "@/components/ui/field";
import { useToast } from "@/components/ui/toast";
import { api, ApiError, fieldErrors } from "@/lib/client/api";
import { useMe } from "@/lib/client/session";

/** パスワードで使えるようにしたデバッグモードを終える（このログインだけ） */
export function useLockDebug() {
  const { mutate } = useMe();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  async function lock() {
    setBusy(true);
    try {
      await api("/api/debug/access", { method: "DELETE" });
      await mutate();
      toast.success("デバッグモードを終了しました");
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "終了できませんでした");
    } finally {
      setBusy(false);
    }
  }
  return { lock, busy };
}

/** 「終了する」ボタン */
export function LockDebugButton({ size = "sm" }: { size?: "sm" | "md" }) {
  const { lock, busy } = useLockDebug();
  return (
    <Button size={size} variant="ghost" loading={busy} onClick={lock} data-testid="debug-lock">
      終了する
    </Button>
  );
}

/** 管理者がパスワード（DEBUG_PASSWORD）を入力して、このログインでデバッグモードを使えるようにする欄 */
function UnlockForm({ openAfter }: { openAfter: boolean }) {
  const { mutate } = useMe();
  const toast = useToast();
  const router = useRouter();
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError(undefined);
    setBusy(true);
    try {
      await api("/api/debug/access", { method: "POST", json: { password } });
      setPassword("");
      await mutate();
      toast.success("このログインでデバッグモードを使えるようにしました");
      if (openAfter) router.push("/debug");
    } catch (err) {
      const message = err instanceof ApiError ? err.message : "デバッグモードを使えるようにできませんでした";
      setError(fieldErrors(err).password ?? message);
      if (!fieldErrors(err).password) toast.error(message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-3" data-testid="debug-unlock-form">
      <TextField
        type="password"
        label="デバッグモードのパスワード"
        autoComplete="off"
        value={password}
        onChange={(e) => setPassword(e.target.value)}
        error={error}
        hint="環境変数 DEBUG_PASSWORD に設定したパスワードです"
        data-testid="debug-password"
      />
      <Button type="submit" variant="accent" loading={busy} disabled={!password.trim()} data-testid="debug-unlock">
        デバッグモードを使う
      </Button>
    </form>
  );
}

/**
 * デバッグモードの状態と、管理者がパスワードで使えるようにする欄。
 * openAfter: 使えるようにしたら、デバッグ画面を開く（管理画面から使うとき）
 */
export function DebugAccessCard({ openAfter = false }: { openAfter?: boolean }) {
  const { me, debugAccess, debugUnlockAvailable } = useMe();
  if (!me) return null;

  let body;
  if (debugAccess === "env") {
    body = (
      <>
        <p className="text-sm leading-relaxed text-ink-2">
          環境変数 DEBUG_MODE=true のため、この環境ではだれでもデバッグモードを使えます。一般に公開するときは DEBUG_MODE を false にしてください。
        </p>
        <LinkButton href="/debug" size="sm" data-testid="debug-open">
          デバッグ画面を開く
        </LinkButton>
      </>
    );
  } else if (debugAccess === "password") {
    body = (
      <>
        <p className="text-sm leading-relaxed text-ink-2" data-testid="debug-access-active">
          このログインでデバッグモードを使っています（ほかの人・ほかの端末には表示されません）。
          デバッグ画面での操作は、この環境を使うすべての人に反映されます。ログアウトするか「終了する」を押すと終わります。
        </p>
        <div className="flex gap-2">
          <LinkButton href="/debug" size="sm" variant="accent" className="flex-1" data-testid="debug-open">
            デバッグ画面を開く
          </LinkButton>
          <LockDebugButton />
        </div>
      </>
    );
  } else if (debugUnlockAvailable) {
    body = (
      <>
        <p className="text-sm leading-relaxed text-ink-2">
          パスワードを入力すると、このログインでだけデバッグモードを使えます（ほかの人には表示されません）。
          操作はこの環境を使うすべての人に反映されます。時計は使えません。
        </p>
        <UnlockForm openAfter={openAfter} />
      </>
    );
  } else if (me.role === "admin") {
    body = (
      <p className="text-sm leading-relaxed text-ink-2" data-testid="debug-access-unavailable">
        環境変数 DEBUG_PASSWORD（8文字以上）を設定すると、管理者はパスワードを入力してデバッグモードを使えます。
      </p>
    );
  } else {
    return null;
  }

  return (
    <Card className="flex flex-col gap-3 p-4" data-testid="debug-access-card">
      <div className="flex items-center gap-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-accent-soft text-accent">
          <Bug size={20} />
        </span>
        <h2 className="title">デバッグモード</h2>
      </div>
      {body}
    </Card>
  );
}

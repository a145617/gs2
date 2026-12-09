"use client";

import { useCallback, useSyncExternalStore } from "react";

// 端末ごとの表示設定（localStorage に保存）
const LIGHT_KEY = "hk:light";

const listeners = new Set<() => void>();

function subscribe(l: () => void) {
  listeners.add(l);
  const onStorage = (e: StorageEvent) => {
    if (e.key === LIGHT_KEY) l();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(l);
    window.removeEventListener("storage", onStorage);
  };
}

function readLight(): boolean {
  try {
    return localStorage.getItem(LIGHT_KEY) !== "off";
  } catch {
    return true;
  }
}

/** 端末の傾き・指の位置で光源（影の向き）を動かすかどうか */
export function useDynamicLight(): [boolean, (v: boolean) => void] {
  const on = useSyncExternalStore(subscribe, readLight, () => true);
  const set = useCallback((v: boolean) => {
    try {
      localStorage.setItem(LIGHT_KEY, v ? "on" : "off");
    } catch {
      // プライベートモードなどで保存できない場合は無視
    }
    for (const l of listeners) l();
  }, []);
  return [on, set];
}

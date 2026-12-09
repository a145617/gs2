import clsx from "clsx";
import type { ComponentProps } from "react";

/** 浮き出た白いカード */
export function Card({ className, ...rest }: ComponentProps<"div">) {
  return <div className={clsx("neu p-5", className)} {...rest} />;
}

/** くぼんだパネル */
export function InsetPanel({ className, ...rest }: ComponentProps<"div">) {
  return <div className={clsx("neu-inset neu-sm p-4", className)} {...rest} />;
}

/** すりガラスのパネル（写真の上などに重ねる） */
export function GlassPanel({ className, ...rest }: ComponentProps<"div">) {
  return <div className={clsx("glass rounded-frame p-5", className)} {...rest} />;
}

/** 画面の中の区切りの見出し */
export function SectionTitle({ className, ...rest }: ComponentProps<"h2">) {
  return <h2 className={clsx("title mb-3 text-[15px]", className)} {...rest} />;
}

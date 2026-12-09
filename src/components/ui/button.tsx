"use client";

import Link from "next/link";
import { forwardRef } from "react";
import type { ComponentProps, ReactNode } from "react";
import clsx from "clsx";
import { Spinner } from "./spinner";

type Variant = "neu" | "accent" | "ghost" | "danger" | "glass";
type Size = "sm" | "md" | "lg";

const base =
  "inline-flex select-none items-center justify-center gap-1.5 rounded-full font-bold whitespace-nowrap transition-[box-shadow,transform,opacity] disabled:pointer-events-none disabled:opacity-45";

const sizes: Record<Size, string> = {
  sm: "h-9 px-4 text-[13px]",
  md: "h-11 px-6 text-[15px]",
  lg: "h-[54px] px-8 text-base",
};

const variants: Record<Variant, string> = {
  neu: "neu neu-sm neu-convex neu-press rounded-full text-ink",
  accent: "neu-accent neu-sm neu-press",
  ghost: "text-ink-2 active:opacity-60",
  danger: "neu neu-sm neu-convex neu-press rounded-full text-danger",
  glass: "glass-dark active:scale-[0.98]",
};

export function buttonClass(variant: Variant = "neu", size: Size = "md", extra?: string) {
  return clsx(base, sizes[size], variants[variant], extra);
}

type ButtonProps = ComponentProps<"button"> & {
  variant?: Variant;
  size?: Size;
  loading?: boolean;
  icon?: ReactNode;
};

/** 押しボタン。accent は画面の主な操作、glass は写真や映像の上に置くとき */
export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = "neu", size = "md", loading, icon, className, children, disabled, type = "button", ...rest },
  ref,
) {
  return (
    <button
      ref={ref}
      type={type}
      className={buttonClass(variant, size, className)}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      {...rest}
    >
      {loading ? <Spinner size={16} /> : icon}
      {children}
    </button>
  );
});

type LinkButtonProps = ComponentProps<typeof Link> & { variant?: Variant; size?: Size; icon?: ReactNode };

export function LinkButton({ variant = "neu", size = "md", icon, className, children, ...rest }: LinkButtonProps) {
  return (
    <Link className={buttonClass(variant, size, className)} {...rest}>
      {icon}
      {children}
    </Link>
  );
}

type IconVariant = "neu" | "ghost" | "accent" | "glass";

const iconBase =
  "inline-flex shrink-0 items-center justify-center rounded-full transition-[box-shadow,transform,color,opacity] disabled:opacity-45";

const iconVariants: Record<IconVariant, string> = {
  neu: "neu neu-sm neu-convex neu-press rounded-full text-ink-2",
  ghost: "text-ink-2 active:opacity-50",
  accent: "neu-accent neu-sm neu-press",
  glass: "glass-dark active:scale-95",
};

type IconButtonProps = ComponentProps<"button"> & { label: string; variant?: IconVariant; size?: number; active?: boolean };

export const IconButton = forwardRef<HTMLButtonElement, IconButtonProps>(function IconButton(
  { label, variant = "neu", size = 42, active, className, children, type = "button", ...rest },
  ref,
) {
  return (
    <button
      ref={ref}
      type={type}
      aria-label={label}
      title={label}
      aria-pressed={active}
      className={clsx(iconBase, iconVariants[variant], active && variant === "neu" && "text-accent", className)}
      style={{ width: size, height: size }}
      {...rest}
    >
      {children}
    </button>
  );
});

type IconLinkProps = ComponentProps<typeof Link> & { label: string; variant?: IconVariant; size?: number };

/** ほかの画面へ移る、アイコンだけのボタン */
export function IconLink({ label, variant = "neu", size = 42, className, children, ...rest }: IconLinkProps) {
  return (
    <Link aria-label={label} title={label} className={clsx(iconBase, iconVariants[variant], className)} style={{ width: size, height: size }} {...rest}>
      {children}
    </Link>
  );
}

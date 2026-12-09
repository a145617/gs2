"use client";

import clsx from "clsx";

type ToggleProps = {
  checked: boolean;
  onChange: (v: boolean) => void;
  label: string;
  description?: string;
  disabled?: boolean;
};

/** くぼんだ溝の中を、つまみが動くスイッチ */
export function Toggle({ checked, onChange, label, description, disabled }: ToggleProps) {
  return (
    <label className={clsx("flex items-center justify-between gap-4 py-1", disabled && "opacity-50")}>
      <span className="flex flex-col">
        <span className="text-[15px] font-bold text-ink">{label}</span>
        {description && <span className="text-xs text-ink-3">{description}</span>}
      </span>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={clsx("neu-inset neu-sm relative h-8 w-14 shrink-0 rounded-full transition-colors", checked && "bg-accent shadow-none")}
      >
        <span
          className={clsx(
            "neu neu-sm neu-convex absolute top-1 left-1 h-6 w-6 rounded-full shadow-[0_1px_4px_rgba(64,46,46,.3)] transition-transform duration-200",
            checked && "translate-x-6",
          )}
        />
      </button>
    </label>
  );
}

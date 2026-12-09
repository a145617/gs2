import clsx from "clsx";

/**
 * ユーザーアイコン。画像が無いときは名前の1文字目を表示する。
 * ring を付けると、まわりに枠が付く（beige は額の枠、accent は「今日のお題に投稿した人」の印）。
 */
export function Avatar({
  src,
  name,
  size = 40,
  className,
  ring,
}: {
  src?: string | null;
  name: string;
  size?: number;
  className?: string;
  ring?: "beige" | "accent";
}) {
  const initial = (name || "?").trim().slice(0, 1).toUpperCase();
  return (
    <span
      className={clsx("relative inline-flex shrink-0 overflow-hidden rounded-full bg-mat", className)}
      style={{
        width: size,
        height: size,
        border: ring && `${Math.max(2, size * 0.045).toFixed(1)}px solid var(--${ring})`,
      }}
    >
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element -- 自前の /media 配信をそのまま使う
        <img src={src} alt="" width={size} height={size} className="h-full w-full object-cover" loading="lazy" decoding="async" />
      ) : (
        <span
          className="font-display flex h-full w-full items-center justify-center font-bold tracking-normal text-bg"
          style={{ fontSize: size * 0.42 }}
          aria-hidden="true"
        >
          {initial}
        </span>
      )}
    </span>
  );
}

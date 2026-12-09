import type { ReactNode, SVGProps } from "react";

// FRAME の画面のためのアイコン（タブバー・撮影画面・プロフィール）。ほかのアイコンは lucide-react を使う

export type IconProps = SVGProps<SVGSVGElement> & { size?: number };

function LineIcon({ size = 48, children, ...rest }: IconProps & { children: ReactNode }) {
  return (
    <svg
      viewBox="0 0 176 176"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth={9}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...rest}
    >
      {children}
    </svg>
  );
}

export function HomeIcon(props: IconProps) {
  return (
    <LineIcon {...props}>
      <path d="M14 89 88 15l74 74" />
      <path d="M36 101v60h35v-33a9 9 0 0 1 9-9h16a9 9 0 0 1 9 9v33h35v-60" />
    </LineIcon>
  );
}

export function CameraIcon(props: IconProps) {
  return (
    <LineIcon {...props}>
      <path d="M22.5 44.5H47a7 7 0 0 0 5.3-2.4L62.4 30.3A13 13 0 0 1 72.3 25.8h31.4a13 13 0 0 1 9.9 4.5l10.1 11.8a7 7 0 0 0 5.3 2.4h25.5a16 16 0 0 1 16 16v74a16 16 0 0 1-16 16h-132a16 16 0 0 1-16-16v-74a16 16 0 0 1 16-16Z" />
      <circle cx="88.5" cy="95.5" r="34" />
      <circle cx="138.5" cy="69.5" r="8.5" fill="currentColor" stroke="none" />
    </LineIcon>
  );
}

export function ProfileIcon(props: IconProps) {
  return (
    <LineIcon {...props}>
      <circle cx="88" cy="88" r="81" />
      <path d="M48.5 152 70.5 110.5A39 39 0 1 1 105.5 110.5L127.5 152" />
    </LineIcon>
  );
}

export function FlashIcon(props: IconProps) {
  return (
    <LineIcon {...props}>
      <path d="M108 20 47 96h47L69 156l60-77H83Z" />
    </LineIcon>
  );
}

/** 前と後ろのカメラの切り替え */
export function FlipIcon(props: IconProps) {
  return (
    <LineIcon strokeWidth={13} strokeLinecap="butt" {...props}>
      <path d="M52 88A36 36 0 0 1 107.5 57.7M124 88a36 36 0 0 1-55.5 30.3" />
      <path d="M30 88h44l-22 22ZM102 88h44l-22-22Z" fill="currentColor" stroke="none" />
    </LineIcon>
  );
}

/** 塗りつぶした鉛筆（名前の編集） */
export function PencilIcon({ size = 20, ...rest }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} fill="currentColor" aria-hidden="true" {...rest}>
      <path d="M3 21v-4.2L14.3 5.5l4.2 4.2L7.2 21H3Zm16.7-12.5-4.2-4.2 1.9-1.9a1.5 1.5 0 0 1 2.1 0l2.1 2.1a1.5 1.5 0 0 1 0 2.1l-1.9 1.9Z" />
    </svg>
  );
}

import type { Metadata, Viewport } from "next";
import { Shippori_Mincho, Zen_Kaku_Gothic_New } from "next/font/google";
import "./globals.css";
import { Providers } from "@/components/providers";

const zen = Zen_Kaku_Gothic_New({
  weight: ["400", "500", "700"],
  subsets: ["latin"],
  variable: "--font-zen",
  display: "swap",
  preload: false,
});

// 見出し・お題・名前に使う明朝体
const mincho = Shippori_Mincho({
  weight: ["500", "700"],
  subsets: ["latin"],
  variable: "--font-mincho",
  display: "swap",
  preload: false,
});

export const metadata: Metadata = {
  title: { default: "FRAME", template: "%s | FRAME" },
  description: "毎朝5時に届く抽象的なお題に沿って写真を撮り、日常の中の芸術を分かち合う写真SNS",
  applicationName: "FRAME",
  // ホーム画面から開いたときは、上の帯の色が時計や電波の表示の後ろまで続くようにする
  appleWebApp: { capable: true, title: "FRAME", statusBarStyle: "black-translucent" },
  formatDetection: { telephone: false },
  icons: {
    icon: [
      { url: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { url: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
    apple: "/icons/apple-touch-icon.png",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#0f766e",
  // ライトモードのみ（ブラウザの自動ダーク化も受けない）
  colorScheme: "only light",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="ja" className={`${zen.variable} ${mincho.variable}`}>
      <body>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}

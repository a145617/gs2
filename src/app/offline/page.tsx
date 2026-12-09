import { BrandHero } from "@/components/shell/brand-hero";
import { Card } from "@/components/ui/card";

export const metadata = { title: "オフライン" };

export default function OfflinePage() {
  return (
    <BrandHero>
      <Card className="flex flex-col gap-2 p-7 text-center">
        <h1 className="title text-lg">オフラインです</h1>
        <p className="text-sm text-ink-2">通信できる場所に移動してから、もう一度開いてください。</p>
      </Card>
    </BrandHero>
  );
}

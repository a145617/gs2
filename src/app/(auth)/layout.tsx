import { BrandHero } from "@/components/shell/brand-hero";

export default function AuthLayout({ children }: LayoutProps<"/">) {
  return <BrandHero>{children}</BrandHero>;
}

import type { SVGProps } from "react";

/** FRAME のロゴ。大きさは幅（className の w-*）、色は文字色で決まる */
export function Logo(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="62 63 1150 178" role="img" aria-label="FRAME" fill="none" stroke="currentColor" strokeWidth={27} {...props}>
      <path d="M75.5 241V76.5H248M98 152.5H226" />
      <path d="M284.5 241V76.5H416A50.5 50.5 0 0 1 416 177.5H312" />
      <path d="M392 190H427L474.5 241H441Z" fill="currentColor" stroke="none" />
      <path d="M519 241V150A73.5 73.5 0 0 1 592.5 76.5H699.5V241M543 177.5H699.5" />
      <path d="M765.5 241V76.5H795A73.5 73.5 0 0 1 868.5 150V241M972.5 241V76.5H942A73.5 73.5 0 0 0 868.5 150" />
      <path d="M1212 76.5H1039V228H1212M1064 152.5H1190" />
    </svg>
  );
}

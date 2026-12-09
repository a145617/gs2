// デバッグ・テスト用の写真（assets/demo-photos/photos.json）に、モザイクアートの色（MOSAIC_COLORS）が
// それぞれ写っている割合を書き込む。写真を足したり差し替えたりしたら、もう一度実行する。
//
//   npx tsx scripts/measure-demo-photos.ts
//
// - coverage: イベントの判定と同じ割合（向きを直して 96px 以内に縮めた画素のうち、色の差 ΔE2000 ≤ 22 のもの）
// - share: いちばん近い色がその色である画素の割合（ΔE2000 ≤ 22 のものだけ）。見た目にその色と分かる写真ほど大きい
//   （ΔE ≤ 22 は幅が広く、青空の写真が「灰」にも数えられるため、見た目の色の強さは share で比べる）
// デバッグでマスを埋める写真・疑似カメラの映像は、coverage が合格ライン以上の写真を share の大きい順に選ぶ。
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { colorCoverage, deltaE2000, hexToLab, rgbToLab } from "../src/lib/color";
import { MOSAIC_COLORS } from "../src/lib/pixel-art";
import { analysisPixels } from "../src/server/images";

const DIR = path.join(process.cwd(), "assets", "demo-photos");
const MANIFEST = path.join(DIR, "photos.json");
/** これより少ない色は書かない（photos.json を小さくするため） */
const MIN = 0.05;

type Entry = { id: string; file: string; coverage?: Record<string, number>; share?: Record<string, number> } & Record<string, unknown>;

const photos = JSON.parse(await readFile(MANIFEST, "utf8")) as Entry[];
const colors = Object.values(MOSAIC_COLORS).map((c) => c.hex.toLowerCase());
const labs = colors.map(hexToLab);
const round = (v: number) => Number(v.toFixed(3));
let done = 0;
for (const p of photos) {
  const { data } = await analysisPixels(await readFile(path.join(DIR, p.file)));
  const coverage: Record<string, number> = {};
  for (const hex of colors) {
    const c = colorCoverage(data, 3, hex, 22);
    if (c >= MIN) coverage[hex] = round(c);
  }
  const nearest = new Array<number>(colors.length).fill(0);
  const n = data.length / 3;
  for (let i = 0; i < n; i++) {
    const lab = rgbToLab(data[i * 3], data[i * 3 + 1], data[i * 3 + 2]);
    let best = 0;
    let bd = Infinity;
    for (let j = 0; j < labs.length; j++) {
      const d = deltaE2000(lab, labs[j]);
      if (d < bd) {
        bd = d;
        best = j;
      }
    }
    if (bd <= 22) nearest[best]++;
  }
  const share: Record<string, number> = {};
  colors.forEach((hex, j) => {
    if (nearest[j] / n >= MIN) share[hex] = round(nearest[j] / n);
  });
  p.coverage = coverage;
  p.share = share;
  if (++done % 50 === 0) console.log(`${done}/${photos.length}`);
}
await writeFile(MANIFEST, JSON.stringify(photos, null, 2) + "\n");
const count = (hex: string) => photos.filter((p) => (p.coverage?.[hex] ?? 0) >= 0.25 && (p.share?.[hex] ?? 0) >= 0.3).length;
console.log(
  `[measure] ${photos.length}枚の写真に色の割合を書き込みました。はっきりその色の写真（coverage 25%以上・share 30%以上）の数: ` +
    Object.values(MOSAIC_COLORS)
      .map((c) => `${c.name}${count(c.hex.toLowerCase())}`)
      .join(" "),
);

import { deltaE2000, hexToLab, labToRgb, rgbToHex, rgbToLab, type Lab } from "./color";

// =============================================================================
// モザイクアートで完成させる絵（クライアントとサーバーで共用）
// 用意された絵は、1マスずつ手で描いた 8×8 のドット絵。参加する人が多い日は縦横2倍・3倍に広げて、
// 形を崩さずにマスだけを増やす（絵を自動で縮めると、小さいマス目では何の絵か分からなくなるため）。
// =============================================================================

export type PaletteColor = { hex: string; name: string };
export type PixelArt = { w: number; h: number; palette: PaletteColor[]; cells: number[] };

/** マス1つの縦横比（横÷縦）。スマートフォンの縦の写真がそのまま収まる 3:4 */
export const CELL_ASPECT = 3 / 4;

/**
 * 用意された絵に使う色。写真で撮りやすく、互いにはっきり違う11色だけを使う
 * （担当の色を見て、何を撮ればよいかを思い浮かべやすいように）。
 */
export const MOSAIC_COLORS = {
  k: { hex: "#1c1c1e", name: "黒" },
  a: { hex: "#8a8d91", name: "灰" },
  w: { hex: "#ecebe6", name: "白" },
  r: { hex: "#c8322d", name: "赤" },
  o: { hex: "#e8803a", name: "橙" },
  y: { hex: "#f2c53d", name: "黄" },
  g: { hex: "#4f8a3c", name: "緑" },
  s: { hex: "#8ec5e6", name: "水色" },
  b: { hex: "#2e64b0", name: "青" },
  p: { hex: "#ec9ab4", name: "桃" },
  n: { hex: "#7b5537", name: "茶" },
} as const satisfies Record<string, PaletteColor>;
type ColorKey = keyof typeof MOSAIC_COLORS;
const COLOR_KEYS = Object.keys(MOSAIC_COLORS) as ColorKey[];

/** 用意された絵の元の大きさ（8×8 マス） */
export const PRESET_SIZE = 8;
/** 用意された絵を広げられる大きさ（8×8・16×16・…・48×48） */
export const PRESET_SIZES = [8, 16, 24, 32, 40, 48] as const;

/** 大きさを、用意された絵を広げられる大きさ（8 の倍数）にそろえる */
export function presetSize(size: number): number {
  return PRESET_SIZE * Math.max(1, Math.min(PRESET_SIZES.length, Math.round(size / PRESET_SIZE)));
}

type Design = { name: string; description: string; rows: string[] };

/**
 * 用意された絵（8×8）。1文字が1マスで、色は MOSAIC_COLORS の文字
 * （k 黒・a 灰・w 白・r 赤・o 橙・y 黄・g 緑・s 水色・b 青・p 桃・n 茶）。
 * マスは縦長なので、丸いものは横に広めに描いてある。1枚に使う色は3〜4色まで。
 */
const DESIGNS: Record<string, Design> = {
  apple: {
    name: "りんごひとつ",
    description: "白いテーブルに、赤いりんごがひとつ",
    rows: ["wwwwnggw", "wwwwngww", "wrrrwrrw", "rrrrrrrr", "rrrrrrrr", "rrrrrrrr", "wrrrrrrw", "wwrrwrrw"],
  },
  tulip: {
    name: "赤いチューリップ",
    description: "春の空に向かって咲くチューリップ",
    rows: ["ssssssss", "srsrrsrs", "srrrrrrs", "srrrrrrs", "ssrrrrss", "gsssgssg", "ggsggsgg", "sggggggs"],
  },
  moon: {
    name: "三日月の夜",
    description: "夜空にうかぶ三日月と星",
    rows: ["kkkyykkw", "kkyykkkk", "kyykkkkk", "kyykkkwk", "kyykkkkk", "kkyykkkk", "kkkyykkk", "wkkkkkkk"],
  },
  house: {
    name: "赤い屋根の家",
    description: "青空の下、緑の丘に立つ赤い屋根の家",
    rows: ["ssssssss", "sssrrsss", "ssrrrrss", "srrrrrrs", "rrrrrrrr", "swwwwwws", "swwrrwws", "gggrrggg"],
  },
  umbrella: {
    name: "雨の日の傘",
    description: "灰色の雨空にひらく赤い傘",
    rows: ["aaarraaa", "arrrrrra", "rrrrrrrr", "rarrrrar", "aaaakaaa", "aaaakaaa", "aaaakaka", "aaaaakaa"],
  },
  sunflower: {
    name: "ひまわり",
    description: "夏の空を見上げる大きなひまわり",
    rows: ["sysyysys", "yyyyyyyy", "synnnnys", "yynnnnyy", "syyyyyys", "ssyggyss", "ggsggsgg", "sssggsss"],
  },
  goldfish: {
    name: "金魚",
    description: "水の中をおよぐ赤い金魚",
    rows: ["ssssssss", "ssrrrsss", "srrrrrso", "rkrrrroo", "rrrrrroo", "srrrrrso", "ssrrrsss", "ssssssss"],
  },
  yacht: {
    name: "海とヨット",
    description: "風を受けてすすむ白い帆",
    rows: ["sssswsss", "sssswwss", "ssswwwss", "ssswwwws", "sswwwwws", "nnnnnnnn", "bnnnnnnb", "bbbbbbbb"],
  },
  cat: {
    name: "黒猫",
    description: "夕焼けの中でこちらを見る黒猫",
    rows: ["okookoko", "okkookko", "kkkkkkkk", "kyykkyyk", "kkkkkkkk", "kkkppkkk", "okkkkkko", "ookkkkoo"],
  },
  egg: {
    name: "目玉焼き",
    description: "青いお皿にのった、朝の目玉焼き",
    rows: ["bbbbbbbb", "bbwwwwbb", "bwwwwwwb", "wwwyywww", "wwyyyyww", "wwwyywwb", "bwwwwwwb", "bbwwwbbb"],
  },
  onigiri: {
    name: "おにぎり",
    description: "のりを巻いた、三角のおにぎり",
    rows: ["ssswwsss", "sswwwwss", "sswwwwss", "swwwwwws", "swwwwwws", "wwkkkkww", "wwkkkkww", "swkkkkws"],
  },
  mountain: {
    name: "雪の山",
    description: "青空の下、雪をかぶった山と緑の野原",
    rows: ["ssssssss", "ssswwsss", "sswwwwss", "ssbwwbss", "sbbbbbbs", "bbbbbbbb", "gggggggg", "gggggggg"],
  },
  heart: {
    name: "ハート",
    description: "桃色の中の、赤いハート",
    rows: ["pppppppp", "prrpprrp", "rwrrrrrr", "rrrrrrrr", "prrrrrrp", "pprrrrpp", "ppprrppp", "pppppppp"],
  },
  cherry: {
    name: "さくらんぼ",
    description: "ふたつ並んだ赤いさくらんぼ",
    rows: ["wwwggwww", "wwgwwgww", "wgwwwwgw", "rrrwwrrr", "rrrwwrrr", "rrrwwrrr", "wrwwwwrw", "wwwwwwww"],
  },
  mushroom: {
    name: "きのこ",
    description: "森の緑の中の、赤い水玉のきのこ",
    rows: ["ggrrrrgg", "grrwrrrg", "rrrrrwrr", "rwrrrrrr", "rrrrrrwr", "ggwwwwgg", "ggwwwwgg", "ggwwwwgg"],
  },
  tree: {
    name: "一本の木",
    description: "青空の下に立つ、緑の葉をしげらせた木",
    rows: ["ssggggss", "sggggggs", "gggggggg", "gggggggg", "sggggggs", "sssnnsss", "sssnnsss", "gggnnggg"],
  },
  torii: {
    name: "鳥居",
    description: "青空の下に立つ赤い鳥居",
    rows: ["rrrrrrrr", "srssssrs", "rrrrrrrr", "srssssrs", "srssssrs", "srssssrs", "srssssrs", "aaaaaaaa"],
  },
};

/** 下絵を縦横 scale 倍に広げた絵にする（1マスを scale×scale マスにする） */
function fromRows(rows: string[], size: number): PixelArt {
  const scale = presetSize(size) / PRESET_SIZE;
  const keys = COLOR_KEYS.filter((c) => rows.some((r) => r.includes(c)));
  const w = rows[0].length * scale;
  const h = rows.length * scale;
  const cells: number[] = [];
  for (let j = 0; j < h; j++) {
    for (let i = 0; i < w; i++) cells.push(keys.indexOf(rows[Math.floor(j / scale)][Math.floor(i / scale)] as ColorKey));
  }
  return { w, h, palette: keys.map((c) => ({ ...MOSAIC_COLORS[c] })), cells };
}

export const PRESETS: Record<string, { name: string; description: string; build: (size?: number) => PixelArt }> = Object.fromEntries(
  Object.entries(DESIGNS).map(([key, d]) => [key, { name: d.name, description: d.description, build: (size = PRESET_SIZE) => fromRows(d.rows, size) }]),
);

export const PRESET_KEYS = Object.keys(PRESETS);

// ------------------------------------------------------------------ 色の名前
const NAMED: { hex: string; name: string }[] = [
  { hex: "#000000", name: "黒" },
  { hex: "#3b3b3b", name: "墨" },
  { hex: "#8c8c8c", name: "灰" },
  { hex: "#ffffff", name: "白" },
  { hex: "#d63a3a", name: "赤" },
  { hex: "#f08a3c", name: "橙" },
  { hex: "#ffd23f", name: "黄" },
  { hex: "#9cc84a", name: "黄緑" },
  { hex: "#3f9b5a", name: "緑" },
  { hex: "#4fb0c9", name: "水色" },
  { hex: "#2f6fd6", name: "青" },
  { hex: "#1f2a5a", name: "紺" },
  { hex: "#8a5cc7", name: "紫" },
  { hex: "#f08ab0", name: "桃" },
  { hex: "#8a5a3a", name: "茶" },
  { hex: "#e8d8b8", name: "生成り" },
];

/** 色にいちばん近い色名（例: 赤・紺・桃） */
export function nameColor(hex: string): string {
  const lab = hexToLab(hex);
  let best = NAMED[0];
  let bd = Infinity;
  for (const c of NAMED) {
    const d = deltaE2000(lab, hexToLab(c.hex));
    if (d < bd) {
      bd = d;
      best = c;
    }
  }
  return best.name;
}

/**
 * 画像の画素（RGB）から、w×h のピクセルアートを作る（k-means で k 色に減色）。
 * 管理者がアップロードした画像をイベントの絵にするときに使う。
 */
export function pixelize(rgb: ArrayLike<number>, w: number, h: number, k: number): PixelArt {
  const n = w * h;
  const labs: Lab[] = [];
  for (let i = 0; i < n; i++) labs.push(rgbToLab(rgb[i * 3], rgb[i * 3 + 1], rgb[i * 3 + 2]));
  // 初期値: 明るさ順に並べて等間隔に選ぶ
  const sorted = [...labs].sort((a, b) => a[0] - b[0]);
  let centers: Lab[] = Array.from({ length: k }, (_, j) => [...sorted[Math.floor(((j + 0.5) * n) / k)]] as Lab);
  const assign = new Int32Array(n);
  for (let iter = 0; iter < 12; iter++) {
    for (let i = 0; i < n; i++) {
      let bi = 0;
      let bd = Infinity;
      for (let c = 0; c < centers.length; c++) {
        const d = (labs[i][0] - centers[c][0]) ** 2 + (labs[i][1] - centers[c][1]) ** 2 + (labs[i][2] - centers[c][2]) ** 2;
        if (d < bd) {
          bd = d;
          bi = c;
        }
      }
      assign[i] = bi;
    }
    const acc = centers.map(() => [0, 0, 0, 0]);
    for (let i = 0; i < n; i++) {
      const a = acc[assign[i]];
      a[0] += labs[i][0];
      a[1] += labs[i][1];
      a[2] += labs[i][2];
      a[3]++;
    }
    centers = centers.map((c, j) => (acc[j][3] ? ([acc[j][0] / acc[j][3], acc[j][1] / acc[j][3], acc[j][2] / acc[j][3]] as Lab) : c));
  }
  const hexes = centers.map((c) => rgbToHex(labToRgb(c)));
  const palette = hexes.map((hex) => ({ hex, name: nameColor(hex) }));
  // 同じ色名が重なる場合は番号を付けて区別する
  const seen = new Map<string, number>();
  for (const p of palette) {
    const k2 = (seen.get(p.name) ?? 0) + 1;
    seen.set(p.name, k2);
    if (k2 > 1) p.name = `${p.name}${k2}`;
  }
  const art = { w, h, palette, cells: Array.from(assign) };
  // 使われなかった色を除く
  const used = Array.from(new Set(art.cells)).sort((a, b) => a - b);
  const remap = new Map(used.map((c, i) => [c, i]));
  return { w, h, palette: used.map((c) => palette[c]), cells: art.cells.map((c) => remap.get(c)!) };
}

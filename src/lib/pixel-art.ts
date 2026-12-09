import { deltaE2000, hexToLab, labToRgb, rgbToHex, rgbToLab, type Lab } from "./color";

// =============================================================================
// モザイクアートで完成させる絵（クライアントとサーバーで共用）
// どの絵も、どの大きさ（マス目の数）でも作れる。
// =============================================================================

export type PaletteColor = { hex: string; name: string };
export type PixelArt = { w: number; h: number; palette: PaletteColor[]; cells: number[] };

/** マス1つの縦横比（横÷縦）。スマートフォンの縦の写真がそのまま収まる 3:4 */
export const CELL_ASPECT = 3 / 4;

/** 0〜1 の座標 → パレットの番号。k は絵の縦÷横（円をゆがめずに描くのに使う） */
type Painter = (x: number, y: number, k: number) => number;

function render(w: number, h: number, palette: PaletteColor[], paint: Painter): PixelArt {
  const k = h / (w * CELL_ASPECT);
  const cells: number[] = [];
  for (let j = 0; j < h; j++) {
    for (let i = 0; i < w; i++) cells.push(paint((i + 0.5) / w, (j + 0.5) / h, k));
  }
  // 使われなかった色はパレットから外す
  const used = Array.from(new Set(cells)).sort((a, b) => a - b);
  const remap = new Map(used.map((c, n) => [c, n]));
  return { w, h, palette: used.map((c) => palette[c]), cells: cells.map((c) => remap.get(c)!) };
}

const inEllipse = (x: number, y: number, cx: number, cy: number, rx: number, ry: number) =>
  ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1;
/** 半径 r（絵の横幅に対する割合）の円 */
const inCircle = (x: number, y: number, k: number, cx: number, cy: number, r: number) => inEllipse(x, y, cx, cy, r, r / k);

type Build = (w: number, h: number) => PixelArt;

/**
 * 下絵（1文字が1マス）から絵を作る。下絵と同じマス目ならそのまま、
 * それ以外の大きさには、まわりの4マスの色を近さで重み付けして、いちばん強い色で塗る。
 */
function sketch(colors: Record<string, [hex: string, name: string]>, rows: string[]): Build {
  const keys = Object.keys(colors);
  const palette = keys.map((c) => ({ hex: colors[c][0], name: colors[c][1] }));
  const gw = rows[0].length;
  const gh = rows.length;
  const colorAt = (i: number, j: number) => keys.indexOf(rows[Math.max(0, Math.min(gh - 1, j))][Math.max(0, Math.min(gw - 1, i))]);
  return (w, h) =>
    render(w, h, palette, (x, y) => {
      const u = x * gw - 0.5;
      const v = y * gh - 0.5;
      const i = Math.floor(u);
      const j = Math.floor(v);
      const votes = new Array<number>(keys.length).fill(0);
      for (const [di, dj] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
        votes[colorAt(i + di, j + dj)] += (di ? u - i : 1 - (u - i)) * (dj ? v - j : 1 - (v - j));
      }
      return votes.indexOf(Math.max(...votes));
    });
}

/** 12×12 以上の細かいマス目では図形で描き、それより粗いときは下絵を使う（図形のままだと形が分からなくなるため） */
const byDetail = (small: Build, fine: Build): Build => (w, h) => (Math.min(w, h) < 12 ? small(w, h) : fine(w, h));

export const PRESETS: Record<string, { name: string; description: string; build: Build }> = {
  sunrise: {
    name: "朝焼けの山",
    description: "夜明けの空に、雪をかぶった山と朝日",
    build: byDetail(
      sketch(
        { b: ["#6fa8dc", "空の青"], o: ["#f08a3c", "朝焼けの橙"], y: ["#ffd23f", "朝日の黄"], m: ["#5b5370", "山の灰紫"], w: ["#f5f5f5", "雪の白"], g: ["#3f7d4a", "森の緑"] },
        ["bbbbbb", "bbwwbb", "oowmoy", "ommmmo", "mmmmmm", "gggggg"],
      ),
      (w, h) =>
        render(
          w,
          h,
          [
            { hex: "#1f2a5a", name: "夜明けの紺" },
            { hex: "#6fa8dc", name: "空の青" },
            { hex: "#f08a3c", name: "朝焼けの橙" },
            { hex: "#ffd23f", name: "朝日の黄" },
            { hex: "#5b5370", name: "山の灰紫" },
            { hex: "#f5f5f5", name: "雪の白" },
            { hex: "#3f7d4a", name: "森の緑" },
          ],
          (x, y, k) => {
            if (y > 0.82) return 6;
            const peak = 0.36;
            const mountain = y > peak + Math.abs(x - 0.52) * 1.15;
            if (mountain) return y < peak + 0.11 + Math.abs(x - 0.52) * 0.15 ? 5 : 4;
            if (inCircle(x, y, k, 0.8, 0.5, 0.11)) return 3;
            if (y < 0.22) return 0;
            if (y < 0.45) return 1;
            return 2;
          },
        ),
    ),
  },
  lighthouse: {
    name: "夜の灯台",
    description: "星空の下、海を照らす灯台",
    build: byDetail(
      sketch(
        { k: ["#12131c", "夜の黒"], n: ["#233063", "夜空の紺"], w: ["#f4f1e8", "星と灯台の白"], y: ["#ffd54a", "灯りの黄"], r: ["#d64545", "灯台の赤"], b: ["#2f6fb5", "海の青"] },
        ["kkkkkw", "yyyykk", "kkkwkk", "nwnrnn", "nnnwnn", "bbbrbb"],
      ),
      (w, h) =>
        render(
          w,
          h,
          [
            { hex: "#12131c", name: "夜の黒" },
            { hex: "#233063", name: "夜空の紺" },
            { hex: "#f4f1e8", name: "星と灯台の白" },
            { hex: "#ffd54a", name: "月と灯りの黄" },
            { hex: "#2f6fb5", name: "海の青" },
            { hex: "#d64545", name: "灯台の赤" },
          ],
          (x, y, k) => {
            if (inCircle(x, y, k, 0.2, 0.17, 0.08) && !inCircle(x, y, k, 0.24, 0.15, 0.07)) return 3;
            const tower = x > 0.58 && x < 0.74 && y > 0.32 && y < 0.8;
            if (tower) return Math.floor((y - 0.32) / 0.12) % 2 === 0 ? 2 : 5;
            if (x > 0.55 && x < 0.77 && y > 0.25 && y <= 0.32) return 3; // 灯り
            if (y > 0.24 && y < 0.34 && x < 0.58 && Math.abs(y - 0.29) < (0.58 - x) * 0.18) return 3; // 光の帯
            if (y >= 0.8) return 4;
            const star = (Math.sin(x * 91.7 + y * 43.3) * 43758.5453) % 1;
            if (y < 0.7 && Math.abs(star) > 0.93) return 2;
            return y < 0.45 ? 0 : 1;
          },
        ),
    ),
  },
  goldfish: {
    name: "金魚",
    description: "水の中をおよぐ金魚と水草",
    build: byDetail(
      sketch(
        { a: ["#bfe3f5", "水の水色"], o: ["#f26b3a", "金魚の朱"], r: ["#c8302c", "ひれの赤"], g: ["#3f9b5a", "水草の緑"], w: ["#ffffff", "泡の白"], k: ["#1d2a3a", "目の黒"] },
        ["awaaaa", "aaooar", "okoorr", "ooooor", "aarrar", "gaaaag"],
      ),
      (w, h) =>
        render(
          w,
          h,
          [
            { hex: "#bfe3f5", name: "水の水色" },
            { hex: "#f26b3a", name: "金魚の朱" },
            { hex: "#c8302c", name: "ひれの赤" },
            { hex: "#3f9b5a", name: "水草の緑" },
            { hex: "#ffffff", name: "泡の白" },
            { hex: "#1d2a3a", name: "目の黒" },
          ],
          (x, y, k) => {
            if (inCircle(x, y, k, 0.36, 0.44, 0.04)) return 5;
            if (inEllipse(x, y, 0.45, 0.47, 0.2, 0.13)) return 1;
            // 尾びれ
            if (x > 0.62 && x < 0.86 && Math.abs(y - 0.47) < (x - 0.6) * 0.7) return 2;
            if (inEllipse(x, y, 0.47, 0.62, 0.07, 0.05)) return 2;
            const weed = (cx: number) => Math.abs(x - (cx + Math.sin(y * 14) * 0.03)) < 0.045 && y > 0.6;
            if (weed(0.14) || weed(0.86)) return 3;
            if (inCircle(x, y, k, 0.3, 0.24, 0.045) || inCircle(x, y, k, 0.22, 0.13, 0.035)) return 4;
            return 0;
          },
        ),
    ),
  },
  umbrella: {
    name: "雨の日の傘",
    description: "雨の中にひらく赤い傘",
    build: byDetail(
      sketch(
        { a: ["#8e97a6", "雨空の灰"], w: ["#c9d6e6", "雨の水色"], r: ["#d64545", "傘の赤"], t: ["#4a3a30", "柄の茶"] },
        ["waaawa", "arrrra", "rrrrrr", "awataa", "aaataw", "wattaa"],
      ),
      (w, h) =>
        render(
          w,
          h,
          [
            { hex: "#8e97a6", name: "雨空の灰" },
            { hex: "#c9d6e6", name: "雨の水色" },
            { hex: "#d64545", name: "傘の赤" },
            { hex: "#4a3a30", name: "柄の茶" },
            { hex: "#3b4250", name: "地面の墨" },
            { hex: "#6f90b8", name: "水たまりの青" },
          ],
          (x, y) => {
            if (y > 0.84) return inEllipse(x, y, 0.5, 0.91, 0.28, 0.04) ? 5 : 4;
            if (y > 0.28 && y < 0.5 && inEllipse(x, y, 0.5, 0.5, 0.4, 0.22)) return 2;
            if (x >= 0.5 && x < 0.56 && y >= 0.5 && y < 0.78) return 3;
            if (y >= 0.7 && y < 0.78 && x > 0.38 && x < 0.56 && (y > 0.74 || x < 0.45)) return 3;
            const drop = (Math.sin(x * 71.3 + y * 37.1) * 43758.5453) % 1;
            return Math.abs(drop) > 0.9 ? 1 : 0;
          },
        ),
    ),
  },
  flower: {
    name: "一輪の花",
    description: "鉢に咲いた一輪の花",
    build: byDetail(
      sketch(
        { c: ["#f3ead8", "壁の生成り"], p: ["#f08ab0", "花びらの桃"], y: ["#ffd23f", "花芯の黄"], g: ["#3f9b5a", "葉の緑"], t: ["#a0603a", "鉢の茶"] },
        ["cppppc", "cpyypc", "cppppc", "gcggcg", "cggggc", "cttttc"],
      ),
      (w, h) =>
        render(
          w,
          h,
          [
            { hex: "#f3ead8", name: "壁の生成り" },
            { hex: "#f08ab0", name: "花びらの桃" },
            { hex: "#ffd23f", name: "花芯の黄" },
            { hex: "#3f9b5a", name: "葉の緑" },
            { hex: "#a0603a", name: "鉢の茶" },
          ],
          (x, y, k) => {
            if (inCircle(x, y, k, 0.5, 0.3, 0.1)) return 2;
            for (let n = 0; n < 6; n++) {
              const a = (n / 6) * Math.PI * 2;
              if (inCircle(x, y, k, 0.5 + Math.cos(a) * 0.18, 0.3 + (Math.sin(a) * 0.18) / k, 0.12)) return 1;
            }
            if (y > 0.72 && y < 0.94 && Math.abs(x - 0.5) < 0.26 - (y - 0.72) * 0.4) return 4;
            if (Math.abs(x - 0.5) < 0.045 && y > 0.4 && y <= 0.72) return 3;
            if (inEllipse(x, y, 0.34, 0.6, 0.14, 0.05) || inEllipse(x, y, 0.66, 0.55, 0.14, 0.05)) return 3;
            return 0;
          },
        ),
    ),
  },
  sunset: {
    name: "海に沈む夕日",
    description: "夕焼けの海に、ゆっくり沈んでいく太陽",
    build: sketch(
      { p: ["#e9a08c", "夕空の桃"], o: ["#f08a3c", "夕焼けの橙"], y: ["#ffd23f", "夕日の黄"], n: ["#233063", "海の紺"] },
      ["pppppp", "oooooo", "ooyyoo", "oyyyyo", "nnyynn", "nnnnnn"],
    ),
  },
  house: {
    name: "丘の上の家",
    description: "青空の下、丘の上に立つ赤い屋根の家",
    build: sketch(
      { b: ["#6fa8dc", "空の青"], w: ["#f5f1e6", "雲と壁の白"], r: ["#d64545", "屋根の赤"], t: ["#7a4e33", "扉の茶"], g: ["#4f9b5a", "丘の緑"] },
      ["wwbbbb", "bbrrbb", "brrrrb", "bwwwwb", "bwttwb", "gggggg"],
    ),
  },
  moon: {
    name: "三日月の夜",
    description: "眠る街を見おろす三日月",
    build: sketch(
      { n: ["#233063", "夜空の紺"], y: ["#ffd54a", "月と窓の黄"], w: ["#f4f1e8", "星の白"], k: ["#12131c", "街の黒"] },
      ["nnyynw", "nyynnn", "nyynwn", "nnyynn", "knnkkn", "kykkyk"],
    ),
  },
  tulip: {
    name: "赤いチューリップ",
    description: "春の空に向かって咲くチューリップ",
    build: sketch(
      { a: ["#bfe3f5", "春空の水色"], r: ["#d63a3a", "花の赤"], g: ["#3f9b5a", "葉の緑"] },
      ["aaaaaa", "rarrar", "rrrrrr", "arrrra", "gaggag", "agggga"],
    ),
  },
  apple: {
    name: "りんごひとつ",
    description: "テーブルに置かれた、つやのあるりんご",
    build: sketch(
      { c: ["#f3ead8", "壁の生成り"], r: ["#d63a3a", "りんごの赤"], w: ["#ffffff", "つやの白"], t: ["#7a4e33", "軸の茶"], g: ["#3f9b5a", "葉の緑"] },
      ["cctggc", "crtrrc", "rwrrrr", "rrrrrr", "rrrrrr", "crrrrc"],
    ),
  },
  yacht: {
    name: "海とヨット",
    description: "風を受けてすすむ白い帆",
    build: sketch(
      { b: ["#6fa8dc", "空の青"], w: ["#f5f5f5", "帆の白"], r: ["#d64545", "船の赤"], n: ["#1f4f8f", "海の藍"] },
      ["bbwbbb", "bbwwbb", "bbwwwb", "bbwwww", "rrrrrr", "nnnnnn"],
    ),
  },
  cat: {
    name: "黒猫",
    description: "夕焼けの窓辺でこちらを見る黒猫",
    build: sketch(
      { o: ["#f08a3c", "夕焼けの橙"], k: ["#1b1a20", "毛なみの黒"], y: ["#ffd23f", "目の黄"], p: ["#f08ab0", "鼻の桃"] },
      ["kooook", "kkkkkk", "kykkyk", "kkppkk", "kkkkkk", "okkkko"],
    ),
  },
  egg: {
    name: "目玉焼き",
    description: "フライパンの上で焼ける、朝の目玉焼き",
    build: sketch(
      { k: ["#26262b", "フライパンの黒"], w: ["#f7f4ec", "白身の白"], y: ["#ffc62e", "黄身の黄"] },
      ["kkkkkk", "kwwwkk", "wwyyww", "wwyyww", "kwwwwk", "kkkkkk"],
    ),
  },
  onigiri: {
    name: "おにぎり",
    description: "緑の葉にのった、のりを巻いたおにぎり",
    build: sketch(
      { g: ["#5c9a50", "葉の緑"], w: ["#f7f4ec", "ごはんの白"], k: ["#1f2421", "のりの黒"] },
      ["gggggg", "ggwwgg", "gwwwwg", "gwwwwg", "wwkkww", "wwkkww"],
    ),
  },
  torii: {
    name: "海辺の鳥居",
    description: "青い空と海のあいだに立つ朱い鳥居",
    build: sketch(
      { b: ["#8cbfe6", "空の水色"], r: ["#d9482b", "鳥居の朱"], n: ["#2f6fb5", "海の青"] },
      ["rrrrrr", "brbbrb", "brrrrb", "brbbrb", "brbbrb", "nrnnrn"],
    ),
  },
  sunflower: {
    name: "ひまわり",
    description: "夏の空を見上げる大きなひまわり",
    build: sketch(
      { b: ["#6fa8dc", "夏空の青"], y: ["#ffc62e", "花びらの黄"], t: ["#6b4226", "種の茶"], g: ["#3f9b5a", "葉の緑"] },
      ["byyyyb", "yyttyy", "yyttyy", "byyyyb", "gbggbg", "bggggb"],
    ),
  },
};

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

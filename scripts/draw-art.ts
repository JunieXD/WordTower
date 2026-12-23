// Draws the places of the game, pixel by pixel, so they are ours: the storey of the tower the fights
// are in, which joins itself above and below, and the torches' flames; the wall behind every page;
// and the tower from outside, at night.
//   node scripts/draw-art.ts
import { writeFileSync } from "node:fs";
import { deflateSync } from "node:zlib";

type Color = [number, number, number];
const hex = (value: string): Color => {
  const n = Number.parseInt(value.slice(1), 16);
  return [n >> 16, (n >> 8) & 255, n & 255];
};

class Picture {
  readonly pixels: Uint8Array;
  readonly width: number;
  readonly height: number;
  constructor(width: number, height: number) {
    this.width = width;
    this.height = height;
    this.pixels = new Uint8Array(width * height * 4);
  }
  set(x: number, y: number, [r, g, b]: Color) {
    if (x < 0 || y < 0 || x >= this.width || y >= this.height) return;
    this.pixels.set([r, g, b, 255], (y * this.width + x) * 4);
  }
  get(x: number, y: number): Color {
    const i = (y * this.width + x) * 4;
    return [this.pixels[i] ?? 0, this.pixels[i + 1] ?? 0, this.pixels[i + 2] ?? 0];
  }
  rect(x: number, y: number, w: number, h: number, color: Color) {
    for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) this.set(i, j, color);
  }
  // The same picture with every pixel `times` as wide and as high.
  enlarged(times: number) {
    const large = new Picture(this.width * times, this.height * times);
    for (let y = 0; y < this.height; y++) {
      for (let x = 0; x < this.width; x++) {
        if (this.pixels[(y * this.width + x) * 4 + 3] === 255)
          large.rect(x * times, y * times, times, times, this.get(x, y));
      }
    }
    return large;
  }
  save(file: string) {
    const table = Array.from({ length: 256 }, (_, n) => {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      return c >>> 0;
    });
    const chunk = (type: string, data: Buffer) => {
      const content = Buffer.concat([Buffer.from(type), data]);
      const crc = content.reduce(
        (c, byte) => (table[(c ^ byte) & 255] ?? 0) ^ (c >>> 8),
        0xffffffff,
      );
      const out = Buffer.alloc(content.length + 8);
      out.writeUInt32BE(data.length, 0);
      content.copy(out, 4);
      out.writeUInt32BE((crc ^ 0xffffffff) >>> 0, content.length + 4);
      return out;
    };
    const header = Buffer.alloc(13);
    header.writeUInt32BE(this.width, 0);
    header.writeUInt32BE(this.height, 4);
    header.set([8, 6, 0, 0, 0], 8);
    const lines = Buffer.alloc((this.width * 4 + 1) * this.height);
    for (let y = 0; y < this.height; y++) {
      lines.set(
        this.pixels.subarray(y * this.width * 4, (y + 1) * this.width * 4),
        y * (this.width * 4 + 1) + 1,
      );
    }
    writeFileSync(
      file,
      Buffer.concat([
        Buffer.from("89504e470d0a1a0a", "hex"),
        chunk("IHDR", header),
        chunk("IDAT", deflateSync(lines, { level: 9 })),
        chunk("IEND", Buffer.alloc(0)),
      ]),
    );
  }
}

// The same bricks every time.
let seed = 20261223;
const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const mix = ([r, g, b]: Color, [r2, g2, b2]: Color, k: number): Color => [
  Math.round(r + (r2 - r) * k),
  Math.round(g + (g2 - g) * k),
  Math.round(b + (b2 - b) * k),
];

const W = 320;
const H = 150;
const FLOOR = 126;
const tower = new Picture(W, H);

const BRICKS = ["#2a2650", "#2d2956", "#282449", "#312c5d", "#262246"].map(hex);
const MORTAR = hex("#191633");
for (let row = 0; row * 10 < H; row++) {
  const shift = row % 2 === 0 ? 0 : -10;
  for (let x = shift; x < W; x += 20) {
    // A brick over the edge is the same on the other side.
    const color = BRICKS[Math.floor(random() * BRICKS.length)] ?? MORTAR;
    const [y, w, h] = [row * 10, 19, 9];
    tower.rect(x, y, 20, 10, MORTAR);
    tower.rect(x, y, w, h, color);
    tower.rect(x, y, w, 1, mix(color, [255, 255, 255], 0.09));
    tower.rect(x, y + h - 1, w, 1, mix(color, MORTAR, 0.4));
    for (let n = 0; n < 5; n++)
      tower.set(
        x + Math.floor(random() * w),
        y + 1 + Math.floor(random() * (h - 2)),
        mix(color, random() < 0.5 ? [255, 255, 255] : [0, 0, 0], 0.08),
      );
    if (random() < 0.07) {
      const cx = x + 4 + Math.floor(random() * 10);
      for (let k = 0; k < 6; k++)
        tower.set(cx + Math.floor(k / 2) * (random() < 0.5 ? 1 : 0), y + 1 + k, MORTAR);
    }
  }
}

// An arched window onto the night.
function window(cx: number, top: number) {
  const [half, height] = [17, 54];
  const inside = (x: number, y: number, r: number) =>
    y >= top + half ? Math.abs(x - cx) < r : Math.hypot(x - cx, y - (top + half)) < r;
  for (let y = top - 5; y < top + height + 5; y++) {
    for (let x = cx - half - 6; x <= cx + half + 6; x++) {
      if (y < top + height && inside(x, y, half)) {
        const sky = mix(hex("#1a2a6c"), hex("#5a4bd6"), (y - top) / height);
        tower.set(
          x,
          y,
          (Math.floor((y - top) / 6) + x + y) % 2 === 0 ? sky : mix(sky, [255, 255, 255], 0.03),
        );
      } else if (inside(x, y, half + 5) && y < top + height + 4) {
        const joint =
          (y - top) % 9 === 0 ||
          (y < top + half &&
            Math.floor((Math.atan2(y - top - half, x - cx) * 9) / Math.PI) !==
              Math.floor((Math.atan2(y - top - half, x - 1 - cx) * 9) / Math.PI));
        tower.set(
          x,
          y,
          joint ? hex("#2a2647") : inside(x, y, half + 1.5) ? hex("#3a3566") : hex("#565089"),
        );
      }
    }
  }
  for (const [x, y] of [
    [-10, 14],
    [6, 9],
    [-4, 25],
    [11, 30],
    [-12, 36],
    [3, 40],
  ] as const)
    tower.set(cx + x, top + y, hex("#cfd4ff"));
  for (let y = -6; y <= 6; y++)
    for (let x = -6; x <= 6; x++)
      if (Math.hypot(x, y) < 5.6 && Math.hypot(x - 3, y + 2) > 4.6)
        tower.set(cx + 5 + x, top + 20 + y, hex("#fff3c9"));
  for (const x of [-6, 6]) tower.rect(cx + x, top + 4, 2, height - 4, hex("#141128"));
  tower.rect(cx - half, top + 30, half * 2, 2, hex("#141128"));
  tower.rect(cx - half - 7, top + height, half * 2 + 15, 5, hex("#565089"));
  tower.rect(cx - half - 7, top + height, half * 2 + 15, 1, hex("#7a73b3"));
  tower.rect(cx - half - 7, top + height + 4, half * 2 + 15, 1, hex("#2a2647"));
}
window(160, 34);

// Banners in the colours of the logo.
function banner(x: number, top: number) {
  tower.rect(x - 2, top - 2, 24, 2, hex("#c08a3e"));
  for (let y = 0; y < 46; y++) {
    for (let i = 0; i < 20; i++) {
      if (y > 36 && Math.abs(i - 9.5) < y - 36) continue;
      const cloth = mix(hex("#1d7fe0"), hex("#5a2fd6"), y / 46);
      tower.set(
        x + i,
        top + y,
        i < 2 || i > 17
          ? mix(cloth, [255, 255, 255], 0.18)
          : i % 7 === 3
            ? mix(cloth, [0, 0, 0], 0.16)
            : cloth,
      );
    }
  }
  // A little tower on it.
  const light = hex("#dfe6ff");
  tower.rect(x + 8, top + 14, 4, 13, light);
  tower.rect(x + 7, top + 12, 6, 2, light);
  tower.rect(x + 9, top + 9, 2, 3, light);
  tower.rect(x + 6, top + 27, 8, 2, light);
}
banner(108, 38);
banner(192, 38);

// Pillars at both ends.
for (const x of [16, 280]) {
  for (let y = 0; y < FLOOR; y++) {
    for (let i = 0; i < 24; i++) {
      const round = Math.sin(((i + 0.5) / 24) * Math.PI);
      const stone = mix(hex("#1f1b3d"), hex("#544d88"), round * 0.9);
      tower.set(
        x + i,
        y,
        y % 30 === 0 ? hex("#191633") : i % 6 === 0 ? mix(stone, [0, 0, 0], 0.18) : stone,
      );
    }
  }
  tower.rect(x - 4, FLOOR - 10, 32, 10, hex("#443e74"));
  tower.rect(x - 4, FLOOR - 10, 32, 1, hex("#7a73b3"));
}

// The floor they fight on.
tower.rect(0, FLOOR, W, H - FLOOR, hex("#322d5c"));
for (let x = 0; x < W; x += 32) {
  tower.rect(x, FLOOR, 31, 8, hex("#5e578f"));
  tower.rect(x, FLOOR, 31, 1, hex("#8d86c4"));
  tower.rect(x + 31, FLOOR, 1, 8, hex("#2a2650"));
  for (let n = 0; n < 6; n++)
    tower.set(x + Math.floor(random() * 30), FLOOR + 2 + Math.floor(random() * 5), hex("#6d66a1"));
}
for (let y = FLOOR + 8; y < H; y += 8) {
  for (let x = y % 16 === 6 ? 0 : -16; x < W; x += 32) {
    tower.rect(x, y, 31, 7, hex("#37325f"));
    tower.rect(x, y, 31, 1, hex("#454075"));
    tower.rect(x, y + 7, 32, 1, hex("#1d1a38"));
    tower.rect(x + 31, y, 1, 8, hex("#1d1a38"));
  }
}

// Holders of the torches, and their light on everything around, in steps rather than smooth.
const TORCHES = [72, 248];
for (const x of TORCHES) {
  tower.rect(x - 1, 66, 3, 14, hex("#6b4423"));
  tower.rect(x - 3, 63, 7, 4, hex("#8a8fa8"));
  tower.rect(x - 3, 74, 7, 2, hex("#5a5e78"));
}
const DITHER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
for (let y = 0; y < H; y++) {
  for (let x = 0; x < W; x++) {
    const near = Math.min(...TORCHES.map((t) => Math.hypot(x - t, (y - 56) * 1.05)));
    const threshold = ((DITHER[(y % 4) * 4 + (x % 4)] ?? 0) / 16) * 0.12;
    const glow = Math.max(0, 1 - near / 78);
    const warm = Math.floor((glow * glow * 0.42 + threshold) / 0.12) * 0.12;
    if (warm > 0) tower.set(x, y, mix(tower.get(x, y), hex("#ff9a3c"), Math.min(0.42, warm)));
  }
}
tower.save("app/assets/tower.png");

const FLAME = [
  [
    "....r....",
    "....r....",
    "...rrr...",
    "...ror...",
    "..roor...",
    "..rooor..",
    ".rooyoor.",
    ".royyyor.",
    ".royyyor.",
    "rooywyoor",
    "royywyyor",
    "royywyyor",
    ".roywyor.",
    "..royor..",
  ],
  [
    ".....r...",
    "....rr...",
    "....rr...",
    "...roor..",
    "..rooor..",
    "..royoor.",
    ".rooyyor.",
    ".royyyor.",
    "rooyyyoor",
    "royywyyor",
    "royywwyor",
    ".royywyor",
    ".roywyor.",
    "..royor..",
  ],
  [
    "...r.....",
    "...rr....",
    "..rror...",
    "..roor...",
    ".rooorr..",
    ".royoor..",
    ".royyoor.",
    "rooyyyor.",
    "royyyyor.",
    "royywyyor",
    "royywyyor",
    "rooywyoor",
    ".roywyor.",
    "..royor..",
  ],
  [
    "....r....",
    "...rr....",
    "...rr.r..",
    "..roorr..",
    "..roooor.",
    ".rooyoor.",
    ".royyyor.",
    ".royyyoor",
    "rooyyyyor",
    "royywyyor",
    "royywyyor",
    ".royywyor",
    ".roywyor.",
    "..royor..",
  ],
];
const HEAT: Record<string, Color> = {
  r: hex("#d8431f"),
  o: hex("#ff8a24"),
  y: hex("#ffd047"),
  w: hex("#fff6d0"),
};
const flame = new Picture(36, 14);
for (const [n, frame] of FLAME.entries()) {
  for (const [y, line] of frame.entries()) {
    for (const [x, key] of Array.from(line).entries()) {
      const color = HEAT[key];
      if (color) flame.set(n * 9 + x, y, color);
    }
  }
}
flame.save("app/assets/flame.png");

// The wall behind the pages: quiet enough to write on.
const wall = new Picture(120, 60);
const DARK = ["#1c1836", "#1e1a3a", "#1b1734", "#201c3e"].map(hex);
for (let row = 0; row < 6; row++) {
  for (let x = row % 2 === 0 ? 0 : -10; x < wall.width; x += 20) {
    const color = DARK[Math.floor(random() * DARK.length)] ?? MORTAR;
    wall.rect(x, row * 10, 20, 10, hex("#151229"));
    wall.rect(x, row * 10, 19, 9, color);
    wall.rect(x, row * 10, 19, 1, mix(color, [255, 255, 255], 0.05));
    for (let n = 0; n < 3; n++)
      wall.set(
        x + Math.floor(random() * 19),
        row * 10 + 1 + Math.floor(random() * 7),
        mix(color, [255, 255, 255], 0.04),
      );
    // The half brick on the left edge is the one that is cut off on the right.
    if (x < 0) wall.rect(wall.width + x, row * 10, 10, 9, color);
  }
}
wall.save("app/assets/wall.png");

// The night outside: bands of sky with a rough edge between them, stars, the moon, hills.
const sky = new Picture(240, 112);
const BANDS = ["#14112a", "#1a1540", "#231b57", "#33256e", "#4a3080", "#69408a", "#8a5488"].map(
  hex,
);
for (let y = 0; y < sky.height; y++) {
  for (let x = 0; x < sky.width; x++) {
    const at = (y / sky.height) ** 1.25 * BANDS.length + (DITHER[(y % 4) * 4 + (x % 4)] ?? 0) / 24;
    sky.set(x, y, BANDS[Math.min(BANDS.length - 1, Math.floor(at))] ?? MORTAR);
  }
}
// Stars, thinner towards the hills, and more of them on a tile of their own for tall screens.
const stars = new Picture(120, 120);
function star(picture: Picture, x: number, y: number) {
  const dim = hex("#8f86d6");
  picture.set(x, y, random() < 0.3 ? hex("#ffffff") : dim);
  if (random() > 0.08) return;
  for (const [i, j] of [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ] as const)
    picture.set(x + i, y + j, dim);
}
for (let n = 0; n < 70; n++)
  star(sky, Math.floor(random() * 240), Math.floor(random() ** 1.6 * 74));
for (let n = 0; n < 30; n++) star(stars, Math.floor(random() * 120), Math.floor(random() * 120));
stars.save("app/assets/stars.png");

const moon = new Picture(26, 26);
for (let y = 0; y < 26; y++) {
  for (let x = 0; x < 26; x++) {
    const [i, j] = [x - 12.5, y - 12.5];
    if (Math.hypot(i, j) < 12.6)
      moon.set(x, y, Math.hypot(i + 3, j + 3) < 13.2 ? hex("#fff3c9") : hex("#e8cf9a"));
  }
}
for (const [x, y, w, h] of [
  [6, 6, 4, 3],
  [14, 14, 5, 4],
  [7, 17, 2, 2],
] as const)
  moon.rect(x, y, w, h, hex("#e8cf9a"));
moon.save("app/assets/moon.png");

const cloud = (x: number, y: number, w: number, color: Color) => {
  // One that goes over the edge comes in again on the other side.
  if (x + w > sky.width) cloud(x - sky.width, y, w, color);
  sky.rect(x, y, w, 2, color);
  sky.rect(x + 5, y - 2, Math.round(w * 0.45), 2, color);
  sky.rect(x + Math.round(w * 0.3), y - 4, Math.round(w * 0.25), 2, color);
  sky.rect(x + 8, y + 2, w - 16, 1, color);
};
cloud(20, 58, 46, hex("#3d2c78"));
cloud(118, 47, 52, hex("#3d2c78"));
cloud(196, 63, 40, hex("#4f3684"));
// As many waves as fit the width, so that it joins itself.
const hills = (base: number, height: number, waves: number, color: Color) => {
  const turn = (Math.PI * 2 * waves) / sky.width;
  for (let x = 0; x < sky.width; x++) {
    const wave = Math.sin(x * turn) + Math.sin(x * turn * 2 + 2) * 0.45;
    const top = base - Math.round((wave * 0.5 + 0.5) * height);
    sky.rect(x, top, 1, sky.height - top, color);
  }
};
hills(98, 15, 2, hex("#3a2a6a"));
hills(106, 10, 3, hex("#2a2053"));
sky.save("app/assets/sky.png");

// The ground in front, and the mist the tower's foot is lost in when it is far below.
const ground = new Picture(120, 20);
for (let x = 0; x < ground.width; x++) {
  const tall = [0, 1, 0, 2, 0, 0, 1, 3, 0, 1, 0, 0, 2, 0, 1][x % 15] ?? 0;
  ground.rect(x, 4 - tall, 1, tall + 3, hex(x % 3 === 0 ? "#3f8f5c" : "#357a50"));
  ground.rect(x, 7, 1, 1, hex("#235a40"));
  ground.rect(x, 8, 1, 12, hex("#2c2246"));
}
for (let n = 0; n < 46; n++) {
  const [x, y] = [Math.floor(random() * 118), 10 + Math.floor(random() * 9)];
  ground.rect(x, y, random() < 0.4 ? 2 : 1, 1, hex(random() < 0.5 ? "#43356a" : "#1d1733"));
}
ground.save("app/assets/ground.png");

const mist = new Picture(120, 16);
const PUFFS = [
  [4, 7],
  [15, 5],
  [27, 8],
  [41, 5],
  [52, 7],
  [66, 9],
  [80, 5],
  [91, 7],
  [104, 8],
  [115, 5],
] as const;
for (const [color, low, less] of [
  ["#a99be0", 11, 0],
  ["#8f7fc4", 13, 0],
  ["#6f5fa8", 16, 1],
] as const) {
  for (const [cx, r] of PUFFS) {
    for (let y = -r; y <= r; y++)
      for (let x = -r; x <= r; x++)
        if (Math.hypot(x, y) < r - less + 0.3) mist.set((cx + x + 120) % 120, low + y, hex(color));
  }
}
mist.save("app/assets/mist.png");

// One floor of the tower from outside, dark and with the lights on.
for (const lit of [false, true]) {
  const floor = new Picture(48, 4);
  for (let x = 0; x < 48; x++) {
    const round = Math.sin(((x + 1.5) / 51) * Math.PI);
    const stone = mix(hex("#1d1937"), hex("#5f5796"), round * (x < 24 ? 1 : 0.82));
    for (let y = 0; y < 4; y++) {
      const seam = y === 3 || (x + (y > 1 ? 4 : 0)) % 9 === 0;
      floor.set(x, y, seam ? mix(stone, hex("#16132b"), 0.4) : stone);
    }
  }
  for (const x of [8, 17, 29, 38]) {
    floor.rect(x, 1, 2, 2, lit ? hex("#ffd047") : hex("#16132b"));
    if (lit) floor.rect(x, 2, 2, 1, hex("#ff9a3c"));
  }
  floor.save(`app/assets/floor-${lit ? "lit" : "dark"}.png`);
}

// The site's own picture: the tower under the moon. What matters is well inside, since phones cut
// it to shapes of their own.
const icon = new Picture(32, 32);
for (let y = 0; y < 32; y++) {
  for (let x = 0; x < 32; x++) {
    const at = (y / 32) * 5 + (DITHER[(y % 4) * 4 + (x % 4)] ?? 0) / 24;
    icon.set(x, y, BANDS[Math.min(5, 1 + Math.floor(at))] ?? MORTAR);
  }
}
for (const [x, y] of [
  [4, 5],
  [8, 11],
  [27, 17],
  [5, 18],
  [12, 3],
  [28, 4],
] as const)
  icon.set(x, y, hex("#ffffff"));
for (let y = -5; y <= 5; y++)
  for (let x = -5; x <= 5; x++)
    if (Math.hypot(x, y) < 5.3)
      icon.set(22 + x, 9 + y, hex(Math.hypot(x + 1, y + 1) < 5.2 ? "#fff3c9" : "#e8cf9a"));
for (const [x, y, w, h, color] of [
  // Its top, wider than the rest.
  [8, 7, 3, 3, "#c3c9e2"],
  [12, 7, 3, 3, "#c3c9e2"],
  [16, 7, 3, 3, "#9aa1c4"],
  [8, 9, 11, 3, "#c3c9e2"],
  [16, 9, 3, 3, "#9aa1c4"],
  [8, 12, 11, 1, "#5e6390"],
  [9, 13, 9, 14, "#aeb5d3"],
  [15, 13, 3, 14, "#7d84a8"],
  [9, 18, 9, 1, "#8b91b6"],
  [9, 23, 9, 1, "#8b91b6"],
  // The lights are on.
  [12, 14, 3, 3, "#ffd047"],
  [12, 16, 3, 1, "#ff9a3c"],
  [12, 19, 3, 3, "#ffd047"],
  [12, 21, 3, 1, "#ff9a3c"],
  [11, 24, 4, 3, "#66401c"],
  [0, 27, 32, 1, "#59b57c"],
  [0, 28, 32, 1, "#357a50"],
  [0, 29, 32, 3, "#2c2246"],
] as const)
  icon.rect(x, y, w, h, hex(color));
icon.enlarged(2).save("public/favicon.png");
icon.enlarged(6).save("public/icon-192.png");
icon.enlarged(16).save("public/icon-512.png");

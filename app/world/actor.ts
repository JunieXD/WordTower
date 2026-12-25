import type { Hero, Monster } from "../../shared/cast.ts";
import bat from "../assets/bat.webp";
import berserker from "../assets/berserker.webp";
import eye from "../assets/eye.webp";
import goblin from "../assets/goblin.webp";
import king from "../assets/king.webp";
import knight from "../assets/knight.webp";
import mage from "../assets/mage.webp";
import mask from "../assets/mask.webp";
import mimic from "../assets/mimic.webp";
import mushroom from "../assets/mushroom.webp";
import necromancer from "../assets/necromancer.webp";
import ranger from "../assets/ranger.webp";
import rat from "../assets/rat.webp";
import samurai from "../assets/samurai.webp";
import shadow from "../assets/shadow.webp";
import skeleton from "../assets/skeleton.webp";
import slime from "../assets/slime.webp";
import worm from "../assets/worm.webp";

// The rows of every sheet (scripts/pack-sprites.sh, which prints their sizes), in order.
const ROWS = ["idle", "walk", "attack", "hurt", "die"] as const;
export type Move = (typeof ROWS)[number];

export type Sheet = {
  src: string;
  // Of one frame, in the sheet's own pixels.
  width: number;
  height: number;
  columns: number;
  frames: Record<Move, number>;
  // Where the figure stands in the frame: its middle, and how far its feet are off the bottom.
  center: number;
  feet: number;
  // How far into the attack it lands, from 0 to 1, and from how far away; null for who shoots.
  impact: number;
  from: number | null;
};

// The frames of each row, and the size of one.
function drawn(
  src: string,
  [width, height]: [number, number],
  [idle, walk, attack, hurt, die]: [number, number, number, number, number],
  more: Partial<Sheet> & Pick<Sheet, "center" | "impact">,
): Sheet {
  return {
    src,
    width,
    height,
    columns: Math.max(idle, walk, attack, hurt, die),
    frames: { idle, walk, attack, hurt, die },
    feet: 0,
    from: 34,
    ...more,
  };
}

export const HERO_SHEETS: Record<Hero, Sheet> = {
  knight: drawn(knight, [100, 76], [11, 8, 7, 4, 11], { center: 41, feet: 2, impact: 0.55 }),
  samurai: drawn(samurai, [123, 69], [8, 8, 6, 4, 6], { center: 28, impact: 0.68, from: 62 }),
  ranger: drawn(ranger, [66, 45], [10, 8, 6, 3, 10], { center: 18, impact: 0.5, from: null }),
  mage: drawn(mage, [94, 69], [8, 8, 8, 4, 5], { center: 27, feet: 2, impact: 0.5, from: 44 }),
  king: drawn(king, [110, 68], [8, 8, 4, 4, 6], { center: 38, impact: 0.55, from: 50 }),
  berserker: drawn(berserker, [125, 80], [10, 8, 7, 3, 11], { center: 68, impact: 0.6 }),
};

const old = { center: 45, feet: 3, impact: 0.75 };
export const MONSTER_SHEETS: Record<Monster, Sheet> = {
  slime: drawn(slime, [111, 35], [14, 6, 19, 3, 11], { center: 34, impact: 0.6, from: 60 }),
  rat: drawn(rat, [59, 22], [10, 8, 12, 3, 6], { center: 32, impact: 0.62 }),
  goblin: drawn(goblin, [120, 62], [4, 8, 8, 4, 4], old),
  mushroom: drawn(mushroom, [120, 62], [4, 8, 8, 4, 4], old),
  eye: drawn(eye, [120, 62], [8, 8, 8, 4, 4], old),
  bat: drawn(bat, [72, 55], [11, 11, 11, 3, 4], { center: 33, impact: 0.75 }),
  skeleton: drawn(skeleton, [120, 62], [4, 4, 8, 4, 4], old),
  worm: drawn(worm, [77, 54], [9, 9, 16, 3, 8], { center: 29, impact: 0.7, from: 44 }),
  mimic: drawn(mimic, [69, 44], [9, 6, 14, 3, 6], { center: 30, impact: 0.9 }),
  mask: drawn(mask, [112, 66], [4, 8, 4, 3, 7], { center: 26, feet: 1, impact: 0.55, from: 62 }),
  necromancer: drawn(necromancer, [88, 66], [10, 8, 13, 3, 18], {
    center: 24,
    impact: 0.8,
    from: 52,
  }),
  shadow: drawn(shadow, [162, 141], [8, 8, 8, 3, 7], { center: 54, impact: 0.45, from: 76 }),
};

const FRAME_MS: Record<Move, number> = { idle: 130, walk: 85, attack: 70, hurt: 80, die: 110 };

const LONGEST = 850;
const LOOPS = new Set<Move>(["idle", "walk"]);

export const still = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

// Moves one figure: which frames of its sheet show, by shifting the sheet behind a window.
export class Actor {
  private readonly image: HTMLImageElement;
  readonly sheet: Sheet;
  private current: Animation | null = null;

  constructor(image: HTMLImageElement, sheet: Sheet) {
    this.image = image;
    this.sheet = sheet;
  }

  // How long one go takes. Those with many frames hurry.
  length(move: Move) {
    const whole = this.sheet.frames[move] * FRAME_MS[move];
    return LOOPS.has(move) ? whole : Math.min(whole, LONGEST);
  }

  // Plays a move, over and over for `idle` and `walk`; the others end on their last frame.
  async play(move: Move) {
    const { columns, frames } = this.sheet;
    const count = frames[move];
    const y = `${(-100 / ROWS.length) * ROWS.indexOf(move)}%`;
    const x = (frame: number) => `${(-100 / columns) * frame}%`;
    const at = (frame: number) => `translate(${x(frame)}, ${y})`;
    const loops = LOOPS.has(move);
    this.image.style.transform = at(loops ? 0 : count - 1);
    this.current?.cancel();
    if (still()) return;
    const animation = this.image.animate([{ transform: at(0) }, { transform: at(count) }], {
      duration: this.length(move),
      easing: `steps(${count})`,
      iterations: loops ? Infinity : 1,
    });
    this.current = animation;
    // Cancelled when the next move starts early, which is no failure.
    if (!loops) await animation.finished.catch(() => undefined);
  }

  stop() {
    this.current?.cancel();
  }
}

import eye from "../assets/eye.webp";
import goblin from "../assets/goblin.webp";
import knight from "../assets/knight.webp";
import mushroom from "../assets/mushroom.webp";
import skeleton from "../assets/skeleton.webp";

// The rows of every sheet (scripts/pack-sprites.sh), in order.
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
  // How far into the attack it lands, from 0 to 1.
  impact: number;
};

const MONSTER = { width: 120, height: 62, columns: 8, center: 45, feet: 3 };
export const KNIGHT: Sheet = {
  src: knight,
  width: 100,
  height: 76,
  columns: 11,
  frames: { idle: 11, walk: 8, attack: 7, hurt: 4, die: 11 },
  center: 41,
  feet: 2,
  impact: 0.55,
};
const four = { idle: 4, walk: 8, attack: 8, hurt: 4, die: 4 };
export const MONSTERS: Sheet[] = [
  { ...MONSTER, src: goblin, frames: four, impact: 0.75 },
  { ...MONSTER, src: mushroom, frames: four, impact: 0.75 },
  { ...MONSTER, src: eye, frames: { ...four, idle: 8 }, impact: 0.75 },
  { ...MONSTER, src: skeleton, frames: { ...four, walk: 4 }, impact: 0.75 },
];

export function monsterOn(floor: number): Sheet {
  // Always there: the index is taken within the list.
  return MONSTERS[(floor - 1) % MONSTERS.length] ?? KNIGHT;
}

const FRAME_MS: Record<Move, number> = { idle: 130, walk: 85, attack: 70, hurt: 80, die: 110 };

export const still = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

// Moves one figure: which frames of its sheet show, by shifting the sheet behind a window.
export class Actor {
  private readonly image: HTMLImageElement;
  private readonly sheet: Sheet;
  private current: Animation | null = null;

  constructor(image: HTMLImageElement, sheet: Sheet) {
    this.image = image;
    this.sheet = sheet;
  }

  // How long one go takes.
  length(move: Move) {
    return this.sheet.frames[move] * FRAME_MS[move];
  }

  // Plays a move, over and over for `idle` and `walk`; the others end on their last frame.
  async play(move: Move) {
    const { columns, frames } = this.sheet;
    const count = frames[move];
    const y = `${(-100 / ROWS.length) * ROWS.indexOf(move)}%`;
    const x = (frame: number) => `${(-100 / columns) * frame}%`;
    const at = (frame: number) => `translate(${x(frame)}, ${y})`;
    const loops = move === "idle" || move === "walk";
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

import { type Ref, useEffect, useImperativeHandle, useRef } from "react";
import { Actor, KNIGHT, type Move, type Sheet } from "./actor.ts";
import "./world.css";

export const px = (n: number) => `calc(${n} * var(--px))`;

// Someone standing on the ground, `ground` pixels above the bottom of the picture. Where they
// stand from left to right is up to `className` or `style`: it is their middle that is there.
export function Figure({
  sheet,
  image,
  ground,
  turned = false,
  className = "",
  style,
}: {
  sheet: Sheet;
  image: Ref<HTMLImageElement>;
  ground: number;
  // Everyone is drawn facing right.
  turned?: boolean;
  className?: string;
  style?: React.CSSProperties;
}) {
  const middle = turned ? sheet.width - sheet.center : sheet.center;
  return (
    <div
      className={`figure ${className}`}
      style={{
        width: px(sheet.width),
        height: px(sheet.height),
        bottom: px(ground - sheet.feet),
        marginLeft: px(-middle),
        ...style,
      }}
    >
      {/* Turned inside, so that moving the figure to the right moves it to the right. */}
      <div className={`h-full ${turned ? "[transform:scaleX(-1)]" : ""}`}>
        <img
          ref={image}
          src={sheet.src}
          alt=""
          className="pixelated h-[500%] max-w-none will-change-transform"
          style={{ width: `${sheet.columns * 100}%` }}
        />
      </div>
    </div>
  );
}

export type KnightHandle = { act: (move: Move) => void };

// The knight, breathing until asked to do something.
export function Knight({
  ref,
  ...place
}: Omit<Parameters<typeof Figure>[0], "sheet" | "image"> & { ref?: Ref<KnightHandle> }) {
  const image = useRef<HTMLImageElement>(null);
  const actor = useRef<Actor>(null);
  useEffect(() => {
    if (!image.current) return undefined;
    const knight = new Actor(image.current, KNIGHT);
    actor.current = knight;
    void knight.play("idle");
    return () => knight.stop();
  }, []);
  useImperativeHandle(ref, () => ({
    act(move) {
      void actor.current?.play(move).then(() => actor.current?.play("idle"));
    },
  }));
  return <Figure {...place} sheet={KNIGHT} image={image} />;
}

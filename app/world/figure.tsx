import { type Ref, useEffect, useImperativeHandle, useRef } from "react";
import { Actor, type Move, type Sheet } from "./actor.ts";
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

export type StandingHandle = { act: (move: Move) => void };

// Someone breathing until asked to do something; `key` them by who it is.
export function Standing({
  ref,
  sheet,
  ...place
}: Omit<Parameters<typeof Figure>[0], "image"> & { ref?: Ref<StandingHandle> }) {
  const image = useRef<HTMLImageElement>(null);
  const actor = useRef<Actor>(null);
  useEffect(() => {
    if (!image.current) return undefined;
    const one = new Actor(image.current, sheet);
    actor.current = one;
    void one.play("idle");
    return () => one.stop();
  }, [sheet]);
  useImperativeHandle(ref, () => ({
    act(move) {
      void actor.current?.play(move).then(() => actor.current?.play("idle"));
    },
  }));
  return <Figure {...place} sheet={sheet} image={image} />;
}

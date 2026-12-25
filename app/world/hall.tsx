import type { CSSProperties, ReactNode, Ref } from "react";
import { px } from "./figure.tsx";
import "./world.css";

// A storey of the tower with its torches. `wall` is what moves when they climb, `floor` what gives
// each ten floors stone of another shade.
export function Hall({
  className = "",
  floor = 1,
  wall,
  style,
  children,
}: {
  className?: string;
  floor?: number;
  wall?: Ref<HTMLDivElement>;
  style?: CSSProperties;
  children?: ReactNode;
}) {
  return (
    <div className={`hall ${className}`} style={style}>
      <div
        ref={wall}
        className="wall"
        style={{ filter: `hue-rotate(${(Math.floor((floor - 1) / 10) * 40) % 360}deg)` }}
      >
        {[0, 1].flatMap((storey) =>
          [-92, 84].map((x) => (
            <i
              key={`${storey}${x}`}
              className="flame"
              style={{ marginLeft: px(x), bottom: px(87 + storey * 150) }}
            />
          )),
        )}
      </div>
      {children}
    </div>
  );
}

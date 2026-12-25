import type { ReactNode } from "react";
import type { Hero } from "../../shared/cast.ts";
import moon from "../assets/moon.png";
import { Icon } from "../components/icon.tsx";
import { HERO_SHEETS } from "./actor.ts";
import { px, Standing } from "./figure.tsx";

// How many floors there is room for between the ground and the flag; higher up, the foot of the
// tower is lost in the mist.
const ROOM = 17;

// The tower at night, with the lights on in every floor someone has been on.
export function Outside({
  best,
  hero = "knight",
  className = "",
  children,
}: {
  best: number;
  hero?: Hero;
  className?: string;
  children?: ReactNode;
}) {
  const floors = Math.min(best, ROOM);
  return (
    <div className={`outside ${className}`}>
      <img src={moon} alt="" className="moon" />
      <div className="tower">
        <div className="lit" style={{ "--floors": floors }}>
          {best > 1 && (
            <Icon
              name="flag"
              className="absolute bottom-full left-1/2"
              style={{ width: px(12), height: px(12) }}
            />
          )}
        </div>
      </div>
      {best > ROOM && <div className="mist" />}
      <div className="ground" />
      <Standing key={hero} sheet={HERO_SHEETS[hero]} ground={15} style={{ left: "52%" }} />
      {children}
    </div>
  );
}

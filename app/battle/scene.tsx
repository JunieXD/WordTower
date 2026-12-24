import { type Ref, useEffect, useImperativeHandle, useRef, useState } from "react";
import type { BattleEvent } from "../../shared/schemas.ts";
import { Icon, type IconName } from "../components/icon.tsx";
import { Meter } from "../components/ui.tsx";
import { sound } from "../sound.ts";
import { Actor, KNIGHT, monsterOn, still } from "../world/actor.ts";
import { Figure, px } from "../world/figure.tsx";
import { Hall } from "../world/hall.tsx";

// The fight. It shows what the server says happened; what the rules are it doesn't know.

type SceneStart = {
  floor: number;
  hp: number;
  maxHp: number;
  enemyHp: number;
  enemyMaxHp: number;
};

// What to show next, after whatever is being shown.
export type SceneHandle = {
  // Both walk in.
  enter: () => void;
  // What an answer did, up to where the next floor begins.
  play: (events: BattleEvent[]) => void;
  // The way up to the next floor, where the next enemy is.
  climb: (event: Extract<BattleEvent, { type: "climb" }>) => void;
};

const from = (x: string) => [{ transform: `translateX(${x})` }, { transform: "none" }];
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

// Where the two stand, and how far one runs to hit the other.
const GAP = "calc(var(--gap) * var(--px))";
const REACH = "calc(1.36 * var(--gap) * var(--px))";

type Popup = {
  id: number;
  side: "hero" | "enemy";
  text: string;
  className: string;
};

// Leaves the figure where the last of the frames puts it.
async function move(
  image: HTMLImageElement | null,
  frames: Keyframe[],
  duration: number,
  easing = "ease-out",
) {
  const box = image?.closest<HTMLElement>(".figure");
  if (!box) return;
  const { opacity = "", transform = "" } = frames.at(-1) ?? {};
  if (duration > 0) await box.animate(frames, { duration, easing }).finished;
  box.style.opacity = String(opacity);
  box.style.transform = String(transform);
}

export function Scene({
  start,
  daily,
  ref,
}: {
  start: SceneStart;
  daily: boolean;
  ref?: Ref<SceneHandle>;
}) {
  const heroImage = useRef<HTMLImageElement>(null);
  const enemyImage = useRef<HTMLImageElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const wall = useRef<HTMLDivElement>(null);
  const cast = useRef<{ hero: Actor; enemy: Actor } | null>(null);
  const [shown, setShown] = useState(start);
  const [popups, setPopups] = useState<Popup[]>([]);
  const popupId = useRef(0);
  const [first] = useState(() => monsterOn(start.floor));
  const queue = useRef({ last: Promise.resolve(), length: 0 });

  function show(work: () => Promise<void>) {
    const { current } = queue;
    current.length++;
    current.last = current.last.then(work).finally(() => {
      current.length--;
    });
  }

  // How long something takes: no time when the player is ahead of the show.
  function time(ms: number) {
    return still() || queue.current.length > 1 ? 0 : ms;
  }

  useEffect(() => {
    if (!heroImage.current || !enemyImage.current) return undefined;
    const hero = new Actor(heroImage.current, KNIGHT);
    const enemy = new Actor(enemyImage.current, first);
    cast.current = { hero, enemy };
    void hero.play("idle");
    void enemy.play("idle");
    return () => {
      cast.current?.hero.stop();
      cast.current?.enemy.stop();
      cast.current = null;
    };
  }, [first]);

  function pop(side: Popup["side"], text: string, className = "text-xl") {
    const id = ++popupId.current;
    setPopups((list) => [...list, { id, side, text, className }]);
    setTimeout(() => setPopups((list) => list.filter((popup) => popup.id !== id)), 1300);
  }

  // The one who is hit turns white for a moment, and the ground shakes.
  function impact(image: HTMLImageElement | null) {
    if (still()) return;
    image?.animate([{ filter: "brightness(9) saturate(0)" }, { filter: "none" }], {
      duration: 160,
      easing: "steps(2)",
    });
    stage.current?.animate(
      [0, -2, 2, -1, 0].map((x) => ({ transform: `translateX(${px(x)})` })),
      { duration: 200, easing: "steps(4)" },
    );
  }

  // One runs at the other, hits, and comes back.
  async function attack(by: "hero" | "enemy", onHit: () => void) {
    const actors = cast.current;
    if (!actors) {
      onHit();
      return;
    }
    const [image, target] =
      by === "hero"
        ? [heroImage.current, enemyImage.current]
        : [enemyImage.current, heroImage.current];
    const sheet = by === "hero" ? KNIGHT : first;
    const there = { transform: `translateX(${by === "hero" ? REACH : `calc(-1 * ${REACH})`})` };
    const here = { transform: "none" };
    void actors[by].play("walk");
    await move(image, [here, there], time(170), "ease-in");
    void actors[by].play("attack");
    await wait(time(actors[by].length("attack") * sheet.impact));
    onHit();
    impact(target);
    await wait(time(actors[by].length("attack") * (1 - sheet.impact)));
    void actors[by].play("idle");
    await move(image, [there, here], time(220));
  }

  const acts = {
    async enter() {
      const actors = cast.current;
      if (!actors) return;
      void actors.hero.play("walk");
      void actors.enemy.play("walk");
      await Promise.all([
        move(heroImage.current, from("-60vw"), time(750)),
        move(enemyImage.current, from("60vw"), time(750)),
      ]);
      void actors.hero.play("idle");
      void actors.enemy.play("idle");
    },

    async play(events: BattleEvent[]) {
      for (const event of events) {
        const actors = cast.current;
        if (!actors) return;
        switch (event.type) {
          case "strike":
            await attack("hero", () => {
              setShown((s) => ({ ...s, enemyHp: event.enemyHp }));
              sound(event.crit ? "crit" : "hit");
              if (event.crit) pop("enemy", `暴击 ${event.damage}`, "text-3xl text-[#ffd047]");
              else pop("enemy", String(event.damage));
              if (event.enemyHp > 0)
                void actors.enemy.play("hurt").then(() => actors.enemy.play("idle"));
              else void actors.enemy.play("die");
            });
            break;
          case "enemy_falls":
            sound("coin");
            pop("hero", `+${event.coins} 金币`, "text-lg text-[#ffd047]");
            await move(enemyImage.current, [{ opacity: 1 }, { opacity: 0 }], time(350), "steps(4)");
            break;
          case "hurt":
            await attack("enemy", () => {
              setShown((s) => ({ ...s, hp: event.hp }));
              sound("hurt");
              pop("hero", `-${event.damage}`, "text-xl text-foe");
              if (event.hp > 0) void actors.hero.play("hurt").then(() => actors.hero.play("idle"));
              else void actors.hero.play("die");
            });
            break;
          case "fall":
            sound("fall");
            await wait(time(900));
            break;
          case "level_up":
            sound("level");
            break;
          case "climb":
            // Waits until the player has read the answer.
            break;
        }
      }
    },

    async climb(event: Extract<BattleEvent, { type: "climb" }>) {
      const actors = cast.current;
      if (!actors || !enemyImage.current) return;
      void actors.hero.play("walk");
      sound("climb");
      await wall.current?.animate(
        [{ transform: "none" }, { transform: `translateY(${px(150)})` }],
        { duration: time(850), easing: "steps(25)" },
      ).finished;
      // They may have left while the wall was moving.
      if (cast.current !== actors) return;
      const sheet = monsterOn(event.floor);
      actors.enemy.stop();
      enemyImage.current.src = sheet.src;
      actors.enemy = new Actor(enemyImage.current, sheet);
      setShown((s) => ({
        ...s,
        floor: event.floor,
        hp: event.hp,
        enemyHp: event.enemyHp,
        enemyMaxHp: event.enemyHp,
      }));
      if (event.healed > 0) pop("hero", `+${event.healed}`, "text-xl text-hp");
      void actors.hero.play("idle");
      void actors.enemy.play("walk");
      await move(enemyImage.current, from("60vw"), time(600));
      void actors.enemy.play("idle");
    },
  };
  useImperativeHandle(ref, () => ({
    enter: () => show(() => acts.enter()),
    play: (events) => show(() => acts.play(events)),
    climb: (event) => show(() => acts.climb(event)),
  }));

  const at = { hero: { left: `calc(50% - ${GAP})` }, enemy: { left: `calc(50% + ${GAP})` } };
  return (
    <Hall
      wall={wall}
      floor={shown.floor}
      className="h-[clamp(calc(76*var(--px)),31*var(--vh),calc(124*var(--px)))] [--gap:46] short:h-[calc(52*var(--px))] squeezed:h-[calc(44*var(--px))] sm:[--gap:60]"
    >
      <div ref={stage} className="absolute inset-0">
        <Figure sheet={KNIGHT} image={heroImage} ground={20} style={at.hero} />
        <Figure sheet={first} image={enemyImage} ground={20} turned style={at.enemy} />
        {popups.map(({ id, side, text, className }) => (
          <span
            key={id}
            className={`popup edged ${className}`}
            style={{ ...at[side], bottom: px(52) }}
          >
            {text}
          </span>
        ))}
      </div>
      <div className="absolute inset-x-0 top-0 mx-auto grid max-w-4xl grid-cols-[1fr_auto_1fr] items-start gap-3 p-3 sm:gap-6 sm:p-4">
        <Health icon="heart" name="你" value={shown.hp} max={shown.maxHp} className="text-hp" />
        <h1 className="edged pt-0.5 text-center text-lg leading-none">
          第 {shown.floor} 层{daily && <span className="mt-1.5 block text-sm">每日挑战</span>}
        </h1>
        <Health
          icon="skull"
          name="怪物"
          value={shown.enemyHp}
          max={shown.enemyMaxHp}
          className="text-foe"
        />
      </div>
    </Hall>
  );
}

function Health({
  icon,
  name,
  value,
  max,
  className,
}: {
  icon: IconName;
  name: string;
  value: number;
  max: number;
  className: string;
}) {
  return (
    <div className="flex min-w-0 items-center gap-2">
      <Icon name={icon} className="text-xl" />
      <div className="min-w-0 flex-1">
        <Meter value={value} max={max} className={className} label={`${name}的血量`} />
        <p className="edged mt-1.5 text-sm leading-none">
          {value}/{max}
        </p>
      </div>
    </div>
  );
}

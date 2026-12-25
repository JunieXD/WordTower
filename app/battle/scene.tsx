import { type ReactNode, type Ref, useEffect, useImperativeHandle, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { isGuarded } from "../../shared/battle.ts";
import { HEROES, type Monster, MONSTERS, POWERS } from "../../shared/cast.ts";
import type { RunView } from "../../shared/run.ts";
import type { BattleEvent } from "../../shared/schemas.ts";
import arrow from "../assets/arrow.webp";
import { Icon, type IconName } from "../components/icon.tsx";
import { Meter } from "../components/ui.tsx";
import { keep, kept } from "../kept.ts";
import { sound } from "../sound.ts";
import { Actor, HERO_SHEETS, MONSTER_SHEETS, still } from "../world/actor.ts";
import { Figure, px } from "../world/figure.tsx";
import { Hall } from "../world/hall.tsx";

// The fight. It shows what the server says happened; what the rules are it doesn't know.

type Shown = Pick<RunView, "floor" | "hp" | "maxHp" | "enemyHp" | "enemyMaxHp"> & {
  enemy: Monster;
  combo: number;
  poison: number;
};
const shownOf = ({ floor, hp, maxHp, enemyHp, enemyMaxHp, fight }: RunView): Shown => {
  const { enemy, combo, poison } = fight;
  return { floor, hp, maxHp, enemyHp, enemyMaxHp, enemy, combo, poison };
};

// What to show next, after whatever is being shown.
export type SceneHandle = {
  // Both walk in.
  enter: () => void;
  // What an answer did, up to where the next floor begins.
  play: (events: BattleEvent[]) => void;
  // The way up to the next floor, where the next enemy is.
  climb: (event: Extract<BattleEvent, { type: "climb" }>) => void;
  // What the skill or a rest has changed, and what to call it.
  change: (run: RunView, name?: string) => void;
};

// What hurts without a blow.
const HARMS = { poison: "中毒", fireball: "火球", shadow: "暗影" };

// The monsters whose power someone has been told about here, and how long that stays.
const MET = "met-monsters";
const NEWS_MS = 6500;

const startingAt = (x: string) => [{ transform: `translateX(${x})` }, { transform: "none" }];
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

// Where the two stand, and how far one runs to hit the other, stopping so many pixels away.
const GAP = "calc(var(--gap) * var(--px))";
const wayTo = (distance: number) => `calc((2 * var(--gap) - ${distance}) * var(--px))`;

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
  about,
  children,
  ref,
}: {
  start: RunView;
  // Someone wants to know more about one of the two.
  about: (who: "hero" | "enemy") => void;
  children: ReactNode;
  ref?: Ref<SceneHandle>;
}) {
  const { hero } = start.fight;
  const daily = start.day !== null;
  const heroImage = useRef<HTMLImageElement>(null);
  const enemyImage = useRef<HTMLImageElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const wall = useRef<HTMLDivElement>(null);
  const arrowImage = useRef<HTMLImageElement>(null);
  const cast = useRef<{ hero: Actor; enemy: Actor } | null>(null);
  const [shown, setShown] = useState(() => shownOf(start));
  const [popups, setPopups] = useState<Popup[]>([]);
  const popupId = useRef(0);
  const [news, setNews] = useState<Monster | null>(null);
  useEffect(() => {
    if (!news) return undefined;
    const timer = setTimeout(() => setNews(null), NEWS_MS);
    return () => clearTimeout(timer);
  }, [news]);
  const [first] = useState(start.fight.enemy);
  const heroSheet = HERO_SHEETS[hero];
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
    const enemy = new Actor(enemyImage.current, MONSTER_SHEETS[first]);
    cast.current = { hero: new Actor(heroImage.current, heroSheet), enemy };
    void cast.current.hero.play("idle");
    void enemy.play("idle");
    return () => {
      cast.current?.hero.stop();
      cast.current?.enemy.stop();
      cast.current = null;
    };
  }, [first, heroSheet]);

  function pop(side: Popup["side"], text: string, className = "text-xl") {
    const id = ++popupId.current;
    setPopups((list) => [...list, { id, side, text, className }]);
    setTimeout(() => setPopups((list) => list.filter((popup) => popup.id !== id)), 1300);
  }

  // Says what a monster can do the first time someone meets it.
  function introduce(monster: Monster) {
    const met = kept(MET)?.split(",") ?? [];
    if (met.includes(monster) || !MONSTERS[monster].power) return;
    keep(MET, [...met, monster].join(","));
    setNews(monster);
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

  async function shoot() {
    const { current } = arrowImage;
    if (!current || time(1) === 0) return;
    current.style.visibility = "visible";
    await current.animate([{ transform: "none" }, { transform: `translateX(${wayTo(24)})` }], {
      duration: 170,
    }).finished;
    current.style.visibility = "";
  }

  // One runs at the other, or shoots, hits, and comes back.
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
    const { impact: lands, from: distance } = actors[by].sheet;
    if (distance === null) {
      void actors[by].play("attack");
      await wait(time(actors[by].length("attack") * lands));
      await shoot();
      onHit();
      impact(target);
      await wait(time(actors[by].length("attack") * (1 - lands)));
      void actors[by].play("idle");
      return;
    }
    const way = wayTo(distance);
    const there = { transform: `translateX(${by === "hero" ? way : `calc(-1 * ${way})`})` };
    const here = { transform: "none" };
    void actors[by].play("walk");
    await move(image, [here, there], time(170), "ease-in");
    void actors[by].play("attack");
    await wait(time(actors[by].length("attack") * lands));
    onHit();
    impact(target);
    await wait(time(actors[by].length("attack") * (1 - lands)));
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
        move(heroImage.current, startingAt("-60vw"), time(750)),
        move(enemyImage.current, startingAt("60vw"), time(750)),
      ]);
      void actors.hero.play("idle");
      void actors.enemy.play("idle");
      introduce(shown.enemy);
    },

    async play(events: BattleEvent[]) {
      for (const event of events) {
        const actors = cast.current;
        if (!actors) return;
        switch (event.type) {
          case "strike":
            await attack("hero", () => {
              setShown((s) => ({ ...s, enemyHp: event.enemyHp, combo: s.combo + 1 }));
              const strong = event.crit || event.skill === true;
              sound(strong ? "crit" : "hit");
              const name = event.skill ? HEROES[hero].skill.name : event.crit ? "暴击" : "";
              if (strong) pop("enemy", `${name} ${event.damage}`, "text-3xl text-[#ffd047]");
              else pop("enemy", String(event.damage));
              if (event.enemyHp > 0)
                void actors.enemy.play("hurt").then(() => actors.enemy.play("idle"));
              else void actors.enemy.play("die");
            });
            break;
          case "enemy_rises":
            await wait(time(actors.enemy.length("die")));
            sound("guard");
            pop("enemy", "复生", "text-xl text-foe");
            setShown((s) => ({ ...s, enemyHp: event.enemyHp }));
            void actors.enemy.play("idle");
            break;
          case "enemy_heals":
            sound("heal");
            pop("enemy", `+${event.amount}`, "text-xl text-hp");
            setShown((s) => ({ ...s, enemyHp: event.enemyHp }));
            break;
          case "enemy_falls":
            sound("coin");
            pop("hero", `+${event.coins + event.back} 金币`, "text-lg text-[#ffd047]");
            await move(enemyImage.current, [{ opacity: 1 }, { opacity: 0 }], time(350), "steps(4)");
            break;
          case "hurt":
            await attack("enemy", () => {
              setShown((s) => ({ ...s, hp: event.hp, combo: 0 }));
              sound(event.guarded ? "guard" : "hurt");
              pop(
                "hero",
                `${event.guarded ? `${HEROES.knight.skill.name} ` : ""}-${event.damage}`,
                "text-xl text-foe",
              );
              if (event.hp > 0) void actors.hero.play("hurt").then(() => actors.hero.play("idle"));
              else void actors.hero.play("die");
            });
            break;
          case "harm":
            setShown((s) => ({
              ...s,
              hp: event.hp,
              poison: s.poison - (event.by === "poison" ? 1 : 0),
            }));
            sound("harm");
            pop("hero", `${HARMS[event.by]} -${event.damage}`, "text-lg text-foe");
            impact(heroImage.current);
            await wait(time(350));
            break;
          case "heal":
            setShown((s) => ({ ...s, hp: event.hp }));
            sound("heal");
            pop("hero", `+${event.amount}`, "text-lg text-hp");
            await wait(time(450));
            break;
          case "stolen":
            pop("hero", `-${event.taken} 金币`, "text-lg text-foe");
            await wait(time(450));
            break;
          case "poisoned":
            setShown((s) => ({ ...s, poison: POWERS.mushroom.questions }));
            pop("hero", "中毒", "text-lg text-foe");
            await wait(time(450));
            break;
          case "goal":
            sound("level");
            pop("hero", "目标完成", "text-lg text-[#ffd047]");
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
      actors.enemy.stop();
      // Another figure, of another size: it has to be there before it can move.
      flushSync(() =>
        setShown((s) => ({
          ...s,
          floor: event.floor,
          hp: event.hp,
          enemy: event.enemy,
          enemyHp: event.enemyHp,
          enemyMaxHp: event.enemyHp,
        })),
      );
      actors.enemy = new Actor(enemyImage.current, MONSTER_SHEETS[event.enemy]);
      if (isGuarded(event.floor)) sound("guard");
      if (event.healed > 0) pop("hero", `+${event.healed}`, "text-xl text-hp");
      void actors.hero.play("idle");
      void actors.enemy.play("walk");
      await move(enemyImage.current, startingAt("60vw"), time(600));
      void actors.enemy.play("idle");
      introduce(event.enemy);
    },

    change(run: RunView, name?: string) {
      const gained = run.hp - shown.hp;
      setShown((s) => ({ ...shownOf(run), enemyHp: s.enemyHp }));
      if (name !== undefined) {
        sound("skill");
        pop("hero", name, "text-xl text-[#ffd047]");
      }
      if (gained > 0) {
        sound("heal");
        pop("hero", `+${gained}`, "text-xl text-hp");
      }
      return Promise.resolve();
    },
  };
  useImperativeHandle(ref, () => ({
    enter: () => show(() => acts.enter()),
    play: (events) => show(() => acts.play(events)),
    climb: (event) => show(() => acts.climb(event)),
    change: (run, name) => show(() => acts.change(run, name)),
  }));

  const enemy = MONSTERS[shown.enemy];
  const at = { hero: { left: `calc(50% - ${GAP})` }, enemy: { left: `calc(50% + ${GAP})` } };
  return (
    <Hall
      wall={wall}
      floor={shown.floor}
      className="h-[clamp(calc(76*var(--px)),31*var(--vh),calc(124*var(--px)))] [--gap:46] short:h-[calc(52*var(--px))] squeezed:h-[calc(44*var(--px))] sm:[--gap:60]"
    >
      <div ref={stage} className="absolute inset-0">
        <Figure sheet={heroSheet} image={heroImage} ground={20} style={at.hero} />
        <Figure
          sheet={MONSTER_SHEETS[shown.enemy]}
          image={enemyImage}
          ground={20}
          turned
          style={at.enemy}
        />
        <img
          ref={arrowImage}
          src={arrow}
          alt=""
          className="pixelated invisible absolute"
          style={{ ...at.hero, bottom: px(36), width: px(24) }}
        />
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
        <Health
          icon="heart"
          name={HEROES[hero].name}
          value={shown.hp}
          max={shown.maxHp}
          className="text-hp"
          onAbout={() => about("hero")}
        >
          {shown.combo > 1 && <span className="text-[#ffd047]">连对 {shown.combo}</span>}
          {shown.poison > 0 && <span className="text-foe">中毒</span>}
        </Health>
        <h1 className="edged pt-0.5 text-center text-lg leading-none">
          第 {shown.floor} 层{daily && <span className="mt-1.5 block text-sm">每日挑战</span>}
          {isGuarded(shown.floor) && <span className="mt-1.5 block text-sm text-foe">首领</span>}
        </h1>
        <Health
          icon="skull"
          name={enemy.name}
          value={shown.enemyHp}
          max={shown.enemyMaxHp}
          className="text-foe"
          onAbout={() => about("enemy")}
        >
          {enemy.power && <span className="text-[#ffd047]">{enemy.power.name}</span>}
        </Health>
      </div>
      <output className="pointer-events-none absolute inset-x-0 top-17 grid justify-items-center px-3 text-sm sm:top-22 short:hidden squeezed:hidden">
        {news && (
          <span className="rise max-w-md bg-edge/90 px-3 py-1.5">
            <span className="text-[#ffd047]">
              {MONSTERS[news].name}，{MONSTERS[news].power?.name}：
            </span>
            {MONSTERS[news].power?.text}
          </span>
        )}
      </output>
      <div className="absolute inset-x-0 bottom-0 z-10 flex items-end justify-between p-4 squeezed:p-2">
        {children}
      </div>
    </Hall>
  );
}

// Someone's health, and whatever else there is to know about them at a glance; the name leads to the
// rest.
function Health({
  icon,
  name,
  value,
  max,
  className,
  onAbout,
  children,
}: {
  icon: IconName;
  name: string;
  value: number;
  max: number;
  className: string;
  onAbout: () => void;
  children: ReactNode;
}) {
  return (
    <div className="flex min-w-0 items-start gap-2">
      <Icon name={icon} className="text-xl" />
      <div className="min-w-0 flex-1">
        <Meter value={value} max={max} className={className} label={`${name}的生命值`} />
        <p className="edged mt-1.5 text-sm leading-none">
          {value}/{max}
        </p>
        <button
          type="button"
          aria-label={`${name}的说明`}
          onClick={onAbout}
          className="edged relative z-10 mt-1 -ml-1 flex squeezed:hidden flex-wrap gap-x-2 gap-y-1 p-1 text-left text-sm leading-none"
        >
          <span className="underline decoration-(length:--e) underline-offset-4">{name}</span>
          {children}
        </button>
      </div>
    </div>
  );
}

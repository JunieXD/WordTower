import { type ComponentProps, useState } from "react";
import { changeCost, POTION, potionCost } from "../../shared/battle.ts";
import { type Blessing, BLESSINGS } from "../../shared/cast.ts";
import type { RunView } from "../../shared/run.ts";
import { api, ask, messageOf } from "../api.ts";
import { Icon, type IconName } from "../components/icon.tsx";
import { toast } from "../components/toast.tsx";
import { Button } from "../components/ui.tsx";
import { Below } from "./below.tsx";
import { KeyHint } from "./stage.tsx";

const ICONS: Record<Blessing, IconName> = {
  blade: "sword",
  body: "heart",
  spring: "potion",
  wall: "shield",
  calm: "hourglass",
  chain: "bolt",
  drain: "drop",
  charge: "swirl",
  shelter: "helmet",
  fortune: "coin",
  sight: "star",
  revenge: "flame",
  wisdom: "book",
};

// Behind a guard: one of three blessings for the rest of the climb, and what coins can buy.
export function Rest({
  run,
  onChange,
}: {
  run: RunView;
  onChange: (run: RunView) => Promise<void>;
}) {
  const [busy, setBusy] = useState<string | null>(null);
  const { floor, purse, day, hp, maxHp } = run;
  const { offer } = run.fight;
  if (!offer) return null;
  type What = Parameters<(typeof api.runs)[":id"]["rest"]["$post"]>[0]["json"]["what"];

  async function choose(what: What, name: string) {
    setBusy(name);
    try {
      const after = await ask(
        api.runs[":id"].rest.$post({
          param: { id: String(run.id) },
          json: { no: run.questionNo, what },
        }),
      );
      await onChange(after);
    } catch (error) {
      toast(messageOf(error), "bad");
    } finally {
      setBusy(null);
    }
  }

  const change = changeCost(floor, offer.changes);
  const potion = potionCost(floor);
  return (
    <Below>
      <div className="flex items-center justify-between gap-4">
        <h2 className="text-lg">
          选择一项祝福<span className="ml-3 text-sm text-soft">本局内持续有效</span>
        </h2>
        {day === null && (
          <p className="iconed text-gold">
            <Icon name="coin" />
            {purse}
          </p>
        )}
      </div>
      <ul className="grid gap-3 sm:grid-cols-3 sm:gap-4">
        {offer.choices.map((id, i) => (
          <li key={id} className="grid">
            <button
              type="button"
              data-key={i + 1}
              disabled={busy !== null}
              onClick={() => void choose({ type: "take", blessing: id }, id)}
              className="key flex items-center gap-4 px-4 py-3 text-left sm:flex-col sm:items-start sm:py-4"
            >
              <Icon name={busy === id ? "hourglass" : ICONS[id]} className="text-3xl" />
              <span className="min-w-0">
                <span className="flex items-center gap-2 text-lg leading-snug">
                  <KeyHint>{i + 1}</KeyHint>
                  {BLESSINGS[id].name}
                </span>
                <span className="block text-sm opacity-80">{BLESSINGS[id].text}</span>
              </span>
            </button>
          </li>
        ))}
      </ul>
      {day === null && (
        <div className="grid grid-cols-2 gap-3 sm:gap-4">
          <Buy
            price={change}
            busy={busy === "change"}
            disabled={busy !== null || purse < change}
            onClick={() => void choose({ type: "change", changes: offer.changes }, "change")}
          >
            更换选项
          </Buy>
          <Buy
            price={potion}
            busy={busy === "potion"}
            disabled={busy !== null || offer.potion || hp >= maxHp || purse < potion}
            onClick={() => void choose({ type: "potion" }, "potion")}
          >
            恢复 {POTION}% 生命值
          </Buy>
        </div>
      )}
    </Below>
  );
}

function Buy({
  price,
  children,
  ...props
}: Omit<ComponentProps<typeof Button>, "look" | "className"> & { price: number }) {
  return (
    <Button {...props} look="plain" className="flex-col gap-1! sm:flex-row sm:gap-[0.6em]!">
      {children}
      <span className="iconed text-gold">
        <Icon name="coin" />
        {price}
      </span>
    </Button>
  );
}

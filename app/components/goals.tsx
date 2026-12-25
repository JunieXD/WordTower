import { GOAL_IDS, GOALS } from "../../shared/goals.ts";
import type { Me } from "../api.ts";
import { Icon } from "./icon.tsx";
import { Meter, Panel } from "./ui.tsx";

// What there is to do today, and how far someone is.
export function Goals({ me: { goals } }: { me: Me }) {
  return (
    <Panel>
      <h2 className="mb-4 iconed text-lg">
        <Icon name="flag" />
        每日目标
      </h2>
      <ul className="grid gap-4">
        {GOAL_IDS.map((goal) => {
          const { text, most, coins } = GOALS[goal];
          const done = goals[goal] >= most;
          return (
            <li key={goal}>
              <p className="mb-1.5 flex items-center justify-between gap-3">
                {text}
                {done ? (
                  <span className="iconed text-good">
                    <Icon name="check" />
                    已完成
                  </span>
                ) : (
                  <span className="iconed text-soft">
                    {goals[goal]}/{most}
                    <Icon name="coin" />
                    {coins}
                  </span>
                )}
              </p>
              <Meter
                value={goals[goal]}
                max={most}
                label={text}
                className={done ? "text-hp" : "text-exp"}
              />
            </li>
          );
        })}
      </ul>
    </Panel>
  );
}

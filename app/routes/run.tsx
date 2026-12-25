import { useDeferredValue, useState } from "react";
import { SITE } from "../../shared/site.ts";
import { api, ask } from "../api.ts";
import { AnswerList, kindOf, textOf } from "../battle/answers.tsx";
import { Icon } from "../components/icon.tsx";
import { Gains, runTitle, when } from "../components/run.tsx";
import { ButtonLink, inputClass, PageTitle, Panel, Search } from "../components/ui.tsx";
import { signedIn } from "../session.ts";
import type { Route } from "./+types/run.ts";

export const meta: Route.MetaFunction = () => [{ title: `历史记录 - ${SITE}` }];

export async function clientLoader({ request, params }: Route.ClientLoaderArgs) {
  await signedIn(request);
  return ask(api.runs[":id"].$get({ param: { id: params.id } }));
}

const PARTS = [
  { only: "all", name: "全部" },
  { only: "wrong", name: "答错" },
  { only: "right", name: "答对" },
] as const;

// Below this many they are all in sight.
const FEW = 8;

export default function RunPage({ loaderData: { run, answers } }: Route.ComponentProps) {
  const [only, setOnly] = useState<(typeof PARTS)[number]["only"]>("all");
  const [kind, setKind] = useState("");
  const [looking, setLooking] = useState("");
  const wanted = useDeferredValue(looking.trim().toLowerCase());
  const kinds = [...new Set(answers.map(kindOf))];
  const all = answers.filter(
    (item) =>
      (kind === "" || kindOf(item) === kind) && (wanted === "" || textOf(item).includes(wanted)),
  );
  const found = {
    all,
    wrong: all.filter(({ correct }) => !correct),
    right: all.filter(({ correct }) => correct),
  };
  return (
    <>
      <PageTitle icon={run.day === null ? "tower" : "sun"} parent="/history">
        {runTitle(run)}
      </PageTitle>
      <Panel className="mb-6">
        <p className="text-3xl">第 {run.floor} 层</p>
        <Gains run={run} score={run} className="mt-3" />
        <p className="mt-2 text-sm text-soft">
          {when(run.startedAt)} 开始{run.endedAt !== null && `，${when(run.endedAt)} 结束`}
        </p>
        {run.open && (
          <ButtonLink to={run.day === null ? "/combat" : "/combat/daily"} className="mt-4">
            继续本局
          </ButtonLink>
        )}
      </Panel>
      <Panel className="p-0!">
        <fieldset aria-label="作答结果" className="grid grid-cols-3">
          {PARTS.map((part) => (
            <button
              key={part.only}
              type="button"
              aria-pressed={part.only === only}
              onClick={() => setOnly(part.only)}
              className="tab flex min-h-16 flex-col items-center justify-center gap-1"
            >
              <span className="text-lg leading-none">{found[part.only].length}</span>
              <span className="text-sm">{part.name}</span>
            </button>
          ))}
        </fieldset>
        {answers.length > FEW && (
          <div className="flex gap-3 p-4 sm:px-5">
            <div className="min-w-0 flex-1">
              <Search label="搜索单词或释义" value={looking} onChange={setLooking} />
            </div>
            {kinds.length > 1 && (
              <label className="relative">
                <span className="sr-only">题型</span>
                <select
                  value={kind}
                  onChange={(event) => setKind(event.target.value)}
                  className={`${inputClass} pr-9`}
                >
                  <option value="">全部题型</option>
                  {kinds.map((name) => (
                    <option key={name}>{name}</option>
                  ))}
                </select>
                <Icon
                  name="next"
                  className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 rotate-90 text-soft"
                />
              </label>
            )}
          </div>
        )}
        {found[only].length === 0 ? (
          <p className="px-4 py-5 text-soft sm:px-5">没有符合条件的题目。</p>
        ) : (
          <div className="border-t-[length:var(--u)] border-line">
            <AnswerList answers={found[only]} end={({ floor }) => `第 ${floor} 层`} />
          </div>
        )}
      </Panel>
    </>
  );
}

import { useState } from "react";
import { QUESTION_NAMES } from "../../shared/question.ts";
import { SITE } from "../../shared/site.ts";
import { type Answered, api, ask } from "../api.ts";
import { Detail } from "../battle/detail.tsx";
import { Rate } from "../battle/rate.tsx";
import { Gains, runTitle, when } from "../components/run.tsx";
import { Button, PageTitle, Panel, Verdict } from "../components/ui.tsx";
import { signedIn } from "../session.ts";
import type { Route } from "./+types/run.ts";

export const meta: Route.MetaFunction = () => [{ title: `历史记录 - ${SITE}` }];

export async function clientLoader({ request, params }: Route.ClientLoaderArgs) {
  await signedIn(request);
  return ask(api.runs[":id"].$get({ param: { id: params.id } }));
}

export default function RunPage({ loaderData: { run, answers } }: Route.ComponentProps) {
  const [onlyWrong, setOnlyWrong] = useState(false);
  const wrong = answers.filter((item) => !item.correct);
  const shown = onlyWrong ? wrong : answers;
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
      </Panel>
      {wrong.length > 0 && wrong.length < answers.length && (
        <Button
          look="plain"
          className="mb-6"
          aria-pressed={onlyWrong}
          onClick={() => setOnlyWrong(!onlyWrong)}
        >
          {onlyWrong ? "查看全部题目" : `仅看答错的 ${wrong.length} 题`}
        </Button>
      )}
      <ol className="grid gap-6">
        {shown.map((item) => (
          <li key={item.no}>
            <Item item={item} />
          </li>
        ))}
      </ol>
    </>
  );
}

function Item({ item }: { item: Answered }) {
  const { correct, type, no, floor, id, rating } = item;
  return (
    <Panel>
      <div className="mb-3 iconed text-soft">
        <Verdict right={correct} className="text-lg" />
        <span className="sr-only">{correct ? "回答正确" : "回答错误"}</span>
        <span className="flex-1">
          {no}. {item.given.type === "spelling" ? "单词拼写" : QUESTION_NAMES[type]}，第 {floor} 层
        </span>
        <div className="-mr-2">
          <Rate questionId={id} before={rating ?? 0} />
        </div>
      </div>
      <Detail item={item} />
    </Panel>
  );
}

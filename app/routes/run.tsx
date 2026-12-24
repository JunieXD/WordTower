import { useState } from "react";
import { pieces, QUESTION_NAMES } from "../../shared/question.ts";
import { solutionOf } from "../../shared/run.ts";
import { SITE } from "../../shared/site.ts";
import { api, ask, type RunDetail } from "../api.ts";
import { Rate } from "../battle/rate.tsx";
import { Why } from "../battle/sheet.tsx";
import { Icon } from "../components/icon.tsx";
import { Reading, Story, Words } from "../components/reading.tsx";
import { runTitle, when } from "../components/run-title.ts";
import { Button, PageTitle, Panel } from "../components/ui.tsx";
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
      <PageTitle icon={run.day === null ? "tower" : "sun"}>{runTitle(run)}</PageTitle>
      <Panel className="mb-6">
        <p className="text-3xl">第 {run.floor} 层</p>
        <p className="mt-3 flex flex-wrap gap-x-6">
          <span className="flex items-center gap-[0.4em]">
            <Icon name="check" />
            答对 {run.correct}/{run.answers}
          </span>
          {run.day === null && (
            <>
              <span className="flex items-center gap-[0.4em]">
                <Icon name="gem" />
                {run.exp} 经验
              </span>
              <span className="flex items-center gap-[0.4em]">
                <Icon name="coin" />
                {run.coins} 金币
              </span>
            </>
          )}
        </p>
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
          {onlyWrong ? "看全部的题" : `只看答错的 ${wrong.length} 题`}
        </Button>
      )}
      <ol className="grid gap-6">
        {shown.map((item) => (
          <li key={item.no}>
            <Answered item={item} />
          </li>
        ))}
      </ol>
    </>
  );
}

function Answered({ item }: { item: RunDetail["answers"][number] }) {
  const { correct, type, no, floor, id, rating } = item;
  return (
    <Panel>
      <div className="mb-3 flex items-center gap-[0.6em] text-soft">
        <Icon
          name={correct ? "check" : "close"}
          className={`text-lg ${correct ? "text-good" : "text-bad"}`}
        />
        <span className="sr-only">{correct ? "答对了" : "答错了"}</span>
        <span className="flex-1">
          {no}. {QUESTION_NAMES[type]}，第 {floor} 层
        </span>
        <Rate questionId={id} before={rating ?? 0} />
      </div>
      <Detail item={item} />
    </Panel>
  );
}

// What was asked, with their answer in it, and below that what there is to say about it.
function Detail({ item }: { item: RunDetail["answers"][number] }) {
  const { given } = item;
  return (
    <div className="grid gap-3">
      <Asked item={item} />
      {given.type === "context" && !item.correct && <p>你选了“{given.choice}”。</p>}
      {given.type === "translation" && (
        <p>
          <span className="text-soft">你写的：</span>
          <span lang="en">{given.text}</span>
          <span className="ml-2 text-gold">{given.score} 分</span>
        </p>
      )}
      <div>
        <Why solution={solutionOf(item)} given={given} />
      </div>
    </div>
  );
}

function Asked({ item }: { item: RunDetail["answers"][number] }) {
  if (item.type === "context") return <Story text={item.content.story} secret={[]} />;
  if (item.type === "translation") {
    return (
      <p className="text-lg">
        {item.content.zh}（用 <span lang="en">{item.words[0]?.text}</span>）
      </p>
    );
  }
  const filled = item.given.type === "cloze" ? item.given.words : [];
  const parts = pieces(item.content.text);
  return (
    <Reading className="text-lg" secret={[]}>
      {parts.map((piece, i) => {
        if (!piece.marked) return <Words key={i}>{piece.text}</Words>;
        const mine = filled[parts.slice(0, i).filter((part) => part.marked).length];
        return mine === piece.text ? (
          <span key={i} className="text-good">
            {piece.text}
          </span>
        ) : (
          <span key={i}>
            <s className="text-bad">{mine}</s> <span className="text-good">{piece.text}</span>
          </span>
        );
      })}
    </Reading>
  );
}

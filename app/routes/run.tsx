import { useState } from "react";
import { pieces, QUESTION_NAMES, unmarked } from "../../shared/question.ts";
import { SITE } from "../../shared/site.ts";
import { api, ask, type RunDetail } from "../api.ts";
import { Story } from "../battle/questions.tsx";
import { Rate } from "../battle/rate.tsx";
import { Icon } from "../components/icon.tsx";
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

function Line({ name, children }: { name: string; children: React.ReactNode }) {
  return (
    <p className="mt-2">
      <span className="text-soft">{name}：</span>
      {children}
    </p>
  );
}

function Detail({ item }: { item: RunDetail["answers"][number] }) {
  const { given, correct, words } = item;
  const word = words[0]?.text ?? "";
  if (item.type === "context" && given.type === "context") {
    const { story, meaning, why } = item.content;
    return (
      <>
        <Story text={story} />
        <Line name={`${word} 在这里`}>{meaning}</Line>
        {!correct && <Line name="你选了">{given.choice}</Line>}
        <Line name="解析">{why}</Line>
      </>
    );
  }
  if (item.type === "cloze" && given.type === "cloze") {
    const parts = pieces(item.content.text);
    const mineAt = (i: number) =>
      given.words[parts.slice(0, i).filter((piece) => piece.marked).length];
    return (
      <>
        <p lang="en" className="text-lg">
          {parts.map((piece, i) => {
            if (!piece.marked) return piece.text;
            const mine = mineAt(i);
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
        </p>
        <Line name="译文">{item.content.zh}</Line>
      </>
    );
  }
  if (item.type === "translation" && given.type === "translation") {
    const { zh, en } = item.content;
    return (
      <>
        <p className="text-lg">{zh}</p>
        <Line name="目标单词">
          <span lang="en">{word}</span>
        </Line>
        <Line name="你写的">
          <span lang="en">{given.text}</span>
          <span className="ml-2 text-gold">{given.score} 分</span>
        </Line>
        {(given.fault ?? given.comment) !== undefined && (
          <Line name="点评">{given.fault ?? given.comment}</Line>
        )}
        <Line name="参考译文">
          <span lang="en">{unmarked(en)}</span>
        </Line>
      </>
    );
  }
  return null;
}

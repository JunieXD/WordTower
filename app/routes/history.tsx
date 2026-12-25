import { Link } from "react-router";
import { SITE } from "../../shared/site.ts";
import { type Answered, api, ask, type RunSummary } from "../api.ts";
import { AnswerList } from "../battle/answers.tsx";
import { Icon } from "../components/icon.tsx";
import { type Page, usePages } from "../components/pages.ts";
import { dayIn, runTitle, when } from "../components/run.tsx";
import { Button, ButtonLink, PageTitle, Panel, Search } from "../components/ui.tsx";
import { signedIn } from "../session.ts";
import type { Route } from "./+types/history.ts";

export const meta: Route.MetaFunction = () => [{ title: `历史记录 - ${SITE}` }];

async function runsFrom(last?: RunSummary) {
  const { runs, more } = await ask(
    api.runs.$get({ query: { ...(last && { before: String(last.id) }) } }),
  );
  return { items: runs, more };
}

async function mistakesFrom(q: string, last?: Answered) {
  const { answers, more } = await ask(
    api.runs.mistakes.$get({
      query: { ...(q !== "" && { q }), ...(last && { before: last.answeredAt }) },
    }),
  );
  return { items: answers, more };
}

export async function clientLoader({ request }: Route.ClientLoaderArgs) {
  await signedIn(request);
  return new URL(request.url).searchParams.get("view") === "wrong"
    ? { mistakes: await mistakesFrom("") }
    : { runs: await runsFrom() };
}

export default function HistoryPage({ loaderData: { runs, mistakes } }: Route.ComponentProps) {
  const views = [
    { to: "?", name: "对局", on: runs !== undefined },
    { to: "?view=wrong", name: "错题", on: mistakes !== undefined },
  ];
  return (
    <>
      <PageTitle icon="scroll" parent="/profile">
        历史记录
      </PageTitle>
      <Panel className="p-0!">
        <nav aria-label="分类" className="grid grid-cols-2">
          {views.map(({ to, name, on }) => (
            <Link
              key={name}
              to={to}
              replace
              preventScrollReset
              aria-current={on ? "page" : undefined}
              className="tab flex min-h-13 items-center justify-center"
            >
              {name}
            </Link>
          ))}
        </nav>
        {runs && <Runs first={runs} />}
        {mistakes && <Mistakes first={mistakes} />}
      </Panel>
    </>
  );
}

function Runs({ first }: { first: Page<RunSummary> }) {
  const { items, more, busy, loadMore } = usePages(
    first,
    (_, last) => runsFrom(last),
    ({ id }) => id,
  );
  if (items.length === 0) {
    return (
      <div className="p-5">
        <p className="mb-5 text-soft">每一局的题目和答案会记录在这里。</p>
        <ButtonLink to="/combat">开始闯塔</ButtonLink>
      </div>
    );
  }
  return (
    <>
      <ul className="lined">
        {items.map((run) => (
          <li key={run.id}>
            <Link
              to={`/history/${run.id}`}
              className="group flex items-center gap-4 px-4 py-3 hover:bg-well focus-visible:outline-offset-0 sm:px-5"
            >
              <Icon name={run.day === null ? "tower" : "sun"} className="text-xl" />
              <div className="min-w-0 flex-1">
                <h2>
                  {runTitle(run)}
                  {run.open && <span className="ml-2 text-sm text-link">进行中</span>}
                </h2>
                <p className="text-sm text-soft">
                  {when(run.startedAt)}，答对 {run.correct}/{run.answers}
                </p>
              </div>
              <span className="shrink-0 text-lg">第 {run.floor} 层</span>
              <Icon name="next" className="text-soft group-hover:text-ink" />
            </Link>
          </li>
        ))}
      </ul>
      {more && <More busy={busy} onClick={loadMore} />}
    </>
  );
}

// What they got wrong in all of their runs.
function Mistakes({ first }: { first: Page<Answered> }) {
  const { items, more, failed, busy, loadMore, looking, look } = usePages(
    first,
    mistakesFrom,
    ({ runId, no }) => `${runId}:${no}`,
  );
  if (first.items.length === 0) {
    return <p className="p-5 text-soft">答错的题目会汇总在这里，可以随时查看解析。</p>;
  }
  return (
    <>
      <div className="p-4 sm:px-5">
        <Search label="搜索单词或释义" value={looking} onChange={look} />
      </div>
      {items.length === 0 ? (
        <p className="px-4 pb-5 text-soft sm:px-5">
          {failed ? "搜索失败，请重试。" : "没有符合条件的题目。"}
        </p>
      ) : (
        <div className="border-t-[length:var(--u)] border-line">
          <AnswerList answers={items} end={({ answeredAt }) => dayIn(answeredAt)} />
        </div>
      )}
      {more && <More busy={busy} failed={failed} onClick={loadMore} />}
    </>
  );
}

const More = ({
  failed = false,
  ...props
}: {
  busy: boolean;
  failed?: boolean;
  onClick: () => void;
}) => (
  <div className="p-4 sm:px-5">
    <Button look="plain" className="w-full" {...props}>
      {failed ? "重试" : "加载更多"}
    </Button>
  </div>
);

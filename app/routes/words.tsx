import { useEffect, useState } from "react";
import { Link } from "react-router";
import { SITE } from "../../shared/site.ts";
import { type Answered, api, ask, messageOf, type MetWords } from "../api.ts";
import { Detail } from "../battle/detail.tsx";
import { usePages } from "../components/pages.ts";
import { when } from "../components/run.tsx";
import { toast } from "../components/toast.tsx";
import { Button, ButtonLink, PageTitle, Panel, Search, Verdict } from "../components/ui.tsx";
import { WordRow } from "../components/word.tsx";
import { signedIn } from "../session.ts";
import type { Route } from "./+types/words.ts";

export const meta: Route.MetaFunction = () => [{ title: `已学单词 - ${SITE}` }];

type Standing = keyof MetWords["counts"];
const PARTS: { only?: Standing; name: string; none: string }[] = [
  { name: "全部", none: "闯塔时遇到的单词会记录在这里。" },
  { only: "due", name: "待复习", none: "目前没有需要复习的单词。" },
  { only: "going", name: "学习中", none: "目前没有学习中的单词。" },
  { only: "firm", name: "已掌握", none: "复习间隔超过三周的单词会显示在这里。" },
];

const partOf = (url: string) => {
  const only = new URL(url).searchParams.get("only");
  return PARTS.find((part) => part.only === only) ?? PARTS[0];
};

const page = (only: Standing | undefined, q = "", last?: MetWords["words"][number]) =>
  ask(
    api.words.met.$get({
      query: {
        ...(only && { only }),
        ...(q !== "" && { q }),
        ...(last && { after: String(last.id), due: last.dueAt }),
      },
    }),
  );

export async function clientLoader({ request }: Route.ClientLoaderArgs) {
  await signedIn(request);
  const only = partOf(request.url)?.only;
  return { only, met: await page(only) };
}

export default function WordsPage({ loaderData: { only, met } }: Route.ComponentProps) {
  const { due, going, firm } = met.counts;
  const counts = { due, going, firm, all: due + going + firm };
  return (
    <>
      <PageTitle icon="book" parent="/profile">
        已学单词
      </PageTitle>
      <Panel className="p-0!">
        <nav aria-label="分类" className="grid grid-cols-4">
          {PARTS.map((part) => (
            <Link
              key={part.name}
              to={part.only ? `?only=${part.only}` : "?"}
              replace
              preventScrollReset
              aria-current={part.only === only ? "page" : undefined}
              className="tab flex min-h-16 flex-col items-center justify-center gap-1"
            >
              <span className="text-lg leading-none">{counts[part.only ?? "all"]}</span>
              <span className="text-sm">{part.name}</span>
            </Link>
          ))}
        </nav>
        {only === "due" && due > 0 && (
          <div className="flex items-center justify-between gap-4 border-b-[length:var(--u)] border-line p-5">
            <p>闯塔时会优先考查这些单词。</p>
            <ButtonLink to="/combat">开始闯塔</ButtonLink>
          </div>
        )}
        <List key={only} only={only} first={met} />
      </Panel>
    </>
  );
}

// With fewer than this they are all in sight.
const FEW = 12;

function List({ only, first }: { only: Standing | undefined; first: MetWords }) {
  const {
    items: words,
    more,
    failed,
    busy,
    loadMore,
    looking,
    look,
  } = usePages(
    { items: first.words, more: first.more },
    async (q, last) => {
      const next = await page(only, q, last);
      return { items: next.words, more: next.more };
    },
    ({ id }) => id,
  );

  if (first.words.length === 0) {
    return <p className="p-5 text-soft">{PARTS.find((part) => part.only === only)?.none}</p>;
  }
  return (
    <div className="px-5 pb-5">
      {first.words.length > FEW && (
        <div className="pt-4 pb-2">
          <Search label="搜索单词或释义" value={looking} onChange={look} />
        </div>
      )}
      {words.length === 0 && (
        <p className="pt-3 text-soft">{failed ? "搜索失败，请重试。" : "没有符合条件的单词。"}</p>
      )}
      <ul className="lined">
        {words.map((word) => (
          <WordRow
            key={word.id}
            word={word}
            stands={
              <p>
                {word.lapses > 0 && `遗忘 ${word.lapses} 次`}
                {/* Where all of them are, there is no need to say so of each. */}
                {only !== "due" && (
                  <>
                    {word.lapses > 0 && "，"}
                    <span className={word.standing === "due" ? "text-gold" : ""}>
                      {backIn(word)}
                    </span>
                  </>
                )}
              </p>
            }
            details={<Met wordId={word.id} />}
          />
        ))}
      </ul>
      {more && (
        <Button look="plain" className="mt-3 w-full" busy={busy} onClick={loadMore}>
          {failed ? "重试" : "加载更多"}
        </Button>
      )}
    </div>
  );
}

// The last few questions they had about a word.
function Met({ wordId }: { wordId: number }) {
  const [answers, setAnswers] = useState<Answered[] | null>(null);
  useEffect(() => {
    async function load() {
      try {
        setAnswers(await ask(api.words.met[":id"].$get({ param: { id: String(wordId) } })));
      } catch (error) {
        toast(messageOf(error), "bad");
      }
    }
    void load();
  }, [wordId]);
  return answers?.map((item) => (
    <article key={item.answeredAt} className="mb-4 border-l-[length:var(--u)] border-line pl-4">
      <p className="mb-2 iconed text-sm text-soft">
        <Verdict right={item.correct} />
        {when(item.answeredAt)}，{item.correct ? "回答正确" : "回答错误"}
      </p>
      <Detail item={item} />
    </article>
  ));
}

const DAY = 86_400_000;

// When a word comes back.
function backIn({ standing, dueAt }: MetWords["words"][number]) {
  if (standing === "due") return "待复习";
  const days = (Date.parse(dueAt) - Date.now()) / DAY;
  // It waits until they learn from a library with it again.
  if (days <= 0) return "未在学习";
  if (days < 1) return "一天内复习";
  return days < 60 ? `${Math.round(days)} 天后复习` : `${Math.round(days / 30)} 个月后复习`;
}

import { useEffect, useState } from "react";
import { Link } from "react-router";
import { SITE } from "../../shared/site.ts";
import { type Answered, api, ask, messageOf, type MetWords } from "../api.ts";
import { Detail } from "../battle/detail.tsx";
import { Icon } from "../components/icon.tsx";
import { when } from "../components/run-title.ts";
import { toast } from "../components/toast.tsx";
import { Button, ButtonLink, PageTitle, Panel } from "../components/ui.tsx";
import { WordRow } from "../components/word.tsx";
import { signedIn } from "../session.ts";
import type { Route } from "./+types/words.ts";

export const meta: Route.MetaFunction = () => [{ title: `学过的词 - ${SITE}` }];

type Standing = keyof MetWords["counts"];
const PARTS: { only?: Standing; name: string; none: string }[] = [
  { name: "全部", none: "闯塔时遇到的词都会记在这里。" },
  { only: "due", name: "该复习", none: "该复习的都复习完了，去认识几个新词吧。" },
  { only: "going", name: "在记", none: "没有正在记的词。" },
  { only: "firm", name: "记牢了", none: "隔三周还忘不掉的词会到这里来。" },
];

const partOf = (url: string) => {
  const only = new URL(url).searchParams.get("only");
  return PARTS.find((part) => part.only === only) ?? PARTS[0];
};

const page = (only: Standing | undefined, skip = 0) =>
  ask(api.words.met.$get({ query: { ...(only && { only }), skip: String(skip) } }));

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
      <PageTitle icon="book">学过的词</PageTitle>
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
            <p>闯塔时先考这些词。</p>
            <ButtonLink to="/combat">去闯塔</ButtonLink>
          </div>
        )}
        <List key={only} only={only} first={met} />
      </Panel>
    </>
  );
}

function List({ only, first }: { only: Standing | undefined; first: MetWords }) {
  const [{ words, more }, setShown] = useState(first);
  const [busy, setBusy] = useState(false);

  async function loadMore() {
    setBusy(true);
    try {
      const next = await page(only, words.length);
      const there = new Set(words.map((word) => word.id));
      setShown({
        ...next,
        // One may have moved here from the part before since that was loaded.
        words: [...words, ...next.words.filter((word) => !there.has(word.id))],
      });
    } catch (error) {
      toast(messageOf(error), true);
    } finally {
      setBusy(false);
    }
  }

  if (words.length === 0) {
    return <p className="p-5 text-soft">{PARTS.find((part) => part.only === only)?.none}</p>;
  }
  return (
    <div className="px-5 pb-5">
      <ul className="[&>li:first-child]:border-t-0">
        {words.map((word) => (
          <WordRow key={word.id} word={word} details={<Met wordId={word.id} />}>
            <p className="text-right text-sm text-soft">
              {/* Where all of them are, there is no need to say so of each. */}
              {only !== "due" && (
                <span className={word.standing === "due" ? "text-gold" : ""}>{backIn(word)}</span>
              )}
              {word.lapses > 0 && <span className="block">忘过 {word.lapses} 次</span>}
            </p>
          </WordRow>
        ))}
      </ul>
      {more && (
        <Button look="plain" className="mt-3 w-full" busy={busy} onClick={() => void loadMore()}>
          更多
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
        toast(messageOf(error), true);
      }
    }
    void load();
  }, [wordId]);
  return answers?.map((item) => (
    <article key={item.answeredAt} className="mb-4 border-l-[length:var(--u)] border-line pl-4">
      <p className="mb-2 flex items-center gap-[0.6em] text-sm text-soft">
        <Icon
          name={item.correct ? "check" : "close"}
          className={item.correct ? "text-good" : "text-bad"}
        />
        {when(item.answeredAt)}，{item.correct ? "答对了" : "没答对"}
      </p>
      <Detail item={item} />
    </article>
  ));
}

const DAY = 86_400_000;

// When a word comes back.
function backIn({ standing, dueAt }: MetWords["words"][number]) {
  if (standing === "due") return "该复习了";
  const days = (Date.parse(dueAt) - Date.now()) / DAY;
  // It waits until they learn from a library with it again.
  if (days <= 0) return "没在背";
  if (days < 1) return "一天内再来";
  return days < 60 ? `${Math.round(days)} 天后再来` : `${Math.round(days / 30)} 个月后再来`;
}

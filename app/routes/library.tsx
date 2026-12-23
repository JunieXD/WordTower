import { useDeferredValue, useEffect, useState } from "react";
import { useBlocker, useNavigate } from "react-router";
import { FEWEST_WORDS } from "../../shared/battle.ts";
import { MOST_WORDS } from "../../shared/limits.ts";
import { SITE } from "../../shared/site.ts";
import { api, ask, messageOf, type Word } from "../api.ts";
import { Confirm, useConfirm } from "../components/dialog.tsx";
import { Icon } from "../components/icon.tsx";
import { toast } from "../components/toast.tsx";
import { Button, Field, inputClass, Notice, PageTitle, Panel } from "../components/ui.tsx";
import { signedIn } from "../session.ts";
import type { Route } from "./+types/library.ts";

export const meta: Route.MetaFunction = () => [{ title: `编辑词库 - ${SITE}` }];

export async function clientLoader({ request, params }: Route.ClientLoaderArgs) {
  await signedIn(request);
  return ask(api.libraries[":id"].$get({ param: { id: params.id } }));
}

const SHOWN = 100;

export default function EditLibrary({ loaderData: library }: Route.ComponentProps) {
  const navigate = useNavigate();
  const { confirm, asking } = useConfirm();
  const [name, setName] = useState(library.name);
  const [description, setDescription] = useState(library.description);
  const [words, setWords] = useState<Word[]>(library.words);
  const [busy, setBusy] = useState(false);
  const [recognizing, setRecognizing] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const has = new Set(words.map((word) => word.id));

  const changed =
    name !== library.name ||
    description !== library.description ||
    words.length !== library.words.length ||
    library.words.some((word) => !has.has(word.id));
  const blocker = useBlocker(changed && !saved);

  function add(more: Word[]) {
    // The list may have changed since they were asked for.
    setWords((list) => {
      const there = new Set(list.map((word) => word.id));
      return [...more.filter((word) => !there.has(word.id)), ...list];
    });
  }

  async function save() {
    setBusy(true);
    setFailure(null);
    try {
      await ask(
        api.libraries[":id"].$put({
          param: { id: String(library.id) },
          json: { name, description, wordIds: words.map((word) => word.id) },
        }),
      );
      setSaved(true);
      toast("保存好了");
    } catch (error) {
      setFailure(messageOf(error));
      setBusy(false);
    }
  }
  // Leaves once the page knows there is nothing to lose any more.
  useEffect(() => {
    if (saved) void navigate("/library");
  }, [saved, navigate]);

  async function remove() {
    const yes = await confirm({
      title: `删掉“${library.name}”？`,
      text: "词库和里面的词都会删掉，不能恢复。学过的进度还在。",
      yes: "删掉",
      danger: true,
    });
    if (!yes) return;
    try {
      await ask(api.libraries[":id"].$delete({ param: { id: String(library.id) } }));
      setSaved(true);
      toast("删掉了");
    } catch (error) {
      toast(messageOf(error), true);
    }
  }

  return (
    <>
      <PageTitle
        icon="book"
        action={
          <Button look="danger" size="sm" disabled={busy} onClick={() => void remove()}>
            删除词库
          </Button>
        }
      >
        编辑词库
      </PageTitle>
      {/* What is typed while it is being saved would be lost. */}
      <fieldset disabled={busy} className="grid gap-6">
        <Panel className="grid gap-5">
          <Field
            label="名字"
            value={name}
            maxLength={30}
            onChange={(event) => setName(event.target.value)}
          />
          <Field
            label="描述（可以不写）"
            value={description}
            maxLength={200}
            onChange={(event) => setDescription(event.target.value)}
          />
        </Panel>
        <AddWords has={has} onAdd={add} recognizing={recognizing} onRecognizing={setRecognizing} />
        <WordList
          words={words}
          onRemove={(id) => setWords((list) => list.filter((word) => word.id !== id))}
        />
      </fieldset>
      {changed && (
        <div className="rise sticky bottom-[calc(4rem+env(safe-area-inset-bottom))] z-10 mt-6 grid gap-3 py-4 lg:bottom-0">
          {failure !== null && <Notice bad>{failure}</Notice>}
          <Button
            size="lg"
            busy={busy}
            disabled={name.trim() === "" || recognizing}
            onClick={() => void save()}
          >
            保存，共 {words.length} 个词
          </Button>
        </div>
      )}
      {asking}
      {blocker.state === "blocked" && (
        <Confirm
          title="还没有保存"
          text="离开的话，刚才的改动就没有了。"
          yes="离开"
          danger
          onAnswer={(yes) => (yes ? blocker.proceed() : blocker.reset())}
        />
      )}
    </>
  );
}

const firstMeaning = (word: Word) => word.meaning.split("\n")[0] ?? "";

type Recognizing = { recognizing: boolean; onRecognizing: (is: boolean) => void };

function AddWords({
  has,
  onAdd,
  ...rest
}: { has: Set<number>; onAdd: (words: Word[]) => void } & Recognizing) {
  const [many, setMany] = useState(false);
  return (
    <Panel>
      <div className="mb-3 flex items-center justify-between gap-3">
        <h2 className="text-lg">加词</h2>
        <button type="button" onClick={() => setMany(!many)} className="linked p-1">
          {many ? "一个一个找" : "粘贴一整批"}
        </button>
      </div>
      {many ? <AddMany onAdd={onAdd} {...rest} /> : <Find has={has} onAdd={onAdd} />}
    </Panel>
  );
}

function Find({ has, onAdd }: { has: Set<number>; onAdd: (words: Word[]) => void }) {
  const [text, setText] = useState("");
  const [found, setFound] = useState<{ q: string; words: Word[] } | null>(null);
  const q = text.trim();

  useEffect(() => {
    if (q === "") return undefined;
    let late = false;
    async function find() {
      try {
        const words = await ask(api.words.$get({ query: { q } }));
        if (!late) setFound({ q, words });
      } catch (error) {
        if (!late) toast(messageOf(error), true);
      }
    }
    const timer = setTimeout(() => void find(), 180);
    return () => {
      late = true;
      clearTimeout(timer);
    };
  }, [q]);

  return (
    <>
      <div className="relative">
        <input
          type="search"
          value={text}
          maxLength={40}
          aria-label="找单词"
          placeholder="输入英文单词"
          autoCapitalize="none"
          spellCheck={false}
          onChange={(event) => setText(event.target.value)}
          className={`${inputClass} pl-11`}
        />
        <Icon
          name="search"
          className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-soft"
        />
      </div>
      {q !== "" && found && (
        <ul className="mt-3">
          {found.words.map((word) => (
            <li
              key={word.id}
              className="flex items-center gap-3 border-t-[length:var(--u)] border-line py-2.5"
            >
              <div className="min-w-0 flex-1">
                <p lang="en">{word.text}</p>
                <p className="truncate text-sm text-soft lg:text-base">
                  {!word.asked && <span className="text-gold">还没有题，不会考到。</span>}
                  {firstMeaning(word)}
                </p>
              </div>
              <Button
                size="sm"
                look="plain"
                disabled={has.has(word.id)}
                aria-label={`加上 ${word.text}`}
                onClick={() => onAdd([word])}
              >
                {has.has(word.id) ? "已经有了" : <Icon name="plus" />}
              </Button>
            </li>
          ))}
          {found.words.length === 0 && <li className="py-3 text-soft">词典里没有“{found.q}”。</li>}
        </ul>
      )}
    </>
  );
}

function AddMany({
  onAdd,
  recognizing,
  onRecognizing,
}: { onAdd: (words: Word[]) => void } & Recognizing) {
  const [text, setText] = useState("");
  const [missing, setMissing] = useState<string[] | null>(null);
  const typed = text.match(/[A-Za-z]+(?:[-'’.][A-Za-z]+)*/g) ?? [];

  async function recognize() {
    onRecognizing(true);
    try {
      const result = await ask(api.words.recognize.$post({ json: { words: typed } }));
      onAdd(result.found);
      setMissing(result.missing);
      setText("");
      toast(`加了 ${result.found.length} 个词`);
    } catch (error) {
      toast(messageOf(error), true);
    } finally {
      onRecognizing(false);
    }
  }

  return (
    <form
      className="grid gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        void recognize();
      }}
    >
      <textarea
        rows={6}
        value={text}
        aria-label="要加的单词"
        placeholder="把单词表或一段英文贴进来，变形的词会认成原形"
        autoCapitalize="none"
        spellCheck={false}
        onChange={(event) => setText(event.target.value)}
        className={`${inputClass} resize-y`}
      />
      <div>
        <Button type="submit" look="plain" busy={recognizing} disabled={typed.length === 0}>
          {typed.length === 0 ? "加进来" : `识别 ${typed.length} 个词`}
        </Button>
      </div>
      {missing && missing.length > 0 && (
        <Notice>
          词典里没有这 {missing.length} 个：{missing.slice(0, 30).join("、")}
          {missing.length > 30 && "……"}
        </Notice>
      )}
    </form>
  );
}

function WordList({ words, onRemove }: { words: Word[]; onRemove: (id: number) => void }) {
  const [filter, setFilter] = useState("");
  const [all, setAll] = useState(false);
  const wanted = useDeferredValue(filter.trim().toLowerCase());
  const matching =
    wanted === ""
      ? words
      : words.filter((w) => w.text.toLowerCase().includes(wanted) || w.meaning.includes(wanted));
  const shown = all ? matching : matching.slice(0, SHOWN);
  return (
    <Panel>
      <h2 className="mb-3 text-lg">词库里的词（{words.length}）</h2>
      {words.length > 12 && (
        <input
          type="search"
          value={filter}
          aria-label="在词库里找"
          placeholder="在词库里找"
          onChange={(event) => setFilter(event.target.value)}
          className={`${inputClass} mb-3`}
        />
      )}
      {words.length === 0 && (
        <p className="text-soft">
          还没有词，用上面的方法加几个。至少 {FEWEST_WORDS} 个才能闯塔，最多 {MOST_WORDS} 个。
        </p>
      )}
      <ul>
        {shown.map((word) => (
          <li
            key={word.id}
            className="flex items-center gap-3 border-t-[length:var(--u)] border-line py-2.5"
          >
            <div className="min-w-0 flex-1">
              <p lang="en">{word.text}</p>
              <p className="truncate text-sm text-soft lg:text-base">
                {!word.asked && <span className="text-gold">还没有题，不会考到。</span>}
                {firstMeaning(word)}
              </p>
            </div>
            <button
              type="button"
              aria-label={`去掉 ${word.text}`}
              onClick={() => onRemove(word.id)}
              className="p-2 text-soft hover:text-bad"
            >
              <Icon name="close" />
            </button>
          </li>
        ))}
      </ul>
      {matching.length > shown.length && (
        <Button look="plain" size="sm" className="mt-3" onClick={() => setAll(true)}>
          显示全部 {matching.length} 个
        </Button>
      )}
    </Panel>
  );
}

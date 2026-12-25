import { useEffect, useState } from "react";
import { api, ask, messageOf, type Word } from "../api.ts";
import { Icon } from "../components/icon.tsx";
import { toast } from "../components/toast.tsx";
import { Button, inputClass, Notice, Panel } from "../components/ui.tsx";
import { WordRow } from "../components/word.tsx";
import { remarkOn } from "./list.tsx";

type Recognizing = { recognizing: boolean; onRecognizing: (is: boolean) => void };

// Finds words for a library, one by one or a whole list at once.
export function AddWords({
  has,
  onAdd,
  ...rest
}: { has: Set<number>; onAdd: (words: Word[]) => void } & Recognizing) {
  const [many, setMany] = useState(false);
  return (
    <Panel>
      <div className="mb-3 flex items-center justify-between gap-3">
        <h2 className="text-lg">添加单词</h2>
        <button type="button" onClick={() => setMany(!many)} className="linked p-1">
          {many ? "逐个查找" : "批量添加"}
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
        if (!late) toast(messageOf(error), "bad");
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
          aria-label="查找单词"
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
        <ul className="lined mt-3">
          {found.words.map((word) => (
            <WordRow key={word.id} word={word} remark={remarkOn(word)}>
              <Button
                size="sm"
                look="plain"
                disabled={has.has(word.id)}
                aria-label={`添加 ${word.text}`}
                onClick={() => onAdd([word])}
              >
                {has.has(word.id) ? "已添加" : <Icon name="plus" />}
              </Button>
            </WordRow>
          ))}
          {found.words.length === 0 && <li className="py-3 text-soft">词典未收录“{found.q}”。</li>}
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
  // Not the Chinese of a list with meanings, which are letters too.
  const typed = text.match(/\p{Script=Latin}+(?:[-'’.]\p{Script=Latin}+)*/gu) ?? [];

  async function recognize() {
    onRecognizing(true);
    try {
      const result = await ask(api.words.recognize.$post({ json: { words: typed } }));
      onAdd(result.found);
      setMissing(result.missing);
      setText("");
      toast(`已添加 ${result.found.length} 个单词`);
    } catch (error) {
      toast(messageOf(error), "bad");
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
        aria-label="要添加的单词"
        placeholder="粘贴单词表或英文文章，单词的变形会识别为原形"
        autoCapitalize="none"
        spellCheck={false}
        onChange={(event) => setText(event.target.value)}
        className={`${inputClass} resize-y`}
      />
      <div>
        <Button type="submit" look="plain" busy={recognizing} disabled={typed.length === 0}>
          {typed.length === 0 ? "添加" : `识别 ${typed.length} 个单词`}
        </Button>
      </div>
      {missing && missing.length > 0 && (
        <Notice>
          以下 {missing.length} 个词未收录：{missing.slice(0, 30).join("、")}
          {missing.length > 30 && "……"}
        </Notice>
      )}
    </form>
  );
}

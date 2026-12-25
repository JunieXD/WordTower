import { useDeferredValue, useState } from "react";
import { FEWEST_WORDS } from "../../shared/battle.ts";
import { MOST_WORDS } from "../../shared/limits.ts";
import type { Word } from "../api.ts";
import { Icon } from "../components/icon.tsx";
import { Button, inputClass, Panel } from "../components/ui.tsx";
import { WordRow } from "../components/word.tsx";

const SHOWN = 100;

export const remarkOn = (word: Word) =>
  !word.asked && <span className="text-gold">暂无题目，不会考到。</span>;

// The words of a library, to look through and to take out.
export function WordList({ words, onRemove }: { words: Word[]; onRemove: (id: number) => void }) {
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
      <h2 className="mb-3 text-lg">词库中的单词（{words.length}）</h2>
      {words.length > 12 && (
        <input
          type="search"
          value={filter}
          aria-label="在词库中查找"
          placeholder="在词库中查找"
          onChange={(event) => setFilter(event.target.value)}
          className={`${inputClass} mb-3`}
        />
      )}
      {words.length === 0 && (
        <p className="text-soft">
          词库中暂无单词，请使用上面的方法添加。至少 {FEWEST_WORDS} 个单词才能闯塔，最多{" "}
          {MOST_WORDS} 个。
        </p>
      )}
      <ul className="lined">
        {shown.map((word) => (
          <WordRow key={word.id} word={word} remark={remarkOn(word)}>
            <button
              type="button"
              aria-label={`移除 ${word.text}`}
              onClick={() => onRemove(word.id)}
              className="-mr-2 grid size-11 place-items-center text-soft hover:text-bad"
            >
              <Icon name="close" />
            </button>
          </WordRow>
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

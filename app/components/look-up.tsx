import { use, useEffect, useState } from "react";
import { api, ask, messageOf, type Sense } from "../api.ts";
import { InQuestion } from "./hold.ts";
import { Meanings, WordHead } from "./word.tsx";

// Said of the word a question is about.
export const NotYet = () => <p>作答后才能查看这个单词的释义。</p>;

// As many as fit.
const MOST = 2;

// What a word in a text means, whatever form it stands there in.
export function LookUp({ word, secret }: { word: string; secret: string[] }) {
  const [found, setFound] = useState<Sense[] | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const question = use(InQuestion);
  useEffect(() => {
    let late = false;
    async function look() {
      try {
        const query = { word, ...(question !== undefined && { question: String(question) }) };
        const senses = await ask(api.words.look.$get({ query }));
        if (!late) setFound(senses);
      } catch (error) {
        if (!late) setFailure(messageOf(error));
      }
    }
    void look();
    return () => {
      late = true;
    };
  }, [word, question]);

  if (failure !== null) return <p className="text-bad">{failure}</p>;
  if (!found) return <p className="text-soft">正在查询</p>;
  if (found.length === 0) {
    return (
      <p className="text-soft">
        {/^\p{Lu}/u.test(word) ? "词典未收录，可能是专有名词。" : "词典未收录该单词。"}
      </p>
    );
  }
  // In whatever form it stands there: "made" gives away "make".
  if (found.some(({ text }) => secret.some((one) => one.toLowerCase() === text.toLowerCase()))) {
    return <NotYet />;
  }
  return (
    <div className="grid gap-3">
      {found.slice(0, MOST).map((sense) => (
        <div key={sense.id}>
          <p>
            <WordHead word={sense} />
          </p>
          <Meanings of={sense.meaning} most={3} />
          {sense.noted && (
            <p className="mt-1.5 text-sm text-soft">
              已加入生词本{!sense.asked && "，该单词暂无题目"}
            </p>
          )}
        </div>
      ))}
    </div>
  );
}

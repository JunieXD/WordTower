import { use, useEffect, useState } from "react";
import { api, ask, messageOf, type Sense } from "../api.ts";
import { isGuest } from "../session.ts";
import { InQuestion } from "./hold.ts";
import { Icon } from "./icon.tsx";
import { toast } from "./toast.tsx";
import { Button } from "./ui.tsx";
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
          <div className="flex items-start justify-between gap-3">
            <p>
              <WordHead word={sense} />
            </p>
            {!isGuest() && <Note sense={sense} />}
          </div>
          <Meanings of={sense.meaning} most={3} />
        </div>
      ))}
    </div>
  );
}

// Puts a word into the notebook, one of their libraries, to be asked about soon.
function Note({ sense: { id, text, asked, noted } }: { sense: Sense }) {
  const [state, setState] = useState<"plus" | "hourglass" | "check">(noted ? "check" : "plus");
  async function note() {
    setState("hourglass");
    try {
      await ask(api.libraries.notebook[":id"].$put({ param: { id: String(id) } }));
      setState("check");
      toast(asked ? "已加入生词本，闯塔时会考到" : "已加入生词本，该单词暂无题目");
    } catch (error) {
      setState("plus");
      toast(messageOf(error), "bad");
    }
  }
  return (
    <Button
      size="sm"
      look="plain"
      disabled={state !== "plus"}
      aria-label={state === "check" ? `${text} 已在生词本中` : `将 ${text} 加入生词本`}
      onClick={() => void note()}
    >
      <Icon name={state} />
    </Button>
  );
}

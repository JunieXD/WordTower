import { useEffect, useState } from "react";
import { api, ask, messageOf, type Sense } from "../api.ts";
import { isGuest } from "../session.ts";
import { Icon } from "./icon.tsx";
import { toast } from "./toast.tsx";
import { Button } from "./ui.tsx";
import { Meanings, WordHead } from "./word.tsx";

// Said of the word a question is about.
export const NotYet = () => <p>先猜猜它的意思，答完就能查。</p>;

// As many as fit.
const MOST = 2;

// What a word in a text means, whatever form it stands there in.
export function LookUp({ word, secret }: { word: string; secret: string[] }) {
  const [found, setFound] = useState<Sense[] | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  useEffect(() => {
    let late = false;
    async function look() {
      try {
        const senses = await ask(api.words.look.$get({ query: { word } }));
        if (!late) setFound(senses);
      } catch (error) {
        if (!late) setFailure(messageOf(error));
      }
    }
    void look();
    return () => {
      late = true;
    };
  }, [word]);

  if (failure !== null) return <p className="text-bad">{failure}</p>;
  if (!found) return <p className="text-soft">正在查</p>;
  if (found.length === 0) {
    return (
      <p className="text-soft">
        {/^\p{Lu}/u.test(word) ? "词典里没有，多半是名字。" : "词典里没有这个词。"}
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
      toast(asked ? "记到生词本了，闯塔时会考到" : "记到生词本了，它还没有题");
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
      aria-label={state === "check" ? `${text} 在生词本里` : `把 ${text} 记到生词本`}
      onClick={() => void note()}
    >
      <Icon name={state} />
    </Button>
  );
}

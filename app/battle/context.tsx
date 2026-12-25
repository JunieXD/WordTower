import { useState } from "react";
import { Icon } from "../components/icon.tsx";
import { Story } from "../components/reading.tsx";
import { Panel } from "../components/ui.tsx";
import { WordHead } from "../components/word.tsx";
import { KeyHint, Options, type Props, Stage } from "./stage.tsx";

// What a word means in a story.
export function Context({ question, busy, result, hint, sheet, onAnswer }: Props<"context">) {
  const [chosen, setChosen] = useState<string | null>(null);
  const right = result?.solution.type === "context" ? result.solution.meaning : null;
  const mine = result?.given.type === "context" ? result.given.choice : chosen;

  const isOut = (option: string) => hint?.type === "context" && hint.out.includes(option);
  // Pressed, and on its way to the server.
  const sent = (option: string) => busy && option === chosen;
  function lookOf(option: string) {
    if (right === null) return sent(option) ? "key-main" : isOut(option) ? "opacity-35" : "";
    if (option === right) return "key-right";
    return option === mine ? "key-wrong" : "opacity-45";
  }

  return (
    <Stage sheet={sheet}>
      <Panel>
        <Story text={question.story} secret={result === null ? [question.word] : []} />
      </Panel>
      {/* In sight at the bottom while a long story scrolls behind them; once it is answered they go
          with the story. */}
      <div
        className={`-mx-4 mt-auto px-4 pb-4 sm:-mx-6 sm:px-6 md:mt-0 ${result === null ? "walled sticky bottom-0 pt-1" : ""}`}
      >
        <Options
          prompt={
            <>
              <WordHead
                word={{ text: question.word, phonetic: question.phonetic }}
                className="text-gold"
              />
              <span className="whitespace-nowrap">在文中意为：</span>
            </>
          }
        >
          {question.options.map((option, i) => (
            <button
              key={option}
              type="button"
              data-key={i + 1}
              disabled={busy || result !== null || isOut(option)}
              onClick={() => {
                setChosen(option);
                onAnswer({ type: "context", choice: option });
              }}
              className={`key flex min-h-15 items-center gap-3 px-4 py-2 text-left text-lg leading-tight ${lookOf(option)}`}
            >
              <KeyHint>{i + 1}</KeyHint>
              {option}
              {sent(option) && <Icon name="hourglass" className="late ml-auto" />}
            </button>
          ))}
        </Options>
      </div>
    </Stage>
  );
}

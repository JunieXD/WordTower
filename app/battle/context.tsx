import { useEffect, useState } from "react";
import { Icon } from "../components/icon.tsx";
import { Story } from "../components/reading.tsx";
import { WordHead } from "../components/word.tsx";
import { KeyHint, optionClass, Options, Paper, type Props, Stage } from "./stage.tsx";

// Whoever presses the button before it twice doesn't mean to choose what then stands in its place.
const TOO_SOON = 350;

// What a word means in a story.
export function Context({ question, busy, result, hint, pace, sheet, onAnswer }: Props<"context">) {
  const [chosen, setChosen] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setOpen(true), TOO_SOON);
    return () => clearTimeout(timer);
  }, []);

  const isOut = (option: string) => hint?.type === "context" && hint.out.includes(option);
  // Pressed, and on its way to the server.
  const sent = (option: string) => busy && option === chosen;

  return (
    <Stage
      pace={pace}
      sheet={sheet}
      keys={
        <>
          <p className="mb-2">
            <WordHead
              word={{ text: question.word, phonetic: question.phonetic }}
              className="text-gold"
            />
            <span className="whitespace-nowrap">在文中意为：</span>
          </p>
          <Options>
            {question.options.map((option, i) => (
              <button
                key={option}
                type="button"
                data-key={i + 1}
                disabled={!open || busy || isOut(option)}
                onClick={() => {
                  setChosen(option);
                  onAnswer({ type: "context", choice: option });
                }}
                className={`${optionClass} ${sent(option) ? "key-main" : isOut(option) ? "opacity-35" : ""}`}
              >
                <KeyHint>{i + 1}</KeyHint>
                {option}
                {sent(option) && <Icon name="hourglass" className="late ml-auto" />}
              </button>
            ))}
          </Options>
        </>
      }
    >
      <Paper>
        <Story text={question.story} secret={result === null ? [question.word] : []} />
      </Paper>
    </Stage>
  );
}

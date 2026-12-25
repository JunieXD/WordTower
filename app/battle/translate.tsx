import { useEffect, useState } from "react";
import { Button, inputClass, Panel } from "../components/ui.tsx";
import { WordHead } from "../components/word.tsx";
import { keep, kept } from "../kept.ts";
import { Foot, type Props, Stage } from "./stage.tsx";

// Survives a reload.
const draftKey = (id: number) => `draft:${id}`;
const keepDraft = (id: number, text: string) =>
  keep(draftKey(id), text === "" ? null : text, "sessionStorage");

// A sentence to say in English, with a certain word.
export function Translate({ question, busy, result, hint, sheet, onAnswer }: Props<"translation">) {
  const [text, setText] = useState(() => kept(draftKey(question.id), "sessionStorage") ?? "");
  const empty = text.trim() === "";
  const answered = result !== null;
  useEffect(() => {
    if (answered) keepDraft(question.id, "");
  }, [answered, question.id]);
  const submit = () => {
    if (!empty) onAnswer({ type: "translation", text: text.trim() });
  };
  return (
    <Stage
      sheet={sheet}
      foot={
        <Foot>
          <Button
            size="lg"
            className="w-full md:w-auto"
            busy={busy}
            disabled={empty}
            onClick={submit}
          >
            {busy ? "正在批改" : "提交"}
          </Button>
        </Foot>
      }
    >
      <Panel>
        <p className="mb-2 text-soft">
          使用{" "}
          <WordHead
            word={{ text: question.word, phonetic: question.phonetic }}
            className="text-gold"
          />{" "}
          翻译下面的句子：
        </p>
        <p className="text-lg">{question.zh}</p>
        {hint?.type === "translation" && (
          <p className="mt-2 text-soft">
            提示：<span lang="en">{hint.part}</span>
          </p>
        )}
      </Panel>
      <textarea
        lang="en"
        rows={3}
        value={text}
        maxLength={300}
        readOnly={busy || answered}
        aria-label="你的英文译文"
        placeholder="请写出完整的英文句子"
        autoCapitalize="sentences"
        autoCorrect="off"
        spellCheck={false}
        enterKeyHint="send"
        onChange={(event) => {
          setText(event.target.value);
          keepDraft(question.id, event.target.value);
        }}
        onKeyDown={(event) => {
          if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
            event.preventDefault();
            submit();
            // Puts away the keyboard of a phone, which covers what is said about it.
            if (!empty) event.currentTarget.blur();
          }
        }}
        className={`${inputClass} mb-4 shrink-0 resize-none p-4! text-lg!`}
      />
    </Stage>
  );
}

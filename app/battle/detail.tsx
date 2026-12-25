import { inOrder, markedWords, pieces, unmarked } from "../../shared/question.ts";
import { type AnswerResult, solutionOf } from "../../shared/run.ts";
import type { Answered } from "../api.ts";
import { InQuestion } from "../components/hold.ts";
import { Reading, Story, Words } from "../components/reading.tsx";
import { Verdict } from "../components/ui.tsx";
import { sensesOf, WordHead } from "../components/word.tsx";

// The answer to a question, and why.
export function Why({
  solution,
  given,
  correct,
}: Pick<AnswerResult, "solution" | "given" | "correct">) {
  if (solution.type === "cloze") {
    const filled = given.type === "cloze" ? given.words : [];
    return (
      <ul className="grid gap-1">
        {solution.words.map(({ text, meaning }, i) => (
          <li key={text} className="flex gap-[0.5em]">
            <Verdict right={filled[i] === text} className="mt-[0.3em]" />
            <span lang="en">{text}</span>
            <span className="min-w-0 truncate text-soft">{sensesOf(meaning)[0]}</span>
          </li>
        ))}
      </ul>
    );
  }
  if (solution.type === "context") {
    return (
      <>
        <p>
          <WordHead word={solution.word} />
          <span className="mr-4 text-lg text-good">{solution.meaning}</span>
          {!correct && given.type === "context" && (
            <span className="inline-block text-soft">
              你的选择：<s className="text-bad">{given.choice}</s>
            </span>
          )}
        </p>
        <p>{solution.why}</p>
      </>
    );
  }
  return (
    <>
      {!correct && given.type === "translation" && <Story text={solution.en} secret={[]} />}
      <p>
        <WordHead word={solution.word} />
        <span className="text-soft">{sensesOf(solution.meaning)[0]}</span>
      </p>
    </>
  );
}

// What was asked, with their answer in it, and below that what there is to say about it.
export function Detail({ item }: { item: Answered }) {
  return (
    <InQuestion value={item.id}>
      <div className="grid gap-3">
        <Asked item={item} />
        <div>
          <Why solution={solutionOf(item)} given={item.given} correct={item.correct} />
        </div>
      </div>
    </InQuestion>
  );
}

function Asked({ item }: { item: Answered }) {
  const { given } = item;
  if (item.type === "context") return <Story text={item.content.story} secret={[]} />;
  if (item.type === "translation") {
    const { zh, en } = item.content;
    const [right = ""] = markedWords(en);
    return (
      <>
        <p className="text-lg">{zh}</p>
        {given.type === "translation" && (
          <p lang="en" className="text-lg">
            <Compared text={given.text} right={en} />
          </p>
        )}
        {given.type === "spelling" && (
          <Reading secret={[]}>
            {pieces(en).map((piece, i) =>
              piece.marked && piece.text === right ? (
                <Filled key={i} mine={given.text} right={right} />
              ) : (
                <Words key={i}>{piece.text}</Words>
              ),
            )}
          </Reading>
        )}
      </>
    );
  }
  const filled = given.type === "cloze" ? given.words : [];
  const parts = pieces(item.content.text);
  return (
    <>
      <Reading secret={[]}>
        {parts.map((piece, i) =>
          piece.marked ? (
            <Filled
              key={i}
              mine={filled[parts.slice(0, i).filter((part) => part.marked).length] ?? ""}
              right={piece.text}
            />
          ) : (
            <Words key={i}>{piece.text}</Words>
          ),
        )}
      </Reading>
      <p className="text-soft">{item.content.zh}</p>
    </>
  );
}

// A word someone put into a text.
function Filled({ mine, right }: { mine: string; right: string }) {
  return (
    <span>
      {mine.toLowerCase() !== right.toLowerCase() && (
        <>
          <s className="text-bad">{mine}</s>{" "}
        </>
      )}
      <span className="text-good">{right}</span>
    </span>
  );
}

// Their sentence, with what is wrong or in the wrong place struck out.
export function Compared({ text, right }: { text: string; right: string }) {
  const words = text.split(" ");
  const fits = inOrder(words, unmarked(right).split(" "));
  return (
    <span>
      {words.map((word, i) => (
        <span key={i}>
          {i > 0 && " "}
          {fits[i] ? <span className="text-good">{word}</span> : <s className="text-bad">{word}</s>}
        </span>
      ))}
    </span>
  );
}

import { pieces } from "../../shared/question.ts";
import { solutionOf } from "../../shared/run.ts";
import type { Answered } from "../api.ts";
import { Reading, Story, Words } from "../components/reading.tsx";
import { Why } from "./sheet.tsx";

// What was asked, with their answer in it, and below that what there is to say about it.
export function Detail({ item }: { item: Answered }) {
  const { given } = item;
  return (
    <div className="grid gap-3">
      <Asked item={item} />
      {given.type === "context" && !item.correct && <p>你的选择是“{given.choice}”。</p>}
      {given.type === "translation" && (
        <p>
          <span className="text-soft">你的译文：</span>
          <span lang="en">{given.text}</span>
          <span className="ml-2 text-gold">{given.score} 分</span>
        </p>
      )}
      {given.type === "spelling" && !item.correct && (
        <p>
          <span className="text-soft">你的拼写：</span>
          <s lang="en" className="text-bad">
            {given.text}
          </s>
        </p>
      )}
      <div>
        <Why solution={solutionOf(item)} given={given} />
      </div>
    </div>
  );
}

function Asked({ item }: { item: Answered }) {
  if (item.type === "context") return <Story text={item.content.story} secret={[]} />;
  if (item.type === "translation" && item.given.type === "spelling") {
    return (
      <>
        <p className="text-lg">{item.content.zh}</p>
        <Story text={item.content.en} secret={[]} />
      </>
    );
  }
  if (item.type === "translation") {
    return (
      <p className="text-lg">
        {item.content.zh}（使用 <span lang="en">{item.words[0]?.text}</span>）
      </p>
    );
  }
  const filled = item.given.type === "cloze" ? item.given.words : [];
  const parts = pieces(item.content.text);
  return (
    <Reading className="text-lg" secret={[]}>
      {parts.map((piece, i) => {
        if (!piece.marked) return <Words key={i}>{piece.text}</Words>;
        const mine = filled[parts.slice(0, i).filter((part) => part.marked).length];
        return mine === piece.text ? (
          <span key={i} className="text-good">
            {piece.text}
          </span>
        ) : (
          <span key={i}>
            <s className="text-bad">{mine}</s> <span className="text-good">{piece.text}</span>
          </span>
        );
      })}
    </Reading>
  );
}

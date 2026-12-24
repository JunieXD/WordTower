import type { AskedQuestion } from "../../shared/run.ts";
import { Cloze } from "./cloze.tsx";
import { Context } from "./context.tsx";
import type { Props } from "./stage.tsx";
import { Translate } from "./translate.tsx";

export function QuestionView(props: Props<AskedQuestion["type"]>) {
  const { question, ...rest } = props;
  switch (question.type) {
    case "context":
      return <Context question={question} {...rest} />;
    case "cloze":
      return <Cloze question={question} {...rest} />;
    case "translation":
      return <Translate question={question} {...rest} />;
  }
}

import { useState } from "react";
import { api, ask } from "../api.ts";
import { FormDialog } from "../components/form.tsx";
import { Icon } from "../components/icon.tsx";
import { toast } from "../components/toast.tsx";
import { Button, TextArea } from "../components/ui.tsx";
import { isGuest } from "../session.ts";

// What someone with an account thinks of a question they had; `before`, the stars they gave it earlier.
export function Rate({ questionId, before = 0 }: { questionId: number; before?: number }) {
  const [given, setGiven] = useState(before);
  const [open, setOpen] = useState(false);
  if (isGuest()) return null;
  return (
    <>
      <Button look="plain" size="sm" onClick={() => setOpen(true)}>
        {given > 0 && <Icon name="star" />}
        {given > 0 ? `${given} 星` : "评价"}
      </Button>
      {open && (
        <Form
          questionId={questionId}
          before={given}
          onClose={() => setOpen(false)}
          onDone={(rating) => {
            setGiven(rating);
            setOpen(false);
            toast("收到，谢谢你");
          }}
        />
      )}
    </>
  );
}

function Form({
  questionId,
  before,
  onClose,
  onDone,
}: {
  questionId: number;
  before: number;
  onClose: () => void;
  onDone: (rating: number) => void;
}) {
  const [rating, setRating] = useState(before);
  const [report, setReport] = useState("");
  const wrong = report.trim();

  async function send() {
    await ask(
      api.questions[":id"].feedback.$put({
        param: { id: String(questionId) },
        json: { ...(rating > 0 && { rating }), ...(wrong !== "" && { report: wrong }) },
      }),
    );
    onDone(rating);
  }

  return (
    <FormDialog
      title="这道题怎么样？"
      submit="提交"
      ready={rating > 0 || wrong !== ""}
      send={send}
      onClose={onClose}
    >
      <fieldset className="flex gap-2">
        <legend className="sr-only">打几颗星</legend>
        {[1, 2, 3, 4, 5].map((stars) => (
          <button
            key={stars}
            type="button"
            aria-label={`${stars} 星`}
            aria-pressed={rating === stars}
            onClick={() => setRating(stars)}
            className="p-1 text-3xl"
          >
            <Icon name="star" className={stars <= rating ? "" : "opacity-25 grayscale"} />
          </button>
        ))}
      </fieldset>
      <TextArea
        label="题目有错的话，说说错在哪"
        rows={3}
        value={report}
        maxLength={300}
        placeholder="比如：有两个选项都说得通"
        onChange={(event) => setReport(event.target.value)}
      />
    </FormDialog>
  );
}

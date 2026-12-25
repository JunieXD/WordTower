import { useState } from "react";
import { api, ask } from "../api.ts";
import { FormDialog } from "../components/form.tsx";
import { Icon } from "../components/icon.tsx";
import { toast } from "../components/toast.tsx";
import { TextArea } from "../components/ui.tsx";
import { isGuest } from "../session.ts";

// What someone with an account thinks of a question they had; `before`, the stars they gave it earlier.
export function Rate({ questionId, before = 0 }: { questionId: number; before?: number }) {
  const [given, setGiven] = useState(before);
  const [open, setOpen] = useState(false);
  if (isGuest()) return null;
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="-mx-2 flex min-h-11 shrink-0 items-center gap-1.5 px-2 text-sm text-soft hover:text-ink"
      >
        <Icon name="star" className={given > 0 ? "" : "opacity-60 grayscale"} />
        {given > 0 ? `${given} 星` : "评价"}
      </button>
      {open && (
        <Form
          questionId={questionId}
          before={given}
          onClose={() => setOpen(false)}
          onDone={(rating) => {
            setGiven(rating);
            setOpen(false);
            toast("已提交，感谢反馈");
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
      title="评价题目"
      submit="提交"
      ready={rating > 0 || wrong !== ""}
      send={send}
      onClose={onClose}
    >
      <fieldset className="flex gap-2">
        <legend className="sr-only">评分</legend>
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
        label="如题目有误，请说明问题"
        rows={3}
        value={report}
        maxLength={300}
        placeholder="例如：有两个选项都符合题意"
        onChange={(event) => setReport(event.target.value)}
      />
    </FormDialog>
  );
}

import { useState } from "react";
import { api, ask, messageOf } from "../api.ts";
import { Dialog } from "../components/dialog.tsx";
import { Icon } from "../components/icon.tsx";
import { toast } from "../components/toast.tsx";
import { Button, inputClass } from "../components/ui.tsx";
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
  const [busy, setBusy] = useState(false);
  const wrong = report.trim();

  async function send() {
    setBusy(true);
    try {
      await ask(
        api.questions[":id"].feedback.$put({
          param: { id: String(questionId) },
          json: { ...(rating > 0 && { rating }), ...(wrong !== "" && { report: wrong }) },
        }),
      );
      onDone(rating);
    } catch (error) {
      toast(messageOf(error), true);
      setBusy(false);
    }
  }

  return (
    <Dialog title="这道题怎么样？" onClose={onClose}>
      <form
        className="grid gap-5"
        onSubmit={(event) => {
          event.preventDefault();
          void send();
        }}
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
        <label className="block">
          <span className="mb-2 block text-soft">题目有错的话，说说错在哪</span>
          <textarea
            rows={3}
            value={report}
            maxLength={300}
            placeholder="比如：有两个选项都说得通"
            onChange={(event) => setReport(event.target.value)}
            className={`${inputClass} resize-none`}
          />
        </label>
        <div className="flex justify-end gap-4">
          <Button look="plain" onClick={onClose}>
            取消
          </Button>
          <Button type="submit" busy={busy} disabled={rating === 0 && wrong === ""}>
            提交
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

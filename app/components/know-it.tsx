import { useState } from "react";
import { api, ask, messageOf } from "../api.ts";
import { Icon } from "./icon.tsx";
import { toast } from "./toast.tsx";

// Says that someone knows a word well, after which they aren't asked about it, or takes it back.
export function KnowIt({
  wordId,
  before = false,
  onChange,
}: {
  wordId: number;
  before?: boolean;
  onChange?: (known: boolean) => void;
}) {
  const [known, setKnown] = useState(before);
  const [busy, setBusy] = useState(false);

  async function change() {
    setBusy(true);
    try {
      await ask(
        api.words.met[":id"].known.$put({
          param: { id: String(wordId) },
          json: { known: !known },
        }),
      );
      setKnown(!known);
      onChange?.(!known);
      toast(known ? "已恢复复习" : "已标为熟知，以后不再考查。可以在“已学单词”中恢复");
    } catch (error) {
      toast(messageOf(error), "bad");
    } finally {
      setBusy(false);
    }
  }
  return (
    <button
      type="button"
      aria-pressed={known}
      disabled={busy}
      onClick={() => void change()}
      className={`flex min-h-11 shrink-0 items-center gap-1.5 px-2 text-sm hover:text-ink ${known ? "text-good" : "text-soft"}`}
    >
      <Icon name="check" className={known ? "" : "opacity-60"} />
      熟知
    </button>
  );
}

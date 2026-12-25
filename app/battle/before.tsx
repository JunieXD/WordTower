import { useEffect, useState } from "react";
import { type Answered, api, ask, messageOf } from "../api.ts";
import { Dialog } from "../components/dialog.tsx";
import { Button } from "../components/ui.tsx";
import { Explained } from "./answers.tsx";

// The questions of a run that are behind them, from the last one on, for whoever has gone on too soon.
export function Before({
  runId,
  last,
  onClose,
}: {
  runId: number;
  last: number;
  onClose: () => void;
}) {
  const [no, setNo] = useState(last);
  // Stays till the next one is there.
  const [item, setItem] = useState<Answered | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  useEffect(() => {
    let late = false;
    async function load() {
      try {
        const param = { id: String(runId), no: String(no) };
        const found = await ask(api.runs[":id"].answers[":no"].$get({ param }));
        if (late) return;
        setItem(found);
        setFailure(null);
      } catch (error) {
        if (!late) setFailure(messageOf(error));
      }
    }
    void load();
    return () => {
      late = true;
    };
  }, [runId, no]);

  return (
    <Dialog title={`第 ${item?.no ?? no} 题`} onClose={onClose}>
      <div className="-mr-2 max-h-[calc(100*var(--vh)-13rem)] min-h-32 overflow-y-auto overscroll-contain pr-2">
        {failure !== null ? (
          <p className="text-bad">{failure}</p>
        ) : item ? (
          <Explained key={item.no} item={item} />
        ) : (
          <p className="text-soft">正在加载</p>
        )}
      </div>
      <div className="mt-4 grid grid-cols-[1fr_1fr_auto] gap-3">
        <Button look="plain" disabled={no <= 1} onClick={() => setNo(no - 1)}>
          上一题
        </Button>
        <Button look="plain" disabled={no >= last} onClick={() => setNo(no + 1)}>
          下一题
        </Button>
        <Button onClick={onClose}>返回作答</Button>
      </div>
    </Dialog>
  );
}

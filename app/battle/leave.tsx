import { useState } from "react";
import type { RunView } from "../../shared/run.ts";
import { api, ask, messageOf } from "../api.ts";
import { Confirm, Dialog } from "../components/dialog.tsx";
import { toast } from "../components/toast.tsx";
import { Button, ButtonLink } from "../components/ui.tsx";

type Ending = { run: { id: number; day: string | null }; onEnded: (run: RunView) => void };

// Asks whether they mean to end a run, and ends it.
export function EndRun({ run: { id, day }, onEnded, onClose }: Ending & { onClose: () => void }) {
  async function answer(yes: boolean) {
    if (!yes) {
      onClose();
      return;
    }
    try {
      onEnded(await ask(api.runs[":id"].end.$post({ param: { id: String(id) } })));
    } catch (error) {
      toast(messageOf(error), "bad");
      onClose();
    }
  }
  return (
    <Confirm
      title="结束本局？"
      text={
        day === null
          ? "结束后无法再回到这一局。已获得的金币、经验和单词进度会保留。"
          : "结束后，今天不能再参加每日挑战，成绩以当前层数为准。"
      }
      yes="结束本局"
      danger
      onAnswer={(yes) => void answer(yes)}
    />
  );
}

// On the way out of a fight: it waits for them, unless they end it.
export function Leave({ run, onEnded, onClose }: Ending & { onClose: () => void }) {
  const [ending, setEnding] = useState(false);
  if (ending) return <EndRun run={run} onEnded={onEnded} onClose={() => setEnding(false)} />;
  return (
    <Dialog title="离开战斗？" onClose={onClose}>
      <p className="mb-5 text-soft">返回主页后进度会保留，可以随时继续。</p>
      <div className="grid gap-3 short:grid-cols-3">
        <ButtonLink to="/home" size="lg">
          返回主页
        </ButtonLink>
        <Button look="plain" size="lg" onClick={onClose}>
          继续作答
        </Button>
        <Button look="plain" size="lg" onClick={() => setEnding(true)}>
          结束本局
        </Button>
      </div>
    </Dialog>
  );
}

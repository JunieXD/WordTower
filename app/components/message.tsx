import { type ReactNode, useState } from "react";
import { api, ask, messageOf } from "../api.ts";
import { Dialog } from "./dialog.tsx";
import { toast } from "./toast.tsx";
import { Button, inputClass, Notice } from "./ui.tsx";

// Something to whoever runs the site; the children say what to write.
export function Message({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  async function send() {
    setBusy(true);
    try {
      await ask(api.messages.$post({ json: { text } }));
      toast("收到，谢谢你");
      onClose();
    } catch (error) {
      setFailure(messageOf(error));
      setBusy(false);
    }
  }

  return (
    <Dialog title={title} onClose={onClose}>
      <form
        className="grid gap-5"
        onSubmit={(event) => {
          event.preventDefault();
          void send();
        }}
      >
        <label className="block">
          <span className="mb-2 block text-soft">{children}</span>
          <textarea
            rows={5}
            value={text}
            maxLength={500}
            onChange={(event) => setText(event.target.value)}
            className={`${inputClass} resize-none`}
          />
        </label>
        {failure !== null && <Notice bad>{failure}</Notice>}
        <div className="flex justify-end gap-4">
          <Button look="plain" onClick={onClose}>
            取消
          </Button>
          <Button type="submit" busy={busy} disabled={text.trim() === ""}>
            发送
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

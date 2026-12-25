import { type FormEvent, type ReactNode, useState } from "react";
import { messageOf } from "../api.ts";
import { Actions, Dialog } from "./dialog.tsx";
import { Button, Notice } from "./ui.tsx";

// Something to send: `busy` from then on, until it is refused, for a reason that is then the
// `failure`. When it gets there, `send` takes them somewhere else.
export function useSending(send: () => Promise<void>) {
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  async function go() {
    setBusy(true);
    setFailure(null);
    try {
      await send();
    } catch (error) {
      setFailure(messageOf(error));
      setBusy(false);
    }
  }
  function onSubmit(event: FormEvent) {
    event.preventDefault();
    // The keyboard of a phone would cover what comes of it.
    const { activeElement } = document;
    if (matchMedia("(pointer: coarse)").matches && activeElement instanceof HTMLElement)
      activeElement.blur();
    void go();
  }
  return { busy, failure, go, onSubmit };
}

// A dialog with something to fill in and send, once it is `ready`.
export function FormDialog({
  title,
  submit,
  ready,
  send,
  onClose,
  children,
}: {
  title: string;
  submit: string;
  ready: boolean;
  send: () => Promise<void>;
  onClose: () => void;
  children: ReactNode;
}) {
  const { busy, failure, onSubmit } = useSending(send);
  return (
    <Dialog title={title} onClose={onClose}>
      <form className="grid gap-4 sm:gap-5" onSubmit={onSubmit}>
        {children}
        {failure !== null && <Notice bad>{failure}</Notice>}
        <Actions>
          <Button look="plain" onClick={onClose}>
            取消
          </Button>
          <Button type="submit" busy={busy} disabled={!ready}>
            {submit}
          </Button>
        </Actions>
      </form>
    </Dialog>
  );
}

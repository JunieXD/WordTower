import { type ReactNode, useEffect, useRef, useState } from "react";
import { Button } from "./ui.tsx";

export function Dialog({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);
  return (
    // Outside it means no, as the Esc key does.
    // oxlint-disable-next-line jsx-a11y/no-noninteractive-element-interactions, jsx-a11y/click-events-have-key-events
    <dialog
      ref={ref}
      aria-label={title}
      className="window w-[min(27rem,calc(100vw-2rem))] p-5 sm:p-6"
      onCancel={(event) => {
        // React hands on to this one what a dialog within it was told.
        if (event.target !== ref.current) return;
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        if (event.target === ref.current) onClose();
      }}
    >
      <h2 className="mb-4 text-xl">{title}</h2>
      {children}
    </dialog>
  );
}

// What to press at the end: under the thumb on a phone, each as wide as the other.
export const Actions = (props: { children: ReactNode }) => (
  <div
    {...props}
    className="grid auto-cols-fr grid-flow-col gap-3 sm:flex sm:justify-end sm:gap-4"
  />
);

type Question = { title: string; text: string; yes: string; danger?: boolean };

// Asks before something that can't be undone.
export function Confirm({
  title,
  text,
  yes,
  danger = false,
  onAnswer,
}: Question & { onAnswer: (yes: boolean) => void }) {
  return (
    <Dialog title={title} onClose={() => onAnswer(false)}>
      <p className="mb-6 text-soft">{text}</p>
      <Actions>
        <Button look="plain" onClick={() => onAnswer(false)}>
          取消
        </Button>
        <Button look={danger ? "danger" : "main"} onClick={() => onAnswer(true)}>
          {yes}
        </Button>
      </Actions>
    </Dialog>
  );
}

// The same from within a function: `confirm` waits for the answer, `asking` goes into the page.
export function useConfirm() {
  const [asked, setAsked] = useState<(Question & { reply: (yes: boolean) => void }) | null>(null);
  function confirm(question: Question) {
    return new Promise<boolean>((reply) => {
      setAsked({ ...question, reply });
    });
  }
  function answer(yes: boolean) {
    asked?.reply(yes);
    setAsked(null);
  }
  return { confirm, asking: asked && <Confirm {...asked} onAnswer={answer} /> };
}

import { type ReactNode, useState } from "react";
import { api, ask } from "../api.ts";
import { FormDialog } from "./form.tsx";
import { toast } from "./toast.tsx";
import { TextArea } from "./ui.tsx";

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

  async function send() {
    await ask(api.messages.$post({ json: { text } }));
    toast("已提交，感谢反馈");
    onClose();
  }

  return (
    <FormDialog
      title={title}
      submit="发送"
      ready={text.trim() !== ""}
      send={send}
      onClose={onClose}
    >
      <TextArea
        label={children}
        rows={5}
        value={text}
        maxLength={500}
        onChange={(event) => setText(event.target.value)}
      />
    </FormDialog>
  );
}

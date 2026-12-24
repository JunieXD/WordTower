import { useState } from "react";
import { Link } from "react-router";
import { api, ask, type Me, messageOf } from "../api.ts";
import { setMe } from "../session.ts";
import { Icon } from "./icon.tsx";
import { Button, Field, Notice } from "./ui.tsx";

export type Account = { username: string; password: string };

// A name and a password: to sign in with, or, when `fresh`, for a new account.
export function AccountForm({
  fresh,
  submit,
  send,
  onDone,
}: {
  fresh: boolean;
  submit: string;
  send: (account: Account) => Promise<Me>;
  onDone: (me: Me) => void;
}) {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [visible, setVisible] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  async function go() {
    setBusy(true);
    setFailure(null);
    try {
      onDone(await send({ username, password }));
    } catch (error) {
      setFailure(messageOf(error));
      setBusy(false);
    }
  }

  return (
    <form
      className="grid gap-5"
      onSubmit={(event) => {
        event.preventDefault();
        void go();
      }}
    >
      <Field
        label="用户名"
        name="username"
        autoComplete="username"
        autoCapitalize="none"
        spellCheck={false}
        required
        maxLength={fresh ? 20 : 100}
        value={username}
        onChange={(event) => setUsername(event.target.value)}
        {...(fresh && { hint: "2 到 20 个字，会显示在排行榜上" })}
      />
      <Field
        label="密码"
        name="password"
        type={visible ? "text" : "password"}
        autoComplete={fresh ? "new-password" : "current-password"}
        required
        minLength={fresh ? 6 : 1}
        maxLength={100}
        value={password}
        onChange={(event) => setPassword(event.target.value)}
        {...(fresh && { hint: "至少 6 位。请记好，忘了只能找人工换" })}
      />
      <label className="flex cursor-pointer items-center gap-3 text-soft">
        <input
          type="checkbox"
          checked={visible}
          onChange={(event) => setVisible(event.target.checked)}
          className="slot peer size-5 cursor-pointer appearance-none"
        />
        <Icon
          name="check"
          className="pointer-events-none absolute ml-[0.1em] text-lg text-good opacity-0 peer-checked:opacity-100"
        />
        显示密码
      </label>
      {failure !== null && <Notice bad>{failure}</Notice>}
      <Button type="submit" size="lg" busy={busy} className="mt-1">
        {submit}
      </Button>
    </form>
  );
}

// For someone playing without an account: makes one of all they have done so far, or leads to the
// one they have from before.
export function Claim({ submit, onDone }: { submit: string; onDone: (me: Me) => void }) {
  return (
    <>
      <AccountForm
        fresh
        submit={submit}
        send={(json) => ask(api.auth.claim.$post({ json }))}
        onDone={(me) => {
          setMe(me);
          onDone(me);
        }}
      />
      <p className="mt-5 text-soft">
        已经有账号？
        <Link to="/login" className="linked p-1">
          登录
        </Link>
      </p>
    </>
  );
}

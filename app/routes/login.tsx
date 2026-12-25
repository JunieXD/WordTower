import { useState } from "react";
import { Link, redirect, useNavigate } from "react-router";
import { SITE } from "../../shared/site.ts";
import { api, ask, type Me } from "../api.ts";
import { useSending } from "../components/form.tsx";
import { Message } from "../components/message.tsx";
import { toast } from "../components/toast.tsx";
import { Button, Field, Notice, Panel, PasswordField } from "../components/ui.tsx";
import { refreshMe, setMe } from "../session.ts";
import type { Route } from "./+types/login.ts";

// Where to go after: only to pages of this site.
function nextFrom(params: URLSearchParams) {
  const next = params.get("next") ?? "";
  return /^\/(?![/\\])/.test(next) ? next : "/home";
}

export const meta: Route.MetaFunction = () => [{ title: `登录 - ${SITE}` }];

export async function clientLoader({ request }: Route.ClientLoaderArgs) {
  const { searchParams } = new URL(request.url);
  const next = nextFrom(searchParams);
  const me = await refreshMe();
  if (me && me.username !== null) throw redirect(next);
  // Someone who plays without an account may have one from before.
  return { next, guest: me !== null, fresh: searchParams.has("new") };
}

export default function Login({ loaderData: { next, guest, ...first } }: Route.ComponentProps) {
  const [fresh, setFresh] = useState(first.fresh);
  const [asking, setAsking] = useState(false);
  const navigate = useNavigate();

  function send(json: Account) {
    if (!fresh) return ask(api.auth.login.$post({ json }));
    // With what they have done so far.
    return ask(guest ? api.auth.claim.$post({ json }) : api.auth.register.$post({ json }));
  }
  function done(me: Me) {
    setMe(me);
    if (fresh) toast("注册成功");
    // Someone new has no words to learn yet.
    void navigate(fresh && !guest ? "/library?first=1" : next, { replace: true });
  }

  return (
    // At the top on a phone, whose keyboard takes the lower half.
    <main className="mx-auto grid min-h-[calc(100*var(--vh))] max-w-md content-start gap-5 px-4 pt-[calc(1.5rem+env(safe-area-inset-top))] pb-8 sm:content-center sm:gap-8 sm:p-5">
      <h1 className="edged justify-self-center text-3xl text-torch">
        <Link to="/">{SITE}</Link>
      </h1>
      <Panel className="p-0!">
        <div className="grid grid-cols-2">
          {[
            { value: false, name: "登录" },
            { value: true, name: "注册" },
          ].map(({ value, name }) => (
            <button
              key={name}
              type="button"
              aria-pressed={fresh === value}
              onClick={() => setFresh(value)}
              className="tab min-h-12 text-lg sm:min-h-14"
            >
              {name}
            </button>
          ))}
        </div>
        <div className="p-5 sm:p-6">
          <Form key={String(fresh)} fresh={fresh} send={send} onDone={done} />
          {guest && (
            <p className="mt-4 text-sm text-soft">
              {fresh ? "注册后，试玩的进度会保留。" : "登录后，试玩的进度不会合并到已有账号。"}
            </p>
          )}
          {fresh && (
            <p className="mt-4 text-sm text-soft">
              作答和查词的记录用于安排复习和改进本站，
              <Link to="/guide" className="linked">
                了解详情
              </Link>
            </p>
          )}
          {!fresh && (
            <p className="mt-4 text-soft">
              忘记密码？
              <button type="button" onClick={() => setAsking(true)} className="linked p-1">
                联系我们
              </button>
            </p>
          )}
        </div>
      </Panel>
      {asking && (
        <Message title="忘记密码" onClose={() => setAsking(false)}>
          请填写用户名、联系方式，以及可以证明身份的信息，例如自建词库的名称、到达的最高层数。核实后将由人工为你重置密码。
        </Message>
      )}
    </main>
  );
}

type Account = { username: string; password: string };

// A name and a password: to sign in with, or, when `fresh`, for a new account.
function Form({
  fresh,
  send,
  onDone,
}: {
  fresh: boolean;
  send: (account: Account) => Promise<Me>;
  onDone: (me: Me) => void;
}) {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const { busy, failure, onSubmit } = useSending(async () =>
    onDone(await send({ username, password })),
  );
  return (
    <form className="grid gap-4 sm:gap-5" onSubmit={onSubmit}>
      <Field
        label="用户名"
        name="username"
        autoComplete="username"
        autoCapitalize="none"
        spellCheck={false}
        enterKeyHint="next"
        required
        maxLength={fresh ? 20 : 100}
        value={username}
        onChange={(event) => setUsername(event.target.value)}
        {...(fresh && { hint: "2 到 20 个字符，将显示在排行榜中" })}
      />
      <PasswordField
        label="密码"
        name="password"
        autoComplete={fresh ? "new-password" : "current-password"}
        enterKeyHint="go"
        minLength={fresh ? 6 : 1}
        value={password}
        onChange={(event) => setPassword(event.target.value)}
        {...(fresh && { hint: "至少 6 位。请妥善保管，忘记后需要联系人工重置" })}
      />
      {failure !== null && <Notice bad>{failure}</Notice>}
      <Button type="submit" size="lg" busy={busy}>
        {fresh ? "注册" : "登录"}
      </Button>
    </form>
  );
}

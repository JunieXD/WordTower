import { useState } from "react";
import { Link, redirect, useNavigate } from "react-router";
import { SITE } from "../../shared/site.ts";
import { api, ask, type Me } from "../api.ts";
import { type Account, AccountForm } from "../components/account-form.tsx";
import { Message } from "../components/message.tsx";
import { Panel } from "../components/ui.tsx";
import { refreshMe, setMe } from "../session.ts";
import type { Route } from "./+types/login.ts";

// Where to go after: only to pages of this site.
function nextFrom(url: string) {
  const next = new URL(url).searchParams.get("next") ?? "";
  return /^\/(?![/\\])/.test(next) ? next : "/home";
}

export const meta: Route.MetaFunction = () => [{ title: `登录 - ${SITE}` }];

export async function clientLoader({ request }: Route.ClientLoaderArgs) {
  const next = nextFrom(request.url);
  const me = await refreshMe();
  if (me && me.username !== null) throw redirect(next);
  // Someone who plays without an account may have one from before.
  return { next, guest: me !== null };
}

export default function Login({ loaderData: { next, guest } }: Route.ComponentProps) {
  const [fresh, setFresh] = useState(false);
  const [asking, setAsking] = useState(false);
  const navigate = useNavigate();

  function send(json: Account) {
    if (!fresh) return ask(api.auth.login.$post({ json }));
    // With what they have done so far.
    return ask(guest ? api.auth.claim.$post({ json }) : api.auth.register.$post({ json }));
  }
  function done(me: Me) {
    setMe(me);
    // Someone new has no words to learn yet.
    void navigate(fresh && !guest ? "/library?first=1" : next, { replace: true });
  }

  return (
    <main className="mx-auto grid min-h-[calc(100*var(--vh))] max-w-md content-center gap-8 p-5">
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
              className="tab min-h-14 text-lg"
            >
              {name}
            </button>
          ))}
        </div>
        <div className="p-6">
          {guest && (
            <p className="mb-5 text-soft">
              {fresh ? "注册后，试玩的进度会保留。" : "登录后，试玩的进度不会合并到已有账号。"}
            </p>
          )}
          <AccountForm
            key={String(fresh)}
            fresh={fresh}
            submit={fresh ? "注册" : "登录"}
            send={send}
            onDone={done}
          />
          {!fresh && (
            <p className="mt-5 text-soft">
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

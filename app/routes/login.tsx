import { useState } from "react";
import { Link, redirect, useNavigate } from "react-router";
import { SITE } from "../../shared/site.ts";
import { api, ask, type Me } from "../api.ts";
import { AccountForm } from "../components/account-form.tsx";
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
  if (await refreshMe()) throw redirect(next);
  return { next };
}

export default function Login({ loaderData: { next } }: Route.ComponentProps) {
  const [fresh, setFresh] = useState(false);
  const navigate = useNavigate();

  function done(me: Me) {
    setMe(me);
    // Someone new has no words to learn yet.
    void navigate(fresh ? "/library?first=1" : next, { replace: true });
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
              className={`min-h-14 text-lg focus-visible:outline-offset-0 ${fresh === value ? "" : "bg-line/60 text-soft shadow-[inset_0_calc(-1*var(--u))_var(--stone)]"}`}
            >
              {name}
            </button>
          ))}
        </div>
        <div className="p-6">
          <AccountForm
            key={String(fresh)}
            fresh={fresh}
            submit={fresh ? "注册" : "登录"}
            send={(json) =>
              ask(fresh ? api.auth.register.$post({ json }) : api.auth.login.$post({ json }))
            }
            onDone={done}
          />
        </div>
      </Panel>
    </main>
  );
}

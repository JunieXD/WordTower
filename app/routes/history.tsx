import { useState } from "react";
import { Link } from "react-router";
import { SITE } from "../../shared/site.ts";
import { api, ask, messageOf } from "../api.ts";
import { Icon } from "../components/icon.tsx";
import { runTitle, when } from "../components/run-title.ts";
import { toast } from "../components/toast.tsx";
import { Button, ButtonLink, PageTitle, Panel } from "../components/ui.tsx";
import { signedIn } from "../session.ts";
import type { Route } from "./+types/history.ts";

export const meta: Route.MetaFunction = () => [{ title: `历史记录 - ${SITE}` }];

export async function clientLoader({ request }: Route.ClientLoaderArgs) {
  await signedIn(request);
  return ask(api.runs.$get({ query: {} }));
}

export default function HistoryPage({ loaderData }: Route.ComponentProps) {
  const [{ runs, more }, setPage] = useState(loaderData);
  const [busy, setBusy] = useState(false);

  async function loadMore() {
    const last = runs.at(-1);
    if (!last) return;
    setBusy(true);
    try {
      const next = await ask(api.runs.$get({ query: { before: String(last.id) } }));
      setPage({ runs: [...runs, ...next.runs], more: next.more });
    } catch (error) {
      toast(messageOf(error), true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <PageTitle icon="scroll">历史记录</PageTitle>
      {runs.length === 0 ? (
        <Panel>
          <p className="mb-5 text-soft">闯过塔以后，每一局的题和你的答案都会留在这里。</p>
          <ButtonLink to="/combat">开始闯塔</ButtonLink>
        </Panel>
      ) : (
        <Panel className="p-0!">
          <ul>
            {runs.map((run) => (
              <li key={run.id} className="border-b-[length:var(--u)] border-line last:border-b-0">
                <Link
                  to={`/history/${run.id}`}
                  className="group flex items-center gap-4 px-4 py-3 hover:bg-well focus-visible:outline-offset-0 sm:px-5"
                >
                  <Icon name={run.day === null ? "tower" : "sun"} className="text-xl" />
                  <div className="min-w-0 flex-1">
                    <h2>
                      {runTitle(run)}
                      {run.open && <span className="ml-2 text-sm text-link">还在爬</span>}
                    </h2>
                    <p className="text-sm text-soft">
                      {when(run.startedAt)}，答对 {run.correct}/{run.answers}
                    </p>
                  </div>
                  <span className="shrink-0 text-lg">第 {run.floor} 层</span>
                  <Icon name="next" className="text-soft group-hover:text-ink" />
                </Link>
              </li>
            ))}
          </ul>
        </Panel>
      )}
      {more && (
        <Button look="plain" className="mt-6 w-full" busy={busy} onClick={() => void loadMore()}>
          更早的
        </Button>
      )}
    </>
  );
}

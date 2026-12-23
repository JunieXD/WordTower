import { redirect } from "react-router";
import { SITE } from "../../shared/site.ts";
import { api, ApiError, ask } from "../api.ts";
import { Battle } from "../battle/battle.tsx";
import { choicesSaved } from "../choices.ts";
import { toast } from "../components/toast.tsx";
import { signedIn } from "../session.ts";
import type { Route } from "./+types/tower.ts";

export const meta: Route.MetaFunction = () => [{ title: `闯塔 - ${SITE}` }];

// Where to go when a new run can't be started.
const INSTEAD: Record<string, string> = {
  too_few_words: "/library",
  trial_over: "/profile",
  day_full: "/home",
};

export async function clientLoader({ request }: Route.ClientLoaderArgs) {
  const [{ bestFloor }] = await Promise.all([signedIn(request), choicesSaved()]);
  // They may have gone elsewhere meanwhile, and entering starts a run.
  request.signal.throwIfAborted();
  try {
    return { best: bestFloor, run: await ask(api.runs.$post({ json: { daily: false } })) };
  } catch (error) {
    // Nothing to ask about until there are words to learn.
    if (error instanceof ApiError && error.code === "nothing_selected") {
      throw redirect("/library?first=1");
    }
    if (error instanceof ApiError && error.code in INSTEAD) {
      toast(error.message, true);
      throw redirect(INSTEAD[error.code] ?? "/home");
    }
    throw error;
  }
}

export default function Tower({ loaderData: { run, best } }: Route.ComponentProps) {
  return (
    <Battle
      key={`${run.id}:${run.questionNo}:${run.question?.id ?? ""}`}
      entered={run}
      best={best}
    />
  );
}

import { redirect } from "react-router";
import { SITE } from "../../shared/site.ts";
import { api, ApiError, ask } from "../api.ts";
import { Battle } from "../battle/battle.tsx";
import { toast } from "../components/toast.tsx";
import { signedIn } from "../session.ts";
import type { Route } from "./+types/daily.ts";

export const meta: Route.MetaFunction = () => [{ title: `每日挑战 - ${SITE}` }];

// Where to go when there is no challenge for them now.
const INSTEAD: Record<string, string> = {
  day_done: "/ranking",
  account_needed: "/profile",
  day_full: "/home",
};

export async function clientLoader({ request }: Route.ClientLoaderArgs) {
  const { bestFloor } = await signedIn(request);
  request.signal.throwIfAborted();
  try {
    return { best: bestFloor, run: await ask(api.runs.$post({ json: { daily: true } })) };
  } catch (error) {
    if (error instanceof ApiError && error.code in INSTEAD) {
      toast(error.message);
      throw redirect(INSTEAD[error.code] ?? "/home");
    }
    throw error;
  }
}

export default function Daily({ loaderData: { run, best } }: Route.ComponentProps) {
  return (
    <Battle
      key={`${run.id}:${run.questionNo}:${run.question?.id ?? ""}`}
      entered={run}
      best={best}
    />
  );
}

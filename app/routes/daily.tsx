import { redirect } from "react-router";
import { SITE } from "../../shared/site.ts";
import { api, ApiError, ask } from "../api.ts";
import { Battle } from "../battle/battle.tsx";
import { toast } from "../components/toast.tsx";
import { signedIn } from "../session.ts";
import type { Route } from "./+types/daily.ts";

export const meta: Route.MetaFunction = () => [{ title: `每日挑战 - ${SITE}` }];

export async function clientLoader({ request }: Route.ClientLoaderArgs) {
  const { bestFloor } = await signedIn(request);
  request.signal.throwIfAborted();
  try {
    return { best: bestFloor, run: await ask(api.runs.$post({ json: { daily: true } })) };
  } catch (error) {
    if (error instanceof ApiError && error.code === "day_done") {
      toast(error.message);
      throw redirect("/ranking");
    }
    throw error;
  }
}

export default function Daily({ loaderData: { run, best } }: Route.ComponentProps) {
  return <Battle key={`${run.id}:${run.questionNo}`} entered={run} best={best} />;
}

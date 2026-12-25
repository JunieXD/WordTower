import { redirect } from "react-router";
import { api, ApiError, ask } from "../api.ts";
import { choicesSaved } from "../choices.ts";
import { toast } from "../components/toast.tsx";
import { signedIn } from "../session.ts";

// Where to go when there is no run for someone now.
const INSTEAD: Record<string, string> = {
  nothing_selected: "/library?first=1",
  too_few_words: "/library",
  account_needed: "/login?new&next=/combat/daily",
  trial_over: "/login?new&next=/combat",
  day_full: "/home",
  day_done: "/ranking",
};

// The run someone is in, or a new one, for the page of the tower or of the daily challenge.
export async function enter(request: Request, daily: boolean) {
  await Promise.all([signedIn(request), choicesSaved()]);
  // They may have gone elsewhere meanwhile, and entering starts a run.
  request.signal.throwIfAborted();
  try {
    return await ask(api.runs.$post({ json: { daily } }));
  } catch (error) {
    const to = error instanceof ApiError ? INSTEAD[error.code] : undefined;
    if (!(error instanceof ApiError) || to === undefined) throw error;
    // That page says itself what it is for.
    if (error.code !== "nothing_selected") toast(error.message, "bad");
    throw redirect(to);
  }
}

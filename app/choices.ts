import { api, ask } from "./api.ts";

// Which libraries someone learns from. The choices are saved one after another, whatever page they
// have gone to since, so that the last one stays; what depends on them waits for `choicesSaved`.
let last: Promise<unknown> = Promise.resolve();

export function saveChoice(ids: number[]) {
  const saving = last.then(() => ask(api.libraries.selected.$put({ json: { ids } })));
  last = saving.catch(() => undefined);
  return saving;
}

// With those made while waiting.
export async function choicesSaved() {
  let seen;
  do {
    seen = last;
    await seen;
  } while (seen !== last);
}

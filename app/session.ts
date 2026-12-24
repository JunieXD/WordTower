import { redirect } from "react-router";
import { api, ask, type Me } from "./api.ts";

// Who is signed in, as last heard from the server.
let me: Me | null | undefined;
let times = 0;

export function setMe(value: Me | null) {
  me = value;
  times++;
}

// Someone playing without an account.
export const isGuest = () => me?.username === null;

export async function refreshMe() {
  const before = times;
  const heard = await ask(api.me.$get());
  // Unless they have signed in or out since it was asked.
  if (times === before) me = heard;
  return me ?? null;
}

export async function knownMe() {
  return me === undefined ? refreshMe() : me;
}

function toLogin(request: Request): never {
  const { pathname, search } = new URL(request.url);
  throw redirect(`/login?next=${encodeURIComponent(pathname + search)}`);
}

// For pages that need someone to be there: others go to sign in, and come back after.
export async function signedIn(request: Request) {
  return (await knownMe()) ?? toLogin(request);
}

// For those that show how they are doing as well.
export async function currentMe(request: Request) {
  return (await refreshMe()) ?? toLogin(request);
}

import { ApiError } from "./api.ts";

// Puts what went wrong in someone's browser into the server's log; nobody would hear of it
// otherwise. A few times at most: what fails over and over says the same.
let left = 5;

export function report(error: unknown) {
  // Refused by the server, which knows, or no network.
  if (error instanceof ApiError || left === 0) return;
  left--;
  const { message, stack = "" } = error instanceof Error ? error : { message: String(error) };
  const body = JSON.stringify({
    message: message.slice(0, 500),
    stack: stack.slice(0, 2000),
    page: location.pathname,
  });
  navigator.sendBeacon("/api/trouble", new Blob([body], { type: "application/json" }));
}

export function reportAll() {
  addEventListener("error", ({ error, message }) => report(error ?? message));
  addEventListener("unhandledrejection", ({ reason }) => report(reason));
}

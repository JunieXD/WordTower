import { Hono } from "hono";
import { sql } from "kysely";
import { expect, test } from "vitest";
import { ok, refusal, visitor } from "../../../test/client.ts";
import { app } from "../../app.ts";
import { db } from "../../platform/db.ts";
import { skipTitle } from "./routes.ts";
import { clearSessions } from "./service.ts";

const account = (username: string, password = "secret1") => ({ json: { username, password } });

test("registering signs in; the name can't be taken again, in any case", async () => {
  const api = visitor();
  expect(await ok(api.me.$get())).toBeNull();
  const me = await ok(api.auth.register.$post(account("Alice")));
  expect(me).toMatchObject({ username: "Alice", coins: 0, levels: { hp: 0, attack: 0, crit: 0 } });
  expect(await ok(api.me.$get())).toEqual(me);
  expect(await refusal(visitor().auth.register.$post(account("alice")))).toBe("409 name_taken");
});

test("signing in, and out", async () => {
  await ok(visitor().auth.register.$post(account("小明")));
  const api = visitor();
  expect(await refusal(api.auth.login.$post(account("小明", "wrong-one")))).toBe(
    "401 wrong_password",
  );
  expect(await refusal(api.auth.login.$post(account("nobody")))).toBe("401 wrong_password");
  await ok(api.auth.login.$post(account("小明")));
  expect(await ok(api.me.$get())).toMatchObject({ username: "小明" });
  await ok(api.auth.logout.$post());
  expect(await ok(api.me.$get())).toBeNull();
  expect(await refusal(api.libraries.$get())).toBe("401 signed_out");
});

test.each(["a", "two words", "x".repeat(21), "<b>", "", "Admin1", "管理员", "游客 5"])(
  "%j is no name",
  async (name) => {
    expect(await refusal(visitor().auth.register.$post(account(name)))).toBe("400 invalid_request");
  },
);

test("another name, to sign in with from then on", async () => {
  const api = visitor();
  await ok(api.auth.register.$post(account("before")));
  await ok(visitor().auth.register.$post(account("Taken")));
  const rename = (username: string) => api.me.name.$put({ json: { username } });
  expect(await refusal(rename("taken"))).toBe("409 name_taken");
  expect(await refusal(rename("管理员"))).toBe("400 invalid_request");
  expect(await ok(rename(" after "))).toMatchObject({ username: "after" });
  expect(await ok(api.me.$get())).toMatchObject({ username: "after" });
  // One's own in other letters isn't taken.
  expect(await ok(rename("After"))).toMatchObject({ username: "After" });
  expect(await refusal(visitor().auth.login.$post(account("before")))).toBe("401 wrong_password");
  await ok(visitor().auth.login.$post(account("after")));

  const guest = visitor();
  await ok(guest.auth.guest.$post());
  expect(await refusal(guest.me.name.$put({ json: { username: "nobody1" } }))).toBe(
    "403 account_needed",
  );
});

test("a new password signs out everywhere else", async () => {
  const [here, there] = [visitor(), visitor()];
  await ok(here.auth.register.$post(account("changer")));
  await ok(there.auth.login.$post(account("changer")));
  const change = (now: string, next: string) => here.me.password.$post({ json: { now, next } });
  expect(await refusal(change("wrong-one", "secret2"))).toBe("403 wrong_password");
  expect(await refusal(change("secret1", "short"))).toBe("400 invalid_request");
  expect(await ok(there.me.$get())).toMatchObject({ username: "changer" });
  await ok(change("secret1", "secret2"));
  expect(await ok(here.me.$get())).toMatchObject({ username: "changer" });
  expect(await ok(there.me.$get())).toBeNull();
  expect(await refusal(there.auth.login.$post(account("changer")))).toBe("401 wrong_password");
  await ok(there.auth.login.$post(account("changer", "secret2")));

  const guest = visitor();
  await ok(guest.auth.guest.$post());
  expect(await refusal(guest.me.password.$post({ json: { now: "", next: "secret2" } }))).toBe(
    "403 account_needed",
  );
});

test("nobody gets in with a password that was changed while it was being checked", async () => {
  const [here, there] = [visitor(), visitor()];
  await ok(here.auth.register.$post(account("racer")));
  // The login still reads the old one and finds it right, but has to wait for the change.
  const [changing, changed] = [Promise.withResolvers<void>(), Promise.withResolvers<void>()];
  const change = db.transaction().execute(async (trx) => {
    await trx
      .updateTable("users")
      .set({ password_hash: "changed" })
      .where("username", "=", "racer")
      .execute();
    changing.resolve();
    await changed.promise;
  });
  await changing.promise;
  const late = refusal(there.auth.login.$post(account("racer")));
  await new Promise((resolve) => {
    setTimeout(resolve, 400);
  });
  changed.resolve();
  await change;
  expect(await late).toBe("401 wrong_password");
  expect(await ok(there.me.$get())).toBeNull();
});

test("of two new passwords at once one is refused", async () => {
  const [here, there] = [visitor(), visitor()];
  await ok(here.auth.register.$post(account("double")));
  await ok(there.auth.login.$post(account("double")));
  const all = await Promise.allSettled([
    ok(here.me.password.$post({ json: { now: "secret1", next: "secret2" } })),
    ok(there.me.password.$post({ json: { now: "secret1", next: "secret3" } })),
  ]);
  expect(all.filter((one) => one.status === "fulfilled")).toHaveLength(1);
});

test("a guest keeps everything on getting an account", async () => {
  const api = visitor();
  const { id } = await ok(api.auth.guest.$post());
  await db.updateTable("users").set({ coins: 70 }).where("id", "=", id).execute();
  expect(await ok(api.auth.claim.$post(account("was-guest")))).toMatchObject({
    id,
    username: "was-guest",
    coins: 70,
  });
  expect(await refusal(api.auth.claim.$post(account("again")))).toBe("409 not_guest");
});

test("signing in everywhere signs out where it was longest ago", async () => {
  const first = visitor();
  await ok(first.auth.register.$post(account("everywhere")));
  for (let i = 0; i < 9; i++) await ok(visitor().auth.login.$post(account("everywhere")));
  expect(await ok(first.me.$get())).toMatchObject({ username: "everywhere" });
  await ok(visitor().auth.login.$post(account("everywhere")));
  expect(await ok(first.me.$get())).toBeNull();
});

test("a session ends 30 days after its last use, and takes a guest with it", async () => {
  const [guest, member] = [visitor(), visitor()];
  const { id } = await ok(guest.auth.guest.$post());
  const { id: memberId } = await ok(member.auth.register.$post(account("member")));
  const age = (days: number) =>
    db
      .updateTable("sessions")
      .set({ expires_at: sql<Date>`expires_at - make_interval(days => ${days})` })
      .where("user_id", "in", [id, memberId])
      .execute();
  await age(20);
  await ok(guest.me.$get());
  await age(20);
  // Used in between, so there are 10 more days.
  expect(await ok(guest.me.$get())).toMatchObject({ id });
  await ok(member.me.$get());
  await age(31);
  expect(await ok(guest.me.$get())).toBeNull();
  await clearSessions();
  const left = await db
    .selectFrom("users")
    .select("id")
    .where("id", "in", [id, memberId])
    .execute();
  expect(left).toEqual([{ id: memberId }]);
});

test("another site can't act for someone", async () => {
  const response = await app.request("/api/auth/guest", {
    method: "POST",
    headers: { origin: "https://evil.example" },
  });
  expect(response.status).toBe(403);
});

test("guessing a password gets slow", async () => {
  await ok(visitor().auth.register.$post(account("target")));
  for (let i = 0; i < 10; i++) {
    expect(await refusal(visitor().auth.login.$post(account("target", "guess-it")))).toBe(
      "401 wrong_password",
    );
  }
  const reply = await visitor().auth.login.$post(account("Target"));
  expect(reply.status).toBe(429);
  expect(Number(reply.headers.get("retry-after"))).toBeGreaterThan(0);
});

test("the title screen is for those who aren't signed in", async () => {
  const title = new Hono().get("/", skipTitle, (c) => c.text("title"));
  const open = async (cookie = "") => {
    const reply = await title.request("/", { headers: { cookie } });
    return reply.headers.get("location") ?? (await reply.text());
  };
  expect(await open()).toBe("title");
  const { headers } = await app.request("/api/auth/guest", {
    method: "POST",
    headers: { origin: "http://localhost" },
  });
  const cookie = headers.get("set-cookie")?.split(";")[0] ?? "";
  expect(await open(cookie)).toBe("/home");
  // Coming by here keeps them signed in, as anything else they do.
  const renewed = async () =>
    (await title.request("/", { headers: { cookie } })).headers.has("set-cookie");
  expect(await renewed()).toBe(false);
  await db
    .updateTable("sessions")
    .set({ expires_at: new Date(Date.now() + 9 * 86_400_000) })
    .execute();
  expect(await renewed()).toBe(true);
  expect(await renewed()).toBe(false);
  // As that of a guest who has been away for so long that they were forgotten.
  await db.deleteFrom("sessions").execute();
  expect(await open(cookie)).toBe("title");
});

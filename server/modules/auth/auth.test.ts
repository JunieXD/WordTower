import { sql } from "kysely";
import { expect, test } from "vitest";
import { ok, refusal, visitor } from "../../../test/client.ts";
import { app } from "../../app.ts";
import { db } from "../../platform/db.ts";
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

import { expect, test } from "vitest";
import { ok, refusal, visitor } from "../../../test/client.ts";
import { player } from "../../../test/fixtures.ts";
import { db } from "../../platform/db.ts";

test("people can tell the site something, signed in or not, a few times a day", async () => {
  const stranger = visitor();
  await ok(stranger.messages.$post({ json: { text: "忘了密码" } }));
  const { api, id } = await player();
  const tell = (text: string) => api.messages.$post({ json: { text } });
  expect(await refusal(tell("  "))).toBe("400 invalid_request");
  for (let i = 1; i <= 5; i++) await ok(tell(` 第 ${i} 条 `));
  expect(await refusal(tell("再来一条"))).toBe("429 rate_limited");
  expect(
    await db.selectFrom("messages").select(["user_id", "text"]).orderBy("id").execute(),
  ).toEqual([
    { user_id: null, text: "忘了密码" },
    ...[1, 2, 3, 4, 5].map((i) => ({ user_id: id, text: `第 ${i} 条` })),
  ]);
});

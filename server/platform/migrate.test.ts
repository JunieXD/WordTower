import { sql } from "kysely";
import { expect, test } from "vitest";
import { db } from "./db.ts";
import { migrate } from "./migrate.ts";

test("a version put back takes the tables as a later one left them", async () => {
  await migrate();
  await sql`INSERT INTO kysely_migration (name, timestamp) VALUES ('9999_later.sql', now()::text)`.execute(
    db,
  );
  await expect(migrate()).resolves.toBeUndefined();
});

import { readdir, readFile } from "node:fs/promises";
import { sql } from "kysely";
import { Migrator, type Migration } from "kysely/migration";
import { db } from "./db.ts";

const dir = new URL("../../db/migrations/", import.meta.url);

export async function migrate() {
  const migrations: Record<string, Migration> = {};
  for (const file of await readdir(dir)) {
    const text = await readFile(new URL(file, dir), "utf8");
    migrations[file] = {
      async up(trx) {
        await sql.raw(text).execute(trx);
      },
    };
  }
  if (await isAhead(Object.keys(migrations))) return;
  // Kysely holds a PostgreSQL advisory lock and runs everything in one transaction.
  const { error } = await new Migrator({
    db,
    provider: { getMigrations: () => Promise.resolve(migrations) },
  }).migrateToLatest();
  if (error) throw new Error("Migration failed", { cause: error });
}

// Whether a later version has been here: this one was put back after a deploy that failed. Every
// migration leaves the version before it working (docs/development.md), so it takes the tables as
// they are.
async function isAhead(known: string[]) {
  const { rows } = await sql<{ made: boolean }>`
    SELECT to_regclass('kysely_migration') IS NOT NULL AS made`.execute(db);
  if (!rows[0]?.made) return false;
  const { rows: done } = await sql<{ name: string }>`
    SELECT name FROM kysely_migration`.execute(db);
  return done.some(({ name }) => !known.includes(name));
}

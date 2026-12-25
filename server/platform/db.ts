import { Kysely, PostgresDialect } from "kysely";
import { Pool, types } from "pg";
import type { DB } from "../../db/types.ts";
import { env } from "./env.ts";
import { log } from "./log.ts";

// Counts come as bigint and stay far below 2^53. Days stay "2026-12-23" instead of becoming a
// moment in the server's time zone.
types.setTypeParser(types.builtins.INT8, Number);
types.setTypeParser(types.builtins.DATE, (day) => day);

const pool = new Pool({
  connectionString: env.DATABASE_URL,
  max: 10,
  // Compiling a query takes longer than any of ours run.
  options: "-c jit=off",
});
// Idle connections break when PostgreSQL restarts. pg drops them from the pool, but crashes the
// process if nobody listens for the error.
pool.on("error", (error) => log("error", "Idle database connection failed", { error }));

export const db = new Kysely<DB>({ dialect: new PostgresDialect({ pool }) });

// The database, or a transaction on it.
export type Executor = Kysely<DB>;

// For ILIKE: whatever has this somewhere in it.
export const containing = (text: string) => `%${text.replace(/[\\%_]/g, "\\$&")}%`;

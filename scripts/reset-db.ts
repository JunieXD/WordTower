// Empties the local database and sets it up again.
import { sql } from "kysely";
import { db } from "../server/platform/db.ts";
import { env } from "../server/platform/env.ts";
import { migrate } from "../server/platform/migrate.ts";

const { hostname } = new URL(env.DATABASE_URL);
if (hostname !== "127.0.0.1" && hostname !== "localhost") throw new Error("只能清空本机的数据库");
await sql`DROP SCHEMA public CASCADE; CREATE SCHEMA public`.execute(db);
await migrate();
await db.destroy();

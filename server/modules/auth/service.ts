import { sql } from "kysely";
import { DatabaseError } from "pg";
import { db, type Executor } from "../../platform/db.ts";
import { AppError } from "../../platform/errors.ts";
import type { Viewer } from "../../platform/http.ts";
import { checkPassword, hashPassword } from "../../platform/passwords.ts";
import { hashToken, newToken } from "../../platform/tokens.ts";

export const SESSION_DAYS = 30;
const lasting = sql<Date>`now() + make_interval(days => ${SESSION_DAYS})`;

type Account = { username: string; password: string };

function nameTaken(error: unknown): never {
  if (error instanceof DatabaseError && error.constraint === "users_username") {
    throw new AppError(409, "name_taken", "这个用户名已经有人用了，换一个吧", { cause: error });
  }
  throw error;
}

export async function register({ username, password }: Account): Promise<Viewer> {
  const password_hash = await hashPassword(password);
  return db
    .insertInto("users")
    .values({ username, password_hash })
    .returning(["id", "username"])
    .executeTakeFirstOrThrow()
    .catch(nameTaken);
}

export async function newGuest(): Promise<Viewer> {
  return db
    .insertInto("users")
    .defaultValues()
    .returning(["id", "username"])
    .executeTakeFirstOrThrow();
}

// Turns a guest into an account, with everything they have done.
export async function claim(userId: number, { username, password }: Account): Promise<Viewer> {
  const password_hash = await hashPassword(password);
  const { numUpdatedRows } = await db
    .updateTable("users")
    .set({ username, password_hash })
    .where("id", "=", userId)
    .where("username", "is", null)
    .executeTakeFirst()
    .catch(nameTaken);
  if (numUpdatedRows === 0n) throw new AppError(409, "not_guest", "你已经有账号了");
  return { id: userId, username };
}

export async function rename(id: number, username: string): Promise<Viewer> {
  await db.updateTable("users").set({ username }).where("id", "=", id).execute().catch(nameTaken);
  return { id, username };
}

// Checked against when there is no such user, so that takes as long as a wrong password.
const nobody = hashPassword("nobody");

export async function login({ username, password }: Account) {
  const user = await db
    .selectFrom("users")
    .select(["id", "password_hash"])
    .where(sql`lower(username)`, "=", username.toLowerCase())
    .executeTakeFirst();
  const right = await checkPassword(password, user?.password_hash ?? (await nobody));
  const refused = new AppError(401, "wrong_password", "用户名或密码不对");
  if (!user || !right) throw refused;
  return db.transaction().execute(async (trx) => {
    // It may have been changed while it was being checked. A change that comes now waits for this
    // session, and ends it.
    const viewer = await trx
      .selectFrom("users")
      .select(["id", "username"])
      .where("id", "=", user.id)
      .where("password_hash", "=", user.password_hash)
      .forShare()
      .executeTakeFirst();
    if (!viewer) throw refused;
    return { viewer, token: await startSession(viewer.id, trx) };
  });
}

// Whoever changes it may think that someone else knows it: it signs out everywhere but here.
export async function changePassword(
  userId: number,
  { now, next }: { now: string; next: string },
  token: string,
) {
  const { password_hash } = await db
    .selectFrom("users")
    .select("password_hash")
    .where("id", "=", userId)
    .executeTakeFirstOrThrow();
  const refused = new AppError(403, "wrong_password", "现在的密码不对");
  if (password_hash === null || !(await checkPassword(now, password_hash))) throw refused;
  const changed = await hashPassword(next);
  await db.transaction().execute(async (trx) => {
    const { numUpdatedRows } = await trx
      .updateTable("users")
      .set({ password_hash: changed })
      .where("id", "=", userId)
      .where("password_hash", "=", password_hash)
      .executeTakeFirst();
    // Changed from somewhere else in the meantime.
    if (numUpdatedRows === 0n) throw refused;
    await trx
      .deleteFrom("sessions")
      .where("user_id", "=", userId)
      .where("token_hash", "!=", hashToken(token))
      .execute();
  });
}

// On so many devices at once; signing in on one more signs out of the one it was longest ago on.
const MOST_SESSIONS = 10;

export async function startSession(userId: number, executor: Executor = db) {
  const token = newToken();
  await executor
    .insertInto("sessions")
    .values({ token_hash: hashToken(token), user_id: userId, expires_at: lasting })
    .execute();
  await sql`DELETE FROM sessions WHERE token_hash IN (
    SELECT token_hash FROM sessions WHERE user_id = ${userId}
    ORDER BY expires_at DESC OFFSET ${MOST_SESSIONS})`.execute(executor);
  return token;
}

export async function endSession(token: string) {
  await db.deleteFrom("sessions").where("token_hash", "=", hashToken(token)).execute();
}

// Who the cookie belongs to. A session in use lasts: once a day its end moves back.
export async function viewerOf(
  token: string,
): Promise<{ viewer: Viewer; renewed: boolean } | null> {
  const token_hash = hashToken(token);
  const session = await db
    .selectFrom("sessions as s")
    .innerJoin("users as u", "u.id", "s.user_id")
    .select([
      "u.id",
      "u.username",
      sql<boolean>`s.expires_at < now() + make_interval(days => ${SESSION_DAYS - 1})`.as("aging"),
    ])
    .where("s.token_hash", "=", token_hash)
    .where("s.expires_at", ">", sql<Date>`now()`)
    .executeTakeFirst();
  if (!session) return null;
  const { aging, ...viewer } = session;
  if (aging) {
    await db
      .updateTable("sessions")
      .set({ expires_at: lasting })
      .where("token_hash", "=", token_hash)
      .execute();
  }
  return { viewer, renewed: aging };
}

// Guests who haven't been back for this long won't be.
const GUEST_DAYS = 14;

// Sessions that have ended, and with their last one the guests nobody can come back as.
export async function clearSessions() {
  await sql`
    DELETE FROM sessions s USING users u
    WHERE u.id = s.user_id AND s.expires_at < now() + CASE WHEN u.username IS NULL
      THEN make_interval(days => ${SESSION_DAYS - GUEST_DAYS}) ELSE interval '0' END`.execute(db);
  await db
    .deleteFrom("users as u")
    .where("u.username", "is", null)
    .where((eb) =>
      eb.not(
        eb.exists(
          eb.selectFrom("sessions as s").select("s.user_id").whereRef("s.user_id", "=", "u.id"),
        ),
      ),
    )
    .execute();
}

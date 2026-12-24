// Helps someone with their account, on the server:
//   docker exec wordtower node scripts/person.ts <name>                  how they are doing
//   docker exec wordtower node scripts/person.ts <name> password         a new password, when they forgot
//   docker exec wordtower node scripts/person.ts <name> rename <other>   when a name can't stay
//   docker exec wordtower node scripts/person.ts <name> delete <name>    all there is of them, for good
import { randomInt } from "node:crypto";
import { sql } from "kysely";
import { db } from "../server/platform/db.ts";
import { hashPassword } from "../server/platform/passwords.ts";

const [name = "", what, other = ""] = process.argv.slice(2);

const person = await db
  .selectFrom("users as u")
  .select((eb) => [
    "u.id",
    "u.username",
    "u.created_at",
    "u.best_floor",
    "u.exp",
    eb
      .selectFrom("answers as a")
      .select(({ fn }) => fn.max("a.answered_at").as("last"))
      .whereRef("a.user_id", "=", "u.id")
      .as("last_answer"),
    // To tell by whether someone is who they say, before giving them a new password.
    eb
      .selectFrom("libraries as l")
      .select(sql<string>`string_agg(l.name, '、')`.as("names"))
      .whereRef("l.owner_id", "=", "u.id")
      .as("libraries"),
  ])
  .where(sql`lower(username)`, "=", name.toLowerCase())
  .executeTakeFirst();

// Nothing that is easily taken for something else.
const LETTERS = "abcdefghjkmnpqrstuvwxyz23456789";

async function help(id: number) {
  switch (what) {
    case undefined:
      console.table([person]);
      return;
    case "password": {
      const password = Array.from({ length: 8 }, () => LETTERS[randomInt(LETTERS.length)]).join("");
      const password_hash = await hashPassword(password);
      await db.updateTable("users").set({ password_hash }).where("id", "=", id).execute();
      await db.deleteFrom("sessions").where("user_id", "=", id).execute();
      console.log(`新密码是 ${password}，请对方登录后在“我的”里改掉。各处的登录都已失效。`);
      return;
    }
    case "rename":
      if (other === "") break;
      await db.updateTable("users").set({ username: other }).where("id", "=", id).execute();
      console.log(`改名为 ${other}，以后用新名字登录。`);
      return;
    case "delete":
      if (other !== name) break;
      await db.deleteFrom("users").where("id", "=", id).execute();
      console.log(`${name} 的账号和记录都删掉了。`);
      return;
  }
  console.error("看这个文件开头的用法");
  process.exitCode = 1;
}

if (person) await help(person.id);
else {
  console.error(`没有叫 ${name} 的人`);
  process.exitCode = 1;
}
await db.destroy();

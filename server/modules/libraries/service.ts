import { sql } from "kysely";
import { MOST_LIBRARIES, MOST_WORDS } from "../../../shared/limits.ts";
import { db, type Executor } from "../../platform/db.ts";
import { AppError } from "../../platform/errors.ts";

// Whether there is anything to ask about a word.
export const hasQuestion = (word: ReturnType<typeof sql>) => sql<boolean>`EXISTS (
  SELECT 1 FROM question_words qw
  WHERE qw.word_id = ${word} AND qw.type = 'context' AND NOT qw.retired)`;

// Whether a word is in one of the libraries someone learns from.
export const isLearned = (
  userId: number,
  word: "uw.word_id" | "qw.word_id",
) => sql<boolean>`EXISTS (
  SELECT 1 FROM library_words lw JOIN user_libraries ul USING (library_id)
  WHERE ul.user_id = ${userId} AND lw.word_id = ${sql.ref(word)})`;

// Where the words go that someone looks up. It is one of their own libraries, known by its name, and
// there from the first of them on.
const NOTEBOOK = "生词本";

// Whether it is in one they chose themselves: any but the notebook.
export const isChosen = (userId: number, word: "l.word_id") => sql<boolean>`EXISTS (
  SELECT 1 FROM library_words lw JOIN user_libraries ul USING (library_id)
    JOIN libraries chosen ON chosen.id = library_id
  WHERE ul.user_id = ${userId} AND lw.word_id = ${sql.ref(word)} AND chosen.name <> ${NOTEBOOK})`;

export const isNoted = (userId: number) => sql<boolean>`EXISTS (
  SELECT 1 FROM libraries l JOIN library_words lw ON lw.library_id = l.id
  WHERE l.owner_id = ${userId} AND l.name = ${NOTEBOOK} AND lw.word_id = w.id)`;

const missing = () => new AppError(404, "not_found", "未找到该词库");

// The built-in ones and one's own: nobody sees anyone else's.
export async function listLibraries(userId: number) {
  const { rows } = await sql<{
    id: number;
    tag: string | null;
    name: string;
    words: number;
    // Those nothing can be asked about, in a library of one's own.
    unasked: number;
    learned: number;
    position: number | null;
  }>`
    SELECT l.id, l.tag, l.name, ul.position,
      (SELECT count(*) FROM library_words lw WHERE lw.library_id = l.id) AS words,
      (SELECT count(*) FROM library_words lw WHERE l.owner_id IS NOT NULL
        AND lw.library_id = l.id AND NOT ${hasQuestion(sql`lw.word_id`)}) AS unasked,
      (SELECT count(*) FROM library_words lw JOIN user_words uw USING (word_id)
        WHERE lw.library_id = l.id AND uw.user_id = ${userId}) AS learned
    FROM libraries l
    LEFT JOIN user_libraries ul ON ul.library_id = l.id AND ul.user_id = ${userId}
    WHERE l.owner_id IS NULL OR l.owner_id = ${userId}
    ORDER BY ul.position, l.owner_id NULLS FIRST, l.id`.execute(db);
  return rows;
}

// Learns from these from now on.
export async function selectLibraries(userId: number, ids: number[]) {
  const wanted = [...new Set(ids)];
  await db.transaction().execute(async (trx) => {
    const visible = await trx
      .selectFrom("libraries")
      .select("id")
      .where("id", "in", wanted.length > 0 ? wanted : [0])
      .where((eb) => eb.or([eb("owner_id", "is", null), eb("owner_id", "=", userId)]))
      .execute();
    if (visible.length !== wanted.length) throw missing();
    // Two of these at once would both insert after both have deleted.
    await trx.selectFrom("users").select("id").where("id", "=", userId).forUpdate().execute();
    await trx.deleteFrom("user_libraries").where("user_id", "=", userId).execute();
    if (wanted.length > 0) {
      await trx
        .insertInto("user_libraries")
        .values(wanted.map((library_id, position) => ({ user_id: userId, library_id, position })))
        .execute();
    }
  });
  return listLibraries(userId);
}

export async function createLibrary(userId: number, name: string, executor: Executor = db) {
  const { count } = await executor
    .selectFrom("libraries")
    .select(({ fn }) => fn.countAll<number>().as("count"))
    .where("owner_id", "=", userId)
    .executeTakeFirstOrThrow();
  if (count >= MOST_LIBRARIES) {
    throw new AppError(409, "too_many", `最多可以创建 ${MOST_LIBRARIES} 个词库`);
  }
  return executor
    .insertInto("libraries")
    .values({ owner_id: userId, name })
    .returning("id")
    .executeTakeFirstOrThrow();
}

// Puts a word they looked up among the others, to learn it (questions/select.ts). Without room for it
// nothing happens: they only wanted to know what it means.
export async function noteWord(trx: Executor, userId: number, wordId: number) {
  const own = await trx
    .selectFrom("libraries")
    .select(["id", "name"])
    .where("owner_id", "=", userId)
    .orderBy("id")
    .execute();
  let notebook = own.find(({ name }) => name === NOTEBOOK)?.id;
  if (notebook === undefined) {
    if (own.length >= MOST_LIBRARIES) return;
    ({ id: notebook } = await createLibrary(userId, NOTEBOOK, trx));
    await sql`INSERT INTO user_libraries (user_id, library_id, position)
      SELECT ${userId}, ${notebook}, coalesce(max(position) + 1, 0)
      FROM user_libraries WHERE user_id = ${userId}`.execute(trx);
  }
  await sql`INSERT INTO library_words (library_id, word_id)
    SELECT ${notebook}::int, ${wordId}::int
    WHERE (SELECT count(*) FROM library_words WHERE library_id = ${notebook}) < ${MOST_WORDS}
    ON CONFLICT DO NOTHING`.execute(trx);
}

async function assertOwned(executor: Executor, userId: number, id: number) {
  const library = await executor
    .selectFrom("libraries")
    .select(["id", "name"])
    .where("id", "=", id)
    .where("owner_id", "=", userId)
    .executeTakeFirst();
  if (!library) throw missing();
  return library;
}

export async function ownLibrary(userId: number, id: number) {
  const library = await assertOwned(db, userId, id);
  const words = await db
    .selectFrom("library_words as lw")
    .innerJoin("words as w", "w.id", "lw.word_id")
    .select(["w.id", "w.text", "w.phonetic", "w.meaning", hasQuestion(sql`w.id`).as("asked")])
    .where("lw.library_id", "=", id)
    .orderBy("w.text")
    .execute();
  return { ...library, words };
}

// Takes what was changed, not the list as it was left: words may have come in since (noteWord).
export async function updateLibrary(
  userId: number,
  id: number,
  change: { name: string; add: number[]; remove: number[] },
) {
  await db.transaction().execute(async (trx) => {
    await assertOwned(trx, userId, id);
    await trx
      .updateTable("libraries")
      .set({ name: change.name, updated_at: sql<Date>`now()` })
      .where("id", "=", id)
      .execute();
    await sql`DELETE FROM library_words
      WHERE library_id = ${id} AND word_id = ANY (${change.remove}::int[])`.execute(trx);
    await sql`INSERT INTO library_words (library_id, word_id)
      SELECT ${id}, w.id FROM words w WHERE w.id = ANY (${change.add}::int[])
      ON CONFLICT DO NOTHING`.execute(trx);
    const { count } = await trx
      .selectFrom("library_words")
      .select(({ fn }) => fn.countAll<number>().as("count"))
      .where("library_id", "=", id)
      .executeTakeFirstOrThrow();
    if (count > MOST_WORDS)
      throw new AppError(409, "too_many", `每个词库最多 ${MOST_WORDS} 个单词`);
  });
}

export async function removeLibrary(userId: number, id: number) {
  const { numDeletedRows } = await db
    .deleteFrom("libraries")
    .where("id", "=", id)
    .where("owner_id", "=", userId)
    .executeTakeFirst();
  if (numDeletedRows === 0n) throw missing();
}

import { argon2, randomBytes, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";

const hash = promisify(argon2);

// OWASP's settings for argon2id. Each run takes 19 MB while it lasts, so they queue.
const PARAMETERS = { memory: 19_456, passes: 2, parallelism: 1, tagLength: 32 };
let last: Promise<unknown> = Promise.resolve();

function run(password: string, nonce: Buffer) {
  const next = last.then(() => hash("argon2id", { message: password, nonce, ...PARAMETERS }));
  last = next.catch(() => undefined);
  return next;
}

// "<salt>.<hash>", both in base64url.
export async function hashPassword(password: string) {
  const salt = randomBytes(16);
  return `${salt.toString("base64url")}.${(await run(password, salt)).toString("base64url")}`;
}

export async function checkPassword(password: string, stored: string) {
  const [salt = "", expected = ""] = stored.split(".");
  const actual = await run(password, Buffer.from(salt, "base64url"));
  return timingSafeEqual(actual, Buffer.from(expected, "base64url"));
}

import { z } from "zod";

export const env = z
  .object({
    DATABASE_URL: z.url(),
    // Kept as a bare origin, so it compares with Origin headers.
    PUBLIC_URL: z.url().transform((url) => new URL(url).origin),
    ECNU_API_KEY: z.string().min(1),
    PORT: z.coerce.number().int().default(3000),
    // Whether to write questions for the words that have none. Off where another copy does.
    FILL_QUESTIONS: z.stringbool().default(true),
    // How many requests to the chat model may run at once. The account allows 3.
    CHAT_SLOTS: z.coerce.number().int().min(1).max(3).default(2),
  })
  .parse(process.env);

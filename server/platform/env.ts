import { z } from "zod";

export const env = z
  .object({
    DATABASE_URL: z.url(),
    // Kept as a bare origin, so it compares with Origin headers.
    PUBLIC_URL: z.url().transform((url) => new URL(url).origin),
    ECNU_API_KEY: z.string().min(1),
    PORT: z.coerce.number().int().default(3000),
    // What the model may be used for in a day, for everyone together, in the school's credits. The
    // account has 25000 for seven days. Marking a translation takes 0.03 to 0.07.
    MODEL_CREDITS_A_DAY: z.coerce.number().min(0).default(50),
  })
  .parse(process.env);

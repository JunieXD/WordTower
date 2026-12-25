import { z } from "zod";

export const env = z
  .object({
    DATABASE_URL: z.url(),
    // Kept as a bare origin, so it compares with Origin headers.
    PUBLIC_URL: z.url().transform((url) => new URL(url).origin),
    PORT: z.coerce.number().int().default(3000),
  })
  .parse(process.env);

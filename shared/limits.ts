// How much anyone may use the site, so that nobody can use up the server for all the others. A day
// here is a day of the daily challenge (day.ts).

// Questions someone can answer before they need an account, in all.
export const TRIAL = 50;

// With one, in a day.
export const DAILY_QUESTIONS = 400;

// Libraries of one's own, and words in each.
export const MOST_LIBRARIES = 20;
export const MOST_WORDS = 2000;

// Why someone isn't asked anything for now.
export type Stop = "trial" | "day";

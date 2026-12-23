// How much anyone may use the site, so that nobody can use up the server or the model's allowance
// for all the others. A day here is a day of the daily challenge (day.ts).

// Questions someone can answer before they need an account, in all.
export const TRIAL = 50;

// With one, in a day. The model marks translations; when it has marked this many the words are
// asked about in other ways.
export const DAILY_QUESTIONS = 400;
export const DAILY_TRANSLATIONS = 20;

// Libraries of one's own, and words in each.
export const MOST_LIBRARIES = 20;
export const MOST_WORDS = 2000;

// Why someone isn't asked anything for now.
export type Stop = "trial" | "day";

import { createContext } from "react";

// The question whose text someone is reading.
export const InQuestion = createContext<number | undefined>(undefined);

// Shows the question before this one again; null when there is none.
export const LookBack = createContext<(() => void) | null>(null);

// Told whether someone is looking a word up, by whatever text they do it in; in a fight the time
// stands still meanwhile.
export const LookingUp = createContext<(on: boolean) => void>(() => undefined);

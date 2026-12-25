import { createContext } from "react";

// Told whether someone is looking a word up, by whatever text they do it in; in a fight the time
// stands still meanwhile.
export const LookingUp = createContext<(on: boolean) => void>(() => undefined);

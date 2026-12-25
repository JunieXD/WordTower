import { useEffect, useRef, useState } from "react";
import { messageOf } from "../api.ts";
import { toast } from "./toast.tsx";

export type Page<Item> = { items: Item[]; more: boolean };

// Asked for once they pause.
const PAUSE = 300;

// A list that comes in pages, each from the last item of the one before on, and what someone is looking
// for in it.
export function usePages<Item>(
  first: Page<Item>,
  load: (looking: string, last?: Item) => Promise<Page<Item>>,
  keyOf: (item: Item) => string | number,
) {
  // With what they were looking for when it came.
  const [page, setPage] = useState({ ...first, of: "" });
  const [busy, setBusy] = useState(false);
  const [looking, setLooking] = useState("");
  // Of all that was asked for only the last counts.
  const asked = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  async function turn(wanted: string, last?: Item) {
    const mine = ++asked.current;
    setBusy(true);
    try {
      const next = await load(wanted, last);
      if (mine !== asked.current) return;
      setPage((before) => {
        if (last === undefined) return { ...next, of: wanted };
        // The last one may come again, and so may one that has moved here since.
        const there = new Set(before.items.map(keyOf));
        const others = next.items.filter((item) => !there.has(keyOf(item)));
        return { ...before, more: next.more, items: [...before.items, ...others] };
      });
    } catch (error) {
      if (mine === asked.current) toast(messageOf(error), "bad");
    } finally {
      if (mine === asked.current) setBusy(false);
    }
  }
  // What is there is for something else: looking for this went wrong.
  const failed = !busy && page.of !== looking.trim();
  return {
    items: failed ? [] : page.items,
    more: failed || page.more,
    failed,
    busy,
    looking,
    look: (text: string) => {
      setLooking(text);
      // What is on its way isn't wanted any more, nor is more of what is there.
      asked.current++;
      setBusy(true);
      clearTimeout(timer.current);
      timer.current = setTimeout(() => void turn(text.trim()), PAUSE);
    },
    loadMore: () => {
      const wanted = looking.trim();
      void turn(wanted, failed ? undefined : page.items.at(-1));
    },
  };
}

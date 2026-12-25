import { useEffect, useState } from "react";
import { keep, kept } from "../kept.ts";
import type { InstallEvent } from "../types.d.ts";
import { Icon } from "./icon.tsx";
import { Button, Panel } from "./ui.tsx";

const KEY = "install-dismissed";

let offer: InstallEvent | null = null;
let changed: (() => void) | null = null;

if (typeof window !== "undefined") {
  addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    offer = event;
    changed?.();
  });
}

const wanted = () => offer !== null && kept(KEY) === null;

export function Install() {
  const [available, setAvailable] = useState(wanted);
  useEffect(() => {
    changed = () => setAvailable(wanted());
    return () => {
      changed = null;
    };
  }, []);
  if (!available) return null;

  function close() {
    keep(KEY, "1");
    setAvailable(false);
  }
  return (
    <Panel className="flex items-center gap-4 p-4!">
      <p className="flex-1">添加到桌面，可以像应用一样打开。</p>
      <Button
        size="sm"
        onClick={() => {
          void offer?.prompt().finally(close);
        }}
      >
        添加
      </Button>
      <button
        type="button"
        aria-label="关闭"
        onClick={close}
        className="-mr-2 grid size-10 place-items-center text-soft hover:text-ink"
      >
        <Icon name="close" />
      </button>
    </Panel>
  );
}

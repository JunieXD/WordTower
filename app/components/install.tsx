import { useEffect, useState } from "react";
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

function dismissed() {
  try {
    return localStorage.getItem(KEY) !== null;
  } catch {
    return true;
  }
}

export function Install() {
  const [available, setAvailable] = useState(() => offer !== null && !dismissed());
  useEffect(() => {
    changed = () => setAvailable(offer !== null && !dismissed());
    return () => {
      changed = null;
    };
  }, []);
  if (!available) return null;

  function close() {
    try {
      localStorage.setItem(KEY, "1");
    } catch {
      // Then it asks again next time.
    }
    setAvailable(false);
  }
  return (
    <Panel className="flex items-center gap-4 p-4!">
      <p className="flex-1">放到桌面，像应用一样打开。</p>
      <Button
        size="sm"
        onClick={() => {
          void offer?.prompt().finally(close);
        }}
      >
        添加
      </Button>
      <button type="button" aria-label="不用了" onClick={close} className="p-2 text-soft">
        <Icon name="close" />
      </button>
    </Panel>
  );
}

declare module "react" {
  interface CSSProperties {
    [name: `--${string}`]: string | number;
  }
}

// Chrome's offer to put the site on the home screen.
export type InstallEvent = Event & { prompt: () => Promise<unknown> };

declare global {
  interface Window {
    // What app/early.js has asked for, by its address.
    early?: Record<string, Promise<Response | null>>;
    // The button someone pressed before it worked.
    pressed?: HTMLButtonElement | null;
  }
  interface WindowEventMap {
    beforeinstallprompt: InstallEvent;
  }
}

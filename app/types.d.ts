declare module "react" {
  interface CSSProperties {
    [name: `--${string}`]: string | number;
  }
}

// Chrome's offer to put the site on the home screen.
export type InstallEvent = Event & { prompt: () => Promise<unknown> };

declare global {
  interface WindowEventMap {
    beforeinstallprompt: InstallEvent;
  }
}

import type { ReactNode } from "react";

// What is below the fight when nothing is asked: a run is over, has to wait, or takes a rest.
export function Below({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
      <div className="rise mx-auto grid max-w-3xl gap-4 px-3.5 pt-4 pb-[calc(1.25rem+env(safe-area-inset-bottom))] sm:gap-5 sm:px-6 sm:pt-5">
        {children}
      </div>
    </div>
  );
}

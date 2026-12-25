import type { ReactNode } from "react";

// What is below the fight when nothing is asked: a run is over, has to wait, or takes a rest.
export function Below({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
      <div className="rise mx-auto grid max-w-3xl gap-5 px-4 pt-5 pb-[calc(1.5rem+env(safe-area-inset-bottom))] sm:px-6">
        {children}
      </div>
    </div>
  );
}

import type { ComponentProps, ReactNode } from "react";
import { Link, type LinkProps } from "react-router";
import { Icon, type IconName } from "./icon.tsx";

const LOOKS = { main: "key-main", plain: "", danger: "key-danger" };
const SIZES = {
  sm: "min-h-9 px-3 text-sm",
  md: "min-h-11 px-4 text-base",
  lg: "min-h-14 px-6 text-lg",
};

type Look = { look?: keyof typeof LOOKS; size?: keyof typeof SIZES };

function keyClass({ look = "main", size = "md" }: Look, className = "") {
  return `key inline-flex items-center justify-center gap-[0.6em] py-1.5 leading-tight select-none disabled:opacity-50 ${LOOKS[look]} ${SIZES[size]} ${className}`;
}

export function Button({
  look,
  size,
  busy = false,
  className,
  children,
  disabled,
  type = "button",
  ...props
}: ComponentProps<"button"> & Look & { busy?: boolean }) {
  return (
    <button
      {...props}
      type={type}
      disabled={disabled === true || busy}
      aria-busy={busy}
      className={keyClass({ ...(look && { look }), ...(size && { size }) }, className)}
    >
      {busy && <Icon name="hourglass" />}
      {children}
    </button>
  );
}

export function ButtonLink({ look, size, className, ...props }: LinkProps & Look) {
  return (
    <Link
      {...props}
      className={keyClass({ ...(look && { look }), ...(size && { size }) }, className)}
    />
  );
}

// A window on the wall, which is what everything on the pages is in.
export function Panel({ className = "", ...props }: ComponentProps<"section">) {
  return <section {...props} className={`window p-5 ${className}`} />;
}

// What stays in sight at the bottom of a page while the rest goes behind it.
export function BottomBar({ className = "", ...props }: ComponentProps<"div">) {
  return (
    <div
      {...props}
      className={`walled sticky bottom-[calc(4rem+env(safe-area-inset-bottom))] z-10 -mx-4 mt-2 px-4 py-4 sm:-mx-6 sm:px-6 lg:bottom-0 lg:-mx-2 lg:px-2 ${className}`}
    />
  );
}

// One of a list of things to press, each across all of its window.
export const rowClass =
  "group flex min-h-15 w-full items-center gap-3 px-5 text-left hover:bg-well focus-visible:outline-offset-0";

// What such a line says, with an arrow when it leads on; `value` is what there is of it.
export function RowText({
  icon,
  value,
  children,
}: {
  icon: IconName;
  value?: ReactNode;
  children: ReactNode;
}) {
  return (
    <>
      <Icon name={icon} className="text-xl" />
      <span className="flex-1">{children}</span>
      {value !== undefined && <span className="text-lg">{value}</span>}
      <Icon name="next" className="text-soft group-hover:text-ink" />
    </>
  );
}

export function Meter({
  value,
  max,
  className = "text-exp",
  label,
}: {
  value: number;
  max: number;
  // The colour, as that of a text.
  className?: string;
  label: string;
}) {
  const share = max > 0 ? Math.max(0, Math.min(1, value / max)) : 0;
  return (
    <div className="slot relative h-[calc(4*var(--u))]">
      <meter
        aria-label={label}
        value={value}
        max={max}
        className="absolute inset-0 size-full opacity-0"
      />
      <div className={`bar h-full ${className}`} style={{ width: `${share * 100}%` }} />
    </div>
  );
}

export function Field({
  label,
  hint,
  className = "",
  ...props
}: ComponentProps<"input"> & { label: string; hint?: string }) {
  return (
    <label className="block">
      <span className="mb-2 block text-soft">{label}</span>
      <input {...props} className={`${inputClass} ${className}`} />
      {hint !== undefined && <span className="mt-2 block text-sm text-soft">{hint}</span>}
    </label>
  );
}

export function TextArea({
  label,
  className = "",
  ...props
}: ComponentProps<"textarea"> & { label: ReactNode }) {
  return (
    <label className="block">
      <span className="mb-2 block text-soft">{label}</span>
      <textarea {...props} className={`${inputClass} resize-none ${className}`} />
    </label>
  );
}

export const inputClass =
  "slot block min-h-12 w-full appearance-none px-3.5 py-2 text-base text-ink placeholder:text-soft/80 focus-visible:outline-offset-0";

// Whether an answer was right.
export function Verdict({ right, className = "" }: { right: boolean; className?: string }) {
  return (
    <Icon
      name={right ? "check" : "close"}
      className={`${right ? "text-good" : "text-bad"} ${className}`}
    />
  );
}

// Something that went wrong, or is good to know.
export function Notice({ bad = false, children }: { bad?: boolean; children: ReactNode }) {
  return (
    <p role={bad ? "alert" : undefined} className="flex gap-[0.6em]">
      <Icon name={bad ? "close" : "flag"} className={`mt-[0.3em] ${bad ? "text-bad" : ""}`} />
      <span className={bad ? "text-bad" : ""}>{children}</span>
    </p>
  );
}

export function PageTitle({
  icon,
  action,
  children,
}: {
  icon: IconName;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="mb-5 flex min-h-11 flex-wrap items-center justify-between gap-3">
      <h1 className="iconed text-xl">
        <Icon name={icon} />
        {children}
      </h1>
      {action}
    </div>
  );
}

// A number and what it means, one of those in a <dl>.
export function Stat({
  icon,
  name,
  children,
}: {
  icon: IconName;
  name: string;
  children: ReactNode;
}) {
  return (
    <div className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-3">
      <dt className="col-start-2 row-start-2 text-sm text-soft">{name}</dt>
      <dd className="contents">
        <Icon name={icon} className="row-span-2 row-start-1 text-xl" />
        <span className="col-start-2 row-start-1 text-xl">{children}</span>
      </dd>
    </div>
  );
}

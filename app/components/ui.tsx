import { type ComponentProps, type ReactNode, useId, useState } from "react";
import { Link, type LinkProps, useNavigate } from "react-router";
import { Icon, type IconName } from "./icon.tsx";

const LOOKS = { main: "key-main", plain: "", danger: "key-danger" };
const SIZES = {
  sm: "min-h-11 px-3.5 text-sm sm:min-h-9 sm:px-3",
  md: "min-h-11 px-4 text-base",
  lg: "min-h-13 px-6 text-lg sm:min-h-14",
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
      className={`walled sticky bottom-(--menu) z-10 -mx-4 mt-2 px-4 pt-3 pb-[calc(var(--rim)+0.75rem)] sm:-mx-6 sm:px-6 lg:bottom-0 lg:-mx-2 lg:px-2 lg:py-4 ${className}`}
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

// `within`: something to press at the end of the field.
export function Field({
  label,
  hint,
  within,
  className = "",
  ...props
}: ComponentProps<"input"> & { label: string; hint?: string; within?: ReactNode }) {
  const id = useId();
  return (
    <div>
      <label htmlFor={id} className="mb-2 block text-soft">
        {label}
      </label>
      <div className="relative">
        <input
          {...props}
          id={id}
          aria-describedby={hint === undefined ? undefined : `${id}hint`}
          className={`${inputClass} ${className}`}
        />
        {within}
      </div>
      {hint !== undefined && (
        <p id={`${id}hint`} className="mt-2 text-sm text-soft">
          {hint}
        </p>
      )}
    </div>
  );
}

export function PasswordField(props: Omit<ComponentProps<typeof Field>, "type" | "within">) {
  const [visible, setVisible] = useState(false);
  return (
    <Field
      required
      maxLength={100}
      {...props}
      type={visible ? "text" : "password"}
      className="pr-16"
      within={
        <button
          type="button"
          aria-label={visible ? "隐藏密码" : "显示密码"}
          onClick={() => setVisible(!visible)}
          className="absolute inset-y-0 right-0 px-4 text-sm text-link"
        >
          {visible ? "隐藏" : "显示"}
        </button>
      }
    />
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

// Safari on phones enlarges the whole page for text to fill in below 16 pixels.
export const inputClass =
  "slot block min-h-12 w-full appearance-none px-3.5 py-2 text-lg text-ink sm:text-base placeholder:text-soft/80 focus-visible:outline-offset-0";

// Where someone types what they are looking for.
export const Search = ({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
}) => (
  <input
    type="search"
    value={value}
    maxLength={40}
    aria-label={label}
    placeholder={label}
    onChange={(event) => onChange(event.target.value)}
    className={inputClass}
  />
);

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

// `parent`: the page that leads to this one, which on a phone has the way back to it in place of the
// menu.
export function PageTitle({
  icon,
  parent,
  action,
  children,
}: {
  icon: IconName;
  parent?: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  if (parent === undefined) {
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
  return (
    <div className="mb-5 flex min-h-13 items-center justify-between gap-3 max-lg:sticky max-lg:top-0 max-lg:z-10 max-lg:-mx-4 max-lg:bg-board max-lg:px-4 max-lg:pt-[env(safe-area-inset-top)] max-lg:shadow-[0_var(--u)_var(--stone),0_calc(2*var(--u))_var(--edge)] sm:max-lg:-mx-6 sm:max-lg:px-6 lg:min-h-11">
      <h1 className="iconed min-w-0 text-lg lg:text-xl">
        <Back to={parent} />
        <Icon name={icon} className="max-lg:hidden" />
        <span className="truncate">{children}</span>
      </h1>
      {action}
    </div>
  );
}

// Whether the page before this one is ours too: React Router counts them.
function cameFromHere() {
  const state: unknown = history.state;
  return typeof state === "object" && state !== null && "idx" in state && Number(state.idx) > 0;
}

// To where they came from, or when they have come straight here, to the page that leads here.
function Back({ to }: { to: string }) {
  const navigate = useNavigate();
  return (
    <Link
      to={to}
      replace
      aria-label="返回"
      className="-my-1 -ml-3 grid size-11 place-items-center lg:hidden"
      onClick={(event) => {
        if (!cameFromHere()) return;
        event.preventDefault();
        void navigate(-1);
      }}
    >
      <Icon name="back" />
    </Link>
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

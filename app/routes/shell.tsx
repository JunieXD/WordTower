import { matchPath, NavLink, Outlet, useLocation } from "react-router";
import { SITE } from "../../shared/site.ts";
import { Icon, type IconName } from "../components/icon.tsx";

const PAGES: { to: string; name: string; icon: IconName; also?: string[] }[] = [
  { to: "/home", name: "主页", icon: "tower" },
  { to: "/library", name: "词库", icon: "book" },
  { to: "/upgrade", name: "角色", icon: "helmet" },
  { to: "/ranking", name: "排行榜", icon: "trophy" },
  {
    to: "/profile",
    name: "我的",
    icon: "person",
    also: ["/words", "/history", "/monsters", "/guide"],
  },
];

// The pages around the fight, and the menu of them: at the side where there is room, and on phones at
// the bottom of the pages it leads to. Those further on have the way back at the top there, and all
// the room below for themselves.
export default function Shell() {
  const { pathname } = useLocation();
  const listed = PAGES.some(({ to }) => matchPath(to, pathname));
  return (
    // As high as the window at least, or the menu couldn't come down to its place beside a short page.
    // What there is to read is in the middle of the window, with the menu close beside it.
    <div
      className={`lg:grid lg:min-h-[calc(100*var(--vh))] lg:grid-cols-[minmax(8rem,1fr)_minmax(0,40rem)_minmax(0,1fr)] lg:gap-6 lg:px-8 xl:gap-12 ${listed ? "[--menu:calc(3.5rem+env(safe-area-inset-bottom))] [--rim:0px]" : "[--menu:0px] [--rim:env(safe-area-inset-bottom)]"}`}
    >
      <nav
        aria-label="主导航"
        className={`fixed inset-x-0 bottom-0 z-20 bg-board pb-[env(safe-area-inset-bottom)] shadow-[0_calc(-1*var(--u))_var(--stone),0_calc(-2*var(--u))_var(--edge)] ${listed ? "" : "max-lg:hidden"} lg:sticky lg:top-8 lg:h-fit lg:w-max lg:justify-self-end lg:bg-transparent lg:shadow-none`}
      >
        <p className="edged mb-6 hidden text-xl text-torch lg:block">{SITE}</p>
        <ul className="mx-auto flex max-w-md lg:block lg:space-y-2">
          {PAGES.map(({ to, name, icon, also }) => {
            const here = [to, ...(also ?? [])].some((path) => pathname.startsWith(path));
            return (
              <li key={to} className="flex-1">
                <NavLink
                  to={to}
                  prefetch="intent"
                  className={`group relative flex min-h-14 flex-col items-center justify-center gap-1 text-sm leading-none lg:min-h-12 lg:flex-row whitespace-nowrap lg:justify-start lg:gap-2.5 lg:text-base ${here ? "bg-lit text-gold lg:bg-transparent" : "text-soft hover:text-white"}`}
                >
                  <Icon
                    name="next"
                    className={`absolute right-full mr-2 hidden text-torch lg:block ${here ? "" : "opacity-0 group-hover:opacity-60"}`}
                  />
                  <Icon
                    name={icon}
                    className={`text-xl ${here ? "" : "opacity-60 grayscale-50"}`}
                  />
                  {name}
                </NavLink>
              </li>
            );
          })}
        </ul>
      </nav>
      <main
        className={`min-w-0 px-4 pb-[calc(var(--menu)+var(--rim)+2rem)] sm:px-6 lg:px-0 lg:py-8 ${listed ? "pt-[calc(1.25rem+env(safe-area-inset-top))]" : ""}`}
      >
        <div className="mx-auto max-w-2xl">
          <Outlet />
        </div>
      </main>
    </div>
  );
}

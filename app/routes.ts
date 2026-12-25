import { index, layout, route, type RouteConfig } from "@react-router/dev/routes";

export default [
  index("routes/landing.tsx"),
  route("login", "routes/login.tsx"),
  layout("routes/shell.tsx", [
    route("home", "routes/home.tsx"),
    route("library", "routes/libraries.tsx"),
    route("library/:id", "routes/library.tsx"),
    route("words", "routes/words.tsx"),
    route("upgrade", "routes/upgrade.tsx"),
    route("monsters", "routes/monsters.tsx"),
    route("guide", "routes/guide.tsx"),
    route("ranking", "routes/ranking.tsx"),
    route("profile", "routes/profile.tsx"),
    route("history", "routes/history.tsx"),
    route("history/:id", "routes/run.tsx"),
  ]),
  route("combat", "routes/tower.tsx"),
  route("combat/daily", "routes/daily.tsx"),
  route("*", "routes/missing.tsx"),
] satisfies RouteConfig;

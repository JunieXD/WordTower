import { SITE } from "../../shared/site.ts";
import { Battle } from "../battle/battle.tsx";
import { enter } from "../battle/enter.ts";
import type { Route } from "./+types/daily.ts";

export const meta: Route.MetaFunction = () => [{ title: `每日挑战 - ${SITE}` }];

export const clientLoader = ({ request }: Route.ClientLoaderArgs) => enter(request, true);

export default function Daily({ loaderData }: Route.ComponentProps) {
  return <Battle entered={loaderData} />;
}

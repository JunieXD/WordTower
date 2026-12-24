import { SITE } from "../../shared/site.ts";
import { Battle } from "../battle/battle.tsx";
import { enter } from "../battle/enter.ts";
import type { Route } from "./+types/tower.ts";

export const meta: Route.MetaFunction = () => [{ title: `闯塔 - ${SITE}` }];

export const clientLoader = ({ request }: Route.ClientLoaderArgs) => enter(request, false);

export default function Tower({ loaderData }: Route.ComponentProps) {
  return <Battle entered={loaderData} />;
}

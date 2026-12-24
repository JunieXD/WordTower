import { useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router";
import { FEWEST_WORDS } from "../../shared/battle.ts";
import { SITE } from "../../shared/site.ts";
import { api, ask, type Library, messageOf } from "../api.ts";
import { choicesSaved, saveChoice } from "../choices.ts";
import { Dialog } from "../components/dialog.tsx";
import { Icon } from "../components/icon.tsx";
import { toast } from "../components/toast.tsx";
import {
  BottomBar,
  Button,
  ButtonLink,
  Field,
  Meter,
  Notice,
  PageTitle,
  Panel,
} from "../components/ui.tsx";
import { isGuest, signedIn } from "../session.ts";
import type { Route } from "./+types/libraries.ts";

export const meta: Route.MetaFunction = () => [{ title: `词库 - ${SITE}` }];

export async function clientLoader({ request }: Route.ClientLoaderArgs) {
  await Promise.all([signedIn(request), choicesSaved()]);
  return { libraries: await ask(api.libraries.$get()) };
}

const chosenOf = (libraries: Library[]) =>
  libraries.flatMap(({ id, position }) => (position === null ? [] : [id]));

export default function Libraries({ loaderData: { libraries } }: Route.ComponentProps) {
  const [chosen, setChosen] = useState(() => chosenOf(libraries));
  const [creating, setCreating] = useState(false);
  const navigate = useNavigate();
  const [params] = useSearchParams();
  // On the way into the tower, with nothing to learn yet: one choice, and in.
  const [first] = useState(() => params.has("first") && chosen.length === 0);

  // Shown at once; when it can't be saved, what was saved last shows again.
  const saved = useRef(chosen);
  const latest = useRef(0);
  async function choose(ids: number[]) {
    setChosen(ids);
    const choice = ++latest.current;
    const saving = saveChoice(ids);
    // Which waits for the choice (routes/tower.tsx).
    if (first) void navigate("/combat");
    try {
      saved.current = chosenOf(await saving);
    } catch (error) {
      toast(messageOf(error), true);
    }
    if (choice === latest.current) setChosen(saved.current);
  }

  const words = libraries
    .filter(({ id }) => chosen.includes(id))
    .reduce((sum, library) => sum + library.words, 0);
  const create = !isGuest() && (
    <Button look="plain" size="sm" onClick={() => setCreating(true)}>
      <Icon name="plus" />
      新建词库
    </Button>
  );
  return (
    <>
      <PageTitle icon="book" action={!first && create}>
        {first ? "先选一个要背的词库" : "词库"}
      </PageTitle>
      <p className="-mt-2 mb-5 text-soft">
        {first
          ? "选好就开始。以后随时能换，也能几个一起背。"
          : "可以几个一起背，新词从里面轮着出。"}
      </p>
      <Panel className="p-0!">
        <ul>
          {libraries.map((library) => (
            <li key={library.id} className="border-b-[length:var(--u)] border-line last:border-b-0">
              {first ? (
                <button
                  type="button"
                  className="group flex min-h-16 w-full items-center gap-4 px-4 text-left hover:bg-well focus-visible:outline-offset-0"
                  onClick={() => void choose([library.id])}
                >
                  <Book id={library.id} />
                  <span className="flex-1 text-lg">{library.name}</span>
                  <span className="text-sm text-soft">{library.words} 个词</span>
                  <Icon name="next" className="text-soft group-hover:text-ink" />
                </button>
              ) : (
                <Row
                  library={library}
                  learning={chosen.includes(library.id)}
                  onSwitch={(on) =>
                    void choose(
                      on ? [...chosen, library.id] : chosen.filter((id) => id !== library.id),
                    )
                  }
                />
              )}
            </li>
          ))}
        </ul>
      </Panel>
      {first && create && (
        <div className="mt-6 flex items-center gap-4">或者背自己的词：{create}</div>
      )}
      {!first && (
        <BottomBar>
          {words < FEWEST_WORDS ? (
            <Panel className="p-4!">
              <Notice>
                {chosen.length === 0
                  ? "选一个词库才能闯塔。"
                  : `至少要有 ${FEWEST_WORDS} 个词才能闯塔，再选一个词库吧。`}
              </Notice>
            </Panel>
          ) : (
            <ButtonLink to="/combat" size="lg" className="w-full">
              <Icon name="sword" />
              去闯塔
            </ButtonLink>
          )}
        </BottomBar>
      )}
      {creating && <Create onClose={() => setCreating(false)} />}
    </>
  );
}

// Each library is a book in a colour of its own.
function Book({ id }: { id: number }) {
  return (
    <Icon
      name="book"
      className="text-3xl"
      style={{ filter: `hue-rotate(${(id * 67) % 360}deg)` }}
    />
  );
}

function Row({
  library: { id, name, tag, words, unasked, learned },
  learning,
  onSwitch,
}: {
  library: Library;
  learning: boolean;
  onSwitch: (on: boolean) => void;
}) {
  return (
    <div className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-4 gap-y-2 p-4">
      <Book id={id} />
      <h2 className="truncate text-lg">{name}</h2>
      <div className="flex gap-3">
        {tag === null && (
          <ButtonLink to={`/library/${id}`} look="plain" size="sm" aria-label={`编辑：${name}`}>
            <Icon name="pencil" />
          </ButtonLink>
        )}
        <Button
          size="sm"
          look={learning ? "main" : "plain"}
          aria-pressed={learning}
          aria-label={`背这个：${name}`}
          onClick={() => onSwitch(!learning)}
        >
          {learning && <Icon name="check" />}
          {learning ? "在背" : "背这个"}
        </Button>
      </div>
      <div className="col-span-2 col-start-2 grid gap-2">
        <p className="text-sm text-soft">
          {words} 个词{learned > 0 && `，学过 ${learned} 个`}
          {unasked > 0 && `，${unasked} 个还没有题`}
        </p>
        {learned > 0 && <Meter value={learned} max={words} label={`${name}学过的词`} />}
      </div>
    </div>
  );
}

function Create({ onClose }: { onClose: () => void }) {
  const navigate = useNavigate();
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  async function create() {
    setBusy(true);
    try {
      const { id } = await ask(api.libraries.$post({ json: { name } }));
      await navigate(`/library/${id}`);
    } catch (error) {
      setFailure(messageOf(error));
      setBusy(false);
    }
  }
  return (
    <Dialog title="新建词库" onClose={onClose}>
      <form
        className="grid gap-5"
        onSubmit={(event) => {
          event.preventDefault();
          void create();
        }}
      >
        <Field
          label="名字"
          value={name}
          maxLength={30}
          required
          placeholder="比如：这周的生词"
          onChange={(event) => setName(event.target.value)}
        />
        {failure !== null && <Notice bad>{failure}</Notice>}
        <div className="flex justify-end gap-4">
          <Button look="plain" onClick={onClose}>
            取消
          </Button>
          <Button type="submit" busy={busy} disabled={name.trim() === ""}>
            建好去加词
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

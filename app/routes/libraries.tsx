import { type ReactNode, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router";
import { FEWEST_WORDS } from "../../shared/battle.ts";
import { SITE } from "../../shared/site.ts";
import { api, ask, type Library, messageOf } from "../api.ts";
import { choicesSaved, saveChoice } from "../choices.ts";
import { Dialog } from "../components/dialog.tsx";
import { Icon } from "../components/icon.tsx";
import { toast } from "../components/toast.tsx";
import { Button, ButtonLink, Field, Meter, Notice, PageTitle, Panel } from "../components/ui.tsx";
import { signedIn } from "../session.ts";
import type { Route } from "./+types/libraries.ts";

export const meta: Route.MetaFunction = () => [{ title: `词库 - ${SITE}` }];

export async function clientLoader({ request }: Route.ClientLoaderArgs) {
  await Promise.all([signedIn(request), choicesSaved()]);
  return { libraries: await ask(api.libraries.$get()) };
}

export default function Libraries({ loaderData }: Route.ComponentProps) {
  const [libraries, setLibraries] = useState(loaderData.libraries);
  const [creating, setCreating] = useState(false);
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const chosen = libraries.filter((library) => library.position !== null);
  const others = libraries.filter((library) => library.position === null);
  const words = chosen.reduce((sum, library) => sum + library.words, 0);
  // On the way into the tower, with nothing to learn yet: one choice, and in.
  const first = params.has("first") && chosen.length === 0;

  // Shown at once; when it can't be saved, what was saved last shows again.
  const saved = useRef(loaderData.libraries);
  const latest = useRef(0);
  async function choose(ids: number[]) {
    const picked = ids.flatMap((id, position) => {
      const library = libraries.find((l) => l.id === id);
      return library ? [{ ...library, position }] : [];
    });
    const rest = libraries
      .filter((l) => !ids.includes(l.id))
      .map((l) => ({ ...l, position: null }));
    setLibraries([...picked, ...rest]);
    const choice = ++latest.current;
    const saving = saveChoice(ids);
    // Which waits for the choice (routes/tower.tsx).
    if (first) void navigate("/combat");
    try {
      saved.current = await saving;
    } catch (error) {
      toast(messageOf(error), true);
    }
    if (choice === latest.current) setLibraries(saved.current);
  }

  const ids = chosen.map((library) => library.id);
  function swap(i: number, j: number) {
    const next = [...ids];
    const [a, b] = [next[i], next[j]];
    if (a === undefined || b === undefined) return;
    [next[i], next[j]] = [b, a];
    void choose(next);
  }

  const create = (
    <Button look="plain" size="sm" onClick={() => setCreating(true)}>
      <Icon name="plus" />
      新建词库
    </Button>
  );
  return (
    <>
      <PageTitle icon="book" {...(!first && { action: create })}>
        {first ? "先选一个要背的词库" : "词库"}
      </PageTitle>
      {first && <p className="-mt-2 mb-5 text-soft">选好就开始。以后随时能换，也能几个一起背。</p>}

      {chosen.length > 0 && (
        <section className="mb-10">
          <h2 className="mb-4 text-lg">
            正在背
            {chosen.length > 1 && (
              <span className="ml-3 text-base text-soft">新词从排在前面的先出</span>
            )}
          </h2>
          <ul className="grid gap-5">
            {chosen.map((library, i) => (
              <li key={library.id}>
                <Card library={library}>
                  {chosen.length > 1 && (
                    <>
                      <OrderKey
                        up
                        name={library.name}
                        disabled={i === 0}
                        onClick={() => swap(i, i - 1)}
                      />
                      <OrderKey
                        name={library.name}
                        disabled={i === chosen.length - 1}
                        onClick={() => swap(i, i + 1)}
                      />
                    </>
                  )}
                  <Button
                    look="plain"
                    size="sm"
                    aria-label={`先不背：${library.name}`}
                    onClick={() => void choose(ids.filter((id) => id !== library.id))}
                  >
                    先不背
                  </Button>
                </Card>
              </li>
            ))}
          </ul>
          <div className="mt-6">
            {words < FEWEST_WORDS ? (
              <Notice>至少要有 {FEWEST_WORDS} 个词才能闯塔，再选一个词库吧。</Notice>
            ) : (
              <ButtonLink to="/combat" size="lg" className="w-full sm:w-auto">
                <Icon name="sword" />
                去闯塔
              </ButtonLink>
            )}
          </div>
        </section>
      )}

      {others.length > 0 && (
        <section>
          {chosen.length > 0 && <h2 className="mb-4 text-lg">其他词库</h2>}
          <ul className="grid gap-5 sm:grid-cols-2">
            {others.map((library) => (
              <li key={library.id}>
                <Card library={library}>
                  <Button
                    size="sm"
                    look={first ? "main" : "plain"}
                    aria-label={`${first ? "选这个" : "也背这个"}：${library.name}`}
                    onClick={() => void choose([...ids, library.id])}
                  >
                    {first ? "选这个" : "也背这个"}
                  </Button>
                </Card>
              </li>
            ))}
          </ul>
          {first && <div className="mt-6 flex items-center gap-4">或者背自己的词：{create}</div>}
        </section>
      )}
      {creating && <Create onClose={() => setCreating(false)} />}
    </>
  );
}

function OrderKey({
  up = false,
  name,
  disabled,
  onClick,
}: {
  up?: boolean;
  name: string;
  disabled: boolean;
  onClick: () => void;
}) {
  return (
    <Button
      look="plain"
      size="sm"
      disabled={disabled}
      onClick={onClick}
      aria-label={`把${name}往${up ? "上" : "下"}移`}
    >
      <Icon name={up ? "up" : "down"} />
    </Button>
  );
}

// A library as a book, each in a colour of its own; the buttons below are the children.
function Card({ library, children }: { library: Library; children: ReactNode }) {
  const { name, words, learned, tag, id } = library;
  return (
    <Panel className="flex h-full flex-col gap-4 p-4!">
      <div className="flex items-center gap-4">
        <Icon
          name="book"
          className="text-3xl"
          style={{ filter: `hue-rotate(${(id * 67) % 360}deg)` }}
        />
        <div className="min-w-0 flex-1">
          <h3 className="truncate text-lg leading-snug">{name}</h3>
          <p className="text-sm text-soft">
            {words} 个词{learned > 0 && `，学过 ${learned} 个`}
          </p>
        </div>
      </div>
      {learned > 0 && <Meter value={learned} max={words} label={`${name}学过的词`} />}
      <div className="mt-auto flex flex-wrap gap-4">
        {children}
        {tag === null && (
          <ButtonLink to={`/library/${id}`} look="plain" size="sm">
            <Icon name="pencil" />
            编辑
          </ButtonLink>
        )}
      </div>
    </Panel>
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

import { useEffect, useState } from "react";
import { useBlocker, useNavigate } from "react-router";
import { SITE } from "../../shared/site.ts";
import { api, ask, messageOf, type Word } from "../api.ts";
import { Confirm, useConfirm } from "../components/dialog.tsx";
import { FormDialog, useSending } from "../components/form.tsx";
import { Icon } from "../components/icon.tsx";
import { toast } from "../components/toast.tsx";
import { BottomBar, Button, Field, Notice, PageTitle } from "../components/ui.tsx";
import { AddWords } from "../library/add.tsx";
import { WordList } from "../library/list.tsx";
import { signedIn } from "../session.ts";
import type { Route } from "./+types/library.ts";

export const meta: Route.MetaFunction = () => [{ title: `编辑词库 - ${SITE}` }];

export async function clientLoader({ request, params }: Route.ClientLoaderArgs) {
  await signedIn(request);
  return ask(api.libraries[":id"].$get({ param: { id: params.id } }));
}

export default function EditLibrary({ loaderData: library }: Route.ComponentProps) {
  const navigate = useNavigate();
  const { confirm, asking } = useConfirm();
  const [name, setName] = useState(library.name);
  const [words, setWords] = useState<Word[]>(library.words);
  const [recognizing, setRecognizing] = useState(false);
  const [naming, setNaming] = useState(false);
  const [saved, setSaved] = useState(false);
  const has = new Set(words.map((word) => word.id));

  const had = new Set(library.words.map((word) => word.id));
  const added = [...has].filter((id) => !had.has(id));
  const removed = [...had].filter((id) => !has.has(id));
  const changed = name !== library.name || added.length > 0 || removed.length > 0;
  const blocker = useBlocker(changed && !saved);

  function add(more: Word[]) {
    // The list may have changed since they were asked for.
    setWords((list) => {
      const there = new Set(list.map((word) => word.id));
      return [...more.filter((word) => !there.has(word.id)), ...list];
    });
  }

  const {
    busy,
    failure,
    go: save,
  } = useSending(async () => {
    await ask(
      api.libraries[":id"].$put({
        param: { id: String(library.id) },
        json: { name, add: added, remove: removed },
      }),
    );
    setSaved(true);
    toast("已保存");
  });
  // Leaves once the page knows there is nothing to lose any more.
  useEffect(() => {
    if (saved) void navigate("/library");
  }, [saved, navigate]);

  async function remove() {
    const yes = await confirm({
      title: `删除“${library.name}”？`,
      text: "词库及其中的单词将被删除，且无法恢复。已学单词的进度会保留。",
      yes: "删除",
      danger: true,
    });
    if (!yes) return;
    try {
      await ask(api.libraries[":id"].$delete({ param: { id: String(library.id) } }));
      setSaved(true);
      toast("已删除");
    } catch (error) {
      toast(messageOf(error), "bad");
    }
  }

  return (
    <>
      <PageTitle
        icon="book"
        parent="/library"
        action={
          <div className="flex shrink-0 gap-3">
            <Button
              look="plain"
              size="sm"
              aria-label="修改名称"
              disabled={busy}
              onClick={() => setNaming(true)}
            >
              <Icon name="pencil" />
            </Button>
            <Button look="danger" size="sm" disabled={busy} onClick={() => void remove()}>
              删除
            </Button>
          </div>
        }
      >
        {name}
      </PageTitle>
      {/* What is typed while it is being saved would be lost. */}
      <fieldset disabled={busy} className="grid gap-6">
        <AddWords has={has} onAdd={add} recognizing={recognizing} onRecognizing={setRecognizing} />
        <WordList
          words={words}
          onRemove={(id) => setWords((list) => list.filter((word) => word.id !== id))}
        />
      </fieldset>
      {changed && (
        <BottomBar className="rise grid gap-3">
          {failure !== null && <Notice bad>{failure}</Notice>}
          <Button size="lg" busy={busy} disabled={recognizing} onClick={() => void save()}>
            保存（共 {words.length} 个单词）
          </Button>
        </BottomBar>
      )}
      {asking}
      {naming && <Rename before={name} onDone={setName} onClose={() => setNaming(false)} />}
      {blocker.state === "blocked" && (
        <Confirm
          title="尚未保存"
          text="离开后，未保存的修改将会丢失。"
          yes="离开"
          danger
          onAnswer={(yes) => (yes ? blocker.proceed() : blocker.reset())}
        />
      )}
    </>
  );
}

// Another name, kept with the words when they are saved.
function Rename({
  before,
  onDone,
  onClose,
}: {
  before: string;
  onDone: (name: string) => void;
  onClose: () => void;
}) {
  const [name, setName] = useState(before);
  return (
    <FormDialog
      title="修改名称"
      submit="确定"
      ready={name.trim() !== ""}
      send={() => {
        onDone(name.trim());
        onClose();
        return Promise.resolve();
      }}
      onClose={onClose}
    >
      <Field
        label="名称"
        value={name}
        maxLength={30}
        required
        onChange={(event) => setName(event.target.value)}
      />
    </FormDialog>
  );
}

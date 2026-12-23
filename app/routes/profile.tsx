import type { ReactNode } from "react";
import { useState } from "react";
import { Link, useNavigate } from "react-router";
import { fighterOf } from "../../shared/battle.ts";
import { levelOf } from "../../shared/level.ts";
import { SITE } from "../../shared/site.ts";
import { api, ask, messageOf } from "../api.ts";
import { AccountForm } from "../components/account-form.tsx";
import { Dialog, useConfirm } from "../components/dialog.tsx";
import { Icon, type IconName } from "../components/icon.tsx";
import { toast } from "../components/toast.tsx";
import { Button, Field, Meter, Notice, PageTitle, Panel, Stat } from "../components/ui.tsx";
import { currentMe, setMe } from "../session.ts";
import { soundIsOn, turnSound } from "../sound.ts";
import { Knight } from "../world/figure.tsx";
import { Hall } from "../world/hall.tsx";
import type { Route } from "./+types/profile.ts";

export const meta: Route.MetaFunction = () => [{ title: `我的 - ${SITE}` }];

export async function clientLoader({ request }: Route.ClientLoaderArgs) {
  return { me: await currentMe(request) };
}

const rowClass =
  "group flex min-h-15 w-full items-center gap-3 px-5 text-left hover:bg-well focus-visible:outline-offset-0";

function Row({ icon, children }: { icon: IconName; children: ReactNode }) {
  return (
    <>
      <Icon name={icon} className="text-xl" />
      <span className="flex-1">{children}</span>
      <Icon name="next" className="text-soft group-hover:text-ink" />
    </>
  );
}

export default function Profile({ loaderData }: Route.ComponentProps) {
  const [me, setHere] = useState(loaderData.me);
  const [loud, setLoud] = useState(soundIsOn);
  const [changing, setChanging] = useState(false);
  const navigate = useNavigate();
  const { confirm, asking } = useConfirm();
  const { level, exp, need } = levelOf(me.exp);
  const { maxHp, attack, crit } = fighterOf(me.levels);
  const guest = me.username === null;

  async function leave() {
    const yes = await confirm({
      title: "退出登录？",
      text: guest ? "你还没有账号，退出以后这里的进度就找不回来了。" : "下次用用户名和密码再登录。",
      yes: "退出",
      danger: guest,
    });
    if (!yes) return;
    try {
      await ask(api.auth.logout.$post());
      setMe(null);
      await navigate("/", { replace: true });
    } catch (error) {
      toast(messageOf(error), true);
    }
  }

  return (
    <>
      <PageTitle icon="helmet">我的</PageTitle>
      <div className="grid gap-6">
        <Panel className="p-0!">
          <div className="flex items-center gap-5 p-5">
            <div className="frame shrink-0">
              <Hall className="size-[calc(44*var(--px))]">
                <Knight ground={4} style={{ left: "44%" }} />
              </Hall>
            </div>
            <div className="min-w-0 flex-1">
              <p className="truncate text-lg">{me.username ?? `游客 ${me.id}`}</p>
              <p className="mb-2 text-soft">{level} 级</p>
              <Meter value={exp} max={need} label="这一级的经验" />
              <p className="mt-2 text-sm text-soft">再得 {need - exp} 经验升级</p>
            </div>
          </div>
          <dl className="grid grid-cols-3 gap-x-3 gap-y-5 border-t-[length:var(--u)] border-line p-5">
            <Stat icon="heart" name="血量">
              {maxHp}
            </Stat>
            <Stat icon="sword" name="攻击">
              {attack}
            </Stat>
            <Stat icon="bolt" name="暴击率">
              {crit}%
            </Stat>
            <Stat icon="flag" name="最高层">
              {me.bestFloor}
            </Stat>
            <Stat icon="book" name="学过的词">
              {me.learned}
            </Stat>
            <Stat icon="coin" name="金币">
              {me.coins}
            </Stat>
          </dl>
        </Panel>

        {guest && (
          <Panel>
            <h2 className="mb-1 text-lg">建个账号</h2>
            <p className="mb-5 text-soft">
              {me.left > 0 ? `不注册还能玩 ${me.left} 题。` : "不注册能玩的题已经用完了。"}
              建了账号，进度都留着，能参加每日挑战、自建词库，换手机也能接着爬。
            </p>
            <AccountForm
              fresh
              submit="保存进度"
              send={(json) => ask(api.auth.claim.$post({ json }))}
              onDone={(after) => {
                setHere(after);
                setMe(after);
                toast("账号建好了");
              }}
            />
          </Panel>
        )}

        <Panel className="p-0!">
          <Link to="/history" className={rowClass}>
            <Row icon="scroll">历史记录</Row>
          </Link>
          <button
            type="button"
            aria-pressed={loud}
            className={`${rowClass} border-t-[length:var(--u)] border-line`}
            onClick={() => {
              turnSound(!loud);
              setLoud(!loud);
            }}
          >
            <Icon name={loud ? "sound" : "muted"} className="text-xl" />
            <span className="flex-1">音效</span>
            <span className="text-soft">{loud ? "开着" : "关着"}</span>
          </button>
          {!guest && (
            <button
              type="button"
              className={`${rowClass} border-t-[length:var(--u)] border-line`}
              onClick={() => setChanging(true)}
            >
              <Row icon="pencil">改密码</Row>
            </button>
          )}
          <button
            type="button"
            className={`${rowClass} border-t-[length:var(--u)] border-line`}
            onClick={() => void leave()}
          >
            <Row icon="door">退出登录</Row>
          </button>
        </Panel>
      </div>
      {asking}
      {changing && <NewPassword username={me.username ?? ""} onClose={() => setChanging(false)} />}
    </>
  );
}

function NewPassword({ username, onClose }: { username: string; onClose: () => void }) {
  const [now, setNow] = useState("");
  const [next, setNext] = useState("");
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  async function change() {
    setBusy(true);
    try {
      await ask(api.me.password.$put({ json: { now, next } }));
      toast("密码改好了，别的设备要重新登录");
      onClose();
    } catch (error) {
      setFailure(messageOf(error));
      setBusy(false);
    }
  }
  return (
    <Dialog title="改密码" onClose={onClose}>
      <form
        className="grid gap-5"
        onSubmit={(event) => {
          event.preventDefault();
          void change();
        }}
      >
        {/* So that the browser knows whose password it is to keep. */}
        <input type="text" autoComplete="username" value={username} readOnly hidden />
        <Field
          label="现在的密码"
          type="password"
          autoComplete="current-password"
          required
          maxLength={100}
          value={now}
          onChange={(event) => setNow(event.target.value)}
        />
        <Field
          label="新密码"
          type="password"
          autoComplete="new-password"
          required
          minLength={6}
          maxLength={100}
          hint="至少 6 位"
          value={next}
          onChange={(event) => setNext(event.target.value)}
        />
        {failure !== null && <Notice bad>{failure}</Notice>}
        <div className="flex justify-end gap-4">
          <Button look="plain" onClick={onClose}>
            取消
          </Button>
          <Button type="submit" busy={busy}>
            改密码
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

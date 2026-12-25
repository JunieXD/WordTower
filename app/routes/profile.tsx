import { useState } from "react";
import { Link, useNavigate } from "react-router";
import { fighterOf } from "../../shared/battle.ts";
import { levelOf } from "../../shared/level.ts";
import { SITE } from "../../shared/site.ts";
import { api, ask, type Me, messageOf } from "../api.ts";
import { useConfirm } from "../components/dialog.tsx";
import { FormDialog } from "../components/form.tsx";
import { Icon } from "../components/icon.tsx";
import { Message } from "../components/message.tsx";
import { toast } from "../components/toast.tsx";
import {
  ButtonLink,
  Field,
  Meter,
  PageTitle,
  Panel,
  PasswordField,
  rowClass,
  RowText,
  Stat,
} from "../components/ui.tsx";
import { currentMe, setMe } from "../session.ts";
import { soundIsOn, turnSound } from "../sound.ts";
import { HERO_SHEETS } from "../world/actor.ts";
import { Standing } from "../world/figure.tsx";
import { Hall } from "../world/hall.tsx";
import type { Route } from "./+types/profile.ts";

export const meta: Route.MetaFunction = () => [{ title: `我的 - ${SITE}` }];

export async function clientLoader({ request }: Route.ClientLoaderArgs) {
  return { me: await currentMe(request) };
}

export default function Profile({ loaderData }: Route.ComponentProps) {
  const [me, setHere] = useState(loaderData.me);
  const [loud, setLoud] = useState(soundIsOn);
  const [asked, setAsked] = useState<"name" | "password" | "message" | null>(null);
  const navigate = useNavigate();
  const { confirm, asking } = useConfirm();
  const { level, exp, need } = levelOf(me.exp);
  const { maxHp, attack, crit } = fighterOf(me.levels);
  const guest = me.username === null;

  async function leave() {
    const yes = await confirm({
      title: "退出登录？",
      text: guest
        ? "你尚未注册，退出后当前进度将无法找回。"
        : "再次使用时，需要输入用户名和密码登录。",
      yes: "退出",
      danger: guest,
    });
    if (!yes) return;
    try {
      await ask(api.auth.logout.$post());
      setMe(null);
      await navigate("/", { replace: true });
    } catch (error) {
      toast(messageOf(error), "bad");
    }
  }

  return (
    <>
      <PageTitle icon="person">我的</PageTitle>
      <div className="grid gap-6">
        {guest && (
          <Panel>
            <h2 className="mb-1 text-lg">注册</h2>
            <p className="mb-4 text-soft">
              {me.left > 0 ? `试玩还可作答 ${me.left} 题。` : "试玩题数已用完。"}
              注册后现有进度会保留，可以参加每日挑战、创建词库，并在其他设备上继续学习。
            </p>
            <ButtonLink to="/login?new&next=/profile" size="lg" className="w-full">
              注册
            </ButtonLink>
            <p className="mt-3 text-soft">
              已有账号？
              <Link to="/login" className="linked p-1">
                登录
              </Link>
            </p>
          </Panel>
        )}

        <Panel className="lined p-0!">
          <div className="flex items-center gap-5 p-5">
            <div className="frame shrink-0">
              <Hall className="size-[calc(66*var(--px))] [--px:var(--px-small)]">
                <Standing sheet={HERO_SHEETS[me.hero]} ground={8} style={{ left: "50%" }} />
              </Hall>
            </div>
            <div className="min-w-0 flex-1">
              <p className="truncate text-lg">{me.username ?? `游客 ${me.id}`}</p>
              <p className="mb-2 text-soft">{level} 级</p>
              <Meter value={exp} max={need} label="当前等级的经验" />
              <p className="mt-2 text-sm text-soft">
                距离 {level + 1} 级还需 {need - exp} 经验
              </p>
            </div>
          </div>
          <dl className="grid grid-cols-2 gap-x-3 gap-y-5 p-5 sm:grid-cols-3">
            <Stat icon="heart" name="生命值">
              {maxHp}
            </Stat>
            <Stat icon="sword" name="攻击力">
              {attack}
            </Stat>
            <Stat icon="bolt" name="暴击率">
              {crit}%
            </Stat>
            <Stat icon="flag" name="最高层数">
              {me.bestFloor}
            </Stat>
            <Stat icon="book" name="已学单词">
              {me.learned}
            </Stat>
            <Stat icon="coin" name="金币">
              {me.coins}
            </Stat>
          </dl>
        </Panel>

        <Panel className="lined p-0!">
          <Link to="/words" className={rowClass}>
            <RowText icon="book">已学单词</RowText>
          </Link>
          <Link to="/history" className={rowClass}>
            <RowText icon="scroll">历史记录</RowText>
          </Link>
          <button
            type="button"
            aria-pressed={loud}
            className={rowClass}
            onClick={() => {
              turnSound(!loud);
              setLoud(!loud);
            }}
          >
            <Icon name={loud ? "sound" : "muted"} className="text-xl" />
            <span className="flex-1">音效</span>
            <span className="text-soft">{loud ? "已开启" : "已关闭"}</span>
          </button>
          <button type="button" className={rowClass} onClick={() => setAsked("message")}>
            <RowText icon="letter">意见反馈</RowText>
          </button>
          {!guest && (
            <>
              <button type="button" className={rowClass} onClick={() => setAsked("name")}>
                <RowText icon="pencil">修改用户名</RowText>
              </button>
              <button type="button" className={rowClass} onClick={() => setAsked("password")}>
                <RowText icon="key">修改密码</RowText>
              </button>
            </>
          )}
          <button type="button" className={rowClass} onClick={() => void leave()}>
            <RowText icon="door">退出登录</RowText>
          </button>
        </Panel>
      </div>
      {asking}
      {asked === "name" && (
        <NewName
          before={me.username ?? ""}
          onDone={(after) => {
            setHere(after);
            setMe(after);
          }}
          onClose={() => setAsked(null)}
        />
      )}
      {asked === "password" && (
        <NewPassword username={me.username ?? ""} onClose={() => setAsked(null)} />
      )}
      {asked === "message" && (
        <Message title="意见反馈" onClose={() => setAsked(null)}>
          欢迎提出问题或建议。如需回复，请留下联系方式。
        </Message>
      )}
    </>
  );
}

function NewName({
  before,
  onDone,
  onClose,
}: {
  before: string;
  onDone: (me: Me) => void;
  onClose: () => void;
}) {
  const [username, setUsername] = useState(before);
  async function change() {
    onDone(await ask(api.me.name.$put({ json: { username } })));
    toast("修改成功，请使用新用户名登录");
    onClose();
  }
  return (
    <FormDialog
      title="修改用户名"
      submit="保存"
      ready={username.trim() !== "" && username.trim() !== before}
      send={change}
      onClose={onClose}
    >
      <Field
        label="用户名"
        autoComplete="username"
        autoCapitalize="none"
        spellCheck={false}
        required
        maxLength={20}
        hint="2 到 20 个字符，将显示在排行榜中"
        value={username}
        onChange={(event) => setUsername(event.target.value)}
      />
    </FormDialog>
  );
}

function NewPassword({ username, onClose }: { username: string; onClose: () => void }) {
  const [now, setNow] = useState("");
  const [next, setNext] = useState("");
  async function change() {
    await ask(api.me.password.$post({ json: { now, next } }));
    toast("密码已修改，其他设备需要重新登录");
    onClose();
  }
  return (
    <FormDialog title="修改密码" submit="保存" ready send={change} onClose={onClose}>
      {/* So that the browser knows whose password it is to keep. */}
      <input type="text" autoComplete="username" value={username} readOnly hidden />
      <PasswordField
        label="当前密码"
        autoComplete="current-password"
        value={now}
        onChange={(event) => setNow(event.target.value)}
      />
      <PasswordField
        label="新密码"
        autoComplete="new-password"
        minLength={6}
        hint="至少 6 位"
        value={next}
        onChange={(event) => setNext(event.target.value)}
      />
    </FormDialog>
  );
}

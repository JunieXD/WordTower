import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router";
import { SITE } from "../../shared/site.ts";
import { api, ask, messageOf } from "../api.ts";
import { Icon } from "../components/icon.tsx";
import { toast } from "../components/toast.tsx";
import { Button, ButtonLink } from "../components/ui.tsx";
import { knownMe, setMe } from "../session.ts";
import { Outside } from "../world/outside.tsx";

// The title screen. It is built ahead of time (react-router.config.ts), so nothing in it may wait for
// who someone is.
export default function Landing() {
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  // Whether they are signed in, and so on their way to the home page. The server has sent on most of
  // them already (server/modules/auth/routes.ts).
  const known = useRef<Promise<boolean>>(null);
  useEffect(() => {
    async function goOn() {
      // Offline there is still this page to see.
      const me = await knownMe().catch(() => null);
      if (me) await navigate("/home", { replace: true });
      return me !== null;
    }
    known.current ??= goOn();
  }, [navigate]);

  async function start() {
    setBusy(true);
    if (await known.current) return;
    try {
      setMe(await ask(api.auth.guest.$post()));
      await navigate("/library?first=1");
    } catch (error) {
      toast(messageOf(error), "bad");
      setBusy(false);
    }
  }

  return (
    <main>
      <Outside
        best={9}
        className="flex min-h-[calc(100*var(--vh))] flex-col [--px:3px] lg:[--px:4px]"
      >
        <div className="relative mx-auto w-full max-w-5xl flex-1 px-6 pt-[calc(14*var(--vh))] sm:px-10">
          <h1 className="text-5xl text-torch [text-shadow:calc(1em/12)_0_#c4701a,0_calc(1em/12)_#c4701a,calc(1em/12)_calc(1em/12)_#c4701a,calc(1em/6)_calc(1em/6)_#0b0918]">
            {SITE}
          </h1>
          <p className="edged mt-6 max-w-[17em] text-lg">
            在小故事里认单词，答对了打怪，答错了挨打。忘掉的词会自己回来找你。
          </p>
          <div className="mt-8 grid max-w-64 gap-5">
            <Button size="lg" busy={busy} onClick={() => void start()}>
              <Icon name="sword" />
              先玩一局
            </Button>
            <ButtonLink to="/login" size="lg" look="plain">
              登录或注册
            </ButtonLink>
          </div>
        </div>
      </Outside>
    </main>
  );
}

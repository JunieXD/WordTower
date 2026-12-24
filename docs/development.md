# 开发说明

## 目录

| 目录 | 内容 |
| --- | --- |
| `app/` | 页面。`routes/` 每页一个文件，`battle/` 是战斗，`library/` 是编辑词库，`world/` 是塔里塔外的场景，`components/` 是通用部件 |
| `server/` | 接口。`modules/` 按业务分（账号、词库、单词、记忆、题目、闯塔），`platform/` 是和业务无关的部分（数据库、模型、日志、限流、静态文件） |
| `shared/` | 两边共用的规则和类型 |
| `db/` | 迁移（SQL）和由数据库生成的类型 |
| `scripts/` | 数据、素材和部署用的脚本 |
| `test/`、`e2e/` | 测试的公共部分；浏览器测试 |

谁能引用谁由 `.oxlintrc.json` 检查：页面不碰服务器代码（只用类型），`shared/` 两边都不依赖，`platform/` 不依赖业务。

## 几条约定

- 服务器说了算：页面只把答案发过去，对错、伤害、奖励、下一题都由 `server/modules/runs/service.ts` 决定，再把发生的事（`BattleEvent`）发回来给画面演。
- 同一个答案发两次只算一次：答案带着题号，已经答过的题号原样返回上次的结果。所以断网或者正在发版时，页面会自己把能重发的请求再试几次（`app/api.ts`）；新加的 POST 接口重发会不会出事，想清楚再列进去。
- 首页是构建时就画好的（`react-router.config.ts` 的 `prerender`），别的页面都从同一个空壳开始。所以 `app/routes/landing.tsx` 里不能有要等数据才能画的东西；登录过的人由服务器直接转到主页。
- 代码还没下载完时的事都在 `app/early.js`：先去取每页首先要用的数据（改了那几页的请求地址，这里要一起改，不然会白取一次）；有脚本在路上丢了就重新打开页面，免得一直停在三个小方块上；首页的按钮还不能用时就被点了的，等能用了补点一次。
- 用户浏览器里的报错由 `app/report.ts` 发回来，记在服务器日志里。
- 请求和数据库里的 JSON 用 `shared/schemas.ts` 校验；页面只引用它的类型，免得把 zod 带进浏览器。
- 出给用户看的错误用 `AppError`，带一个 `code` 和一句能直接显示的中文。
- 同一种东西只有一种写法：要填要交的弹窗用 `FormDialog`，等结果的按钮用 `busy`，顶上的一句话用 `toast`，列表里的分隔线用 `lined`，图标加文字用 `iconed`，都在 `app/components/` 和 `app/app.css` 里。缺了再加，不在页面里另写一份。
- 数值都在 `shared/`：血量、伤害、升级价格和奖励在 `battle.ts`，等级在 `level.ts`，每人每天能玩多少在 `limits.ts`。改完运行 `node scripts/balance.ts`，它把一局多长、能爬多高、多久升一级算出来给你看。改选词和复习时运行 `node --env-file=.env scripts/simulate.ts 4000 cet4 40 90`：让一个对词频第 4000 位上下的词认识一半的假人背四级、每天 40 题、连玩 90 天，看复习会不会越积越多、最后记住多少词。怪物的攻击比血量多长一次方：玩家变强以后爬得更高，但一局不会没完没了。
- 下一题考哪个词由 `server/modules/questions/select.ts` 决定：到期的词里最快要忘的先来；新词从这个人刚好够得着的词频附近挑，答对往生僻处走，答错往回退，第一次见的词大约七成能答对。隔多久复习由 `server/modules/memory/` 按 FSRS 算。
- 大模型只用来批改翻译，出题是手动运行的脚本。用哪个模型写在 `server/platform/llm.ts`，全站排队一个一个地问，等不到就换一道不用批改的题。
- 改表结构：在 `db/migrations/` 加一个 SQL 文件，`pnpm db:migrate`，再 `pnpm db:codegen` 更新类型。服务器启动时会自己执行新的迁移。每个迁移都要让上一个版本还能跑（先加后删，删放到下一次发布），部署失败换回旧版本时才站得住。

## 检查

```bash
pnpm check    # 类型、规则、格式、数据库类型、单元和接口测试
pnpm e2e      # 构建后在 Playwright 自带的 Chromium 里走主要流程，手机和桌面各一遍
EVERY_BROWSER=1 pnpm e2e    # 再加上 Safari 和 Firefox 的内核，改了页面怎么打开、怎么取数以后跑
```

测试用 `DATABASE_URL` 那个 PostgreSQL，自己建临时库，用完删掉；不访问大模型。

## 像素风

- 字体、图标、边框都画在 12 格或整数像素上。`app/fit.js` 在页面显示之前按屏幕密度算好字号和边框粗细，让每个像素都占整数个屏幕像素。字号只用 `text-sm`、`text-base`、`text-lg`、`text-xl`、`text-3xl`、`text-5xl`。
- 没有圆角、渐变、模糊和加粗。中文笔画之间没有加粗的余地，强调靠大小、颜色和 `<mark>`。
- 墙永远是夜里的；窗口（`window`）白天是浅色纸，夜里是深色，跟随系统。窗口里的颜色变量会自己换，直接用 `text-ink`、`text-soft`、`text-good` 这些就行。
- 动画按步走（`steps()`），系统要求减少动态效果时停掉。
- 图标加在 `app/components/icon.tsx`，直接画字符。场景在 `scripts/draw-art.ts` 里用代码画，改完运行它。角色动画由 `scripts/pack-sprites.sh` 从原素材拼成。
- 字体由 `scripts/cut-font.py` 按用字频率切成三份，音标是我们补画的。界面上新增的字如果不在第一份里，会多下载一份，不影响显示；攒多了重新切一次。

## 词典和题库

都放在 `data/`，不入库。

1. 从 [ECDICT](https://github.com/skywind3000/ECDICT) 下载 `ecdict.csv`，整理成词典：
   `python3 scripts/words.py data/ecdict/ecdict.csv data/words.jsonl data/word-order.json`。最后一个文件记着哪些词要把常用的词性排到前面（页面很多地方只显示第一行释义），可以不给。
2. 出题。`scripts/fill.ts` 可以随时停下再接着跑，第二个参数写 `core` 就只做中考到考研的词，第三个参数是最多花多少 credits。它一次只问一道，所以慢：每分钟十来道。现有的四万多道是 2026-12 用更多并发做的，花了约 2000 credits。
   ```bash
   node --env-file=.env scripts/fill.ts pairs all 2000      # 每词一道猜词、一道翻译
   PER_TAG=140 node --env-file=.env scripts/fill.ts cloze all 1000   # 完形，每个考试大约 140 篇
   node --env-file=.env scripts/fill.ts contexts all 2000   # 每词再来一道猜词，场景不同
   ```
3. 写进数据库：`pnpm db:seed`。可以重复运行，数据库会和文件一致：新的补上，删掉或改掉的题不再出，答过的人在历史里还能看到。同一个词的几道题，文件里排在前面的先考，所以第一道要考最常用的意思，补题往后加。

服务器自己不出题。内置词库里只有考得到的词，这样整本都学得完；太基础的词（the、and、you 这些，名单是 `scripts/lexicon.ts` 的 `PLAIN`）不出题，也就不在里面。自建词库可以放没有题的词，会标出来，不会考到。

一道题要过的检查在 `scripts/check.ts`：故事里有目标词、长度合适、生词不超过几个、选项写法一致且互不包含；最后让模型在不知道答案的情况下做一遍，做错的、它觉得别的选项也说得通的、答案的译法不对或拗口的，都扔掉。两个人报错的题自动不再出。

这些检查只能抓住一半左右的毛病。2026-12 出的题后来整个读过两遍，每七道就有一道要改：别的选项也说得通、答案是词典里过时的译法、解析说的和故事对不上。所以补完一批题，写进数据库之前再找更强的模型或人从头读一遍。

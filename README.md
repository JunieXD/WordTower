<p align="center">
  <img src="docs/assets/title.png" alt="WordTower 的标题画面：夜色里的塔，和塔下的骑士" width="100%" />
</p>

<p align="center">
  <b>在小故事里认单词，答对了打怪，答错了挨打。忘掉的词会自己回来找你。</b>
</p>

<p align="center">
  <a href="https://wt.juniexd.cn">在线玩</a> ·
  <a href="#怎么玩">怎么玩</a> ·
  <a href="#在本机运行">在本机运行</a> ·
  <a href="docs/development.md">开发说明</a> ·
  <a href="docs/deploy.md">部署</a>
</p>

---

<p align="center">
  <img src="docs/assets/screens.png" alt="主页、答题、讲解和排行榜" width="100%" />
</p>

## 怎么玩

- **闯塔**：选一个词库，一层一层往上爬。答对一题打怪物一下，打倒它就上一层，得经验和金币；答错了挨打，血量归零这一局就结束。
- **三种题**：读小故事猜词义、把四个词填回短文、用指定的词翻译一句话。翻译由大模型批改，会告诉你哪里能写得更好。
- **查词**：故事里不认识的词，点一下就有释义；想记住它，点旁边的加号放进“生词本”，闯塔时很快就会考到。每个词旁边有喇叭，点一下读给你听，用的是手机或电脑自带的英语语音。
- **复习**：每个词什么时候再出现，由 [FSRS](https://github.com/open-spaced-repetition) 按你答得怎么样来安排。哪些该复习、哪些记牢了，“学过的词”里都看得到。
- **每日挑战**：每天早上 6 点换题，所有人的题都一样，能力也一样，比谁爬得高。
- **词库**：内置中考、高考、四级、六级、考研、雅思、托福、GRE，也可以自己建，贴一段英文进去就能认出单词。
- 不注册也能先玩 50 题，注册后进度都在，每天最多答 400 题，其中翻译最多批改 20 句。

## 怎么做的

全部是 TypeScript：[React Router](https://reactrouter.com) 单页应用，[Hono](https://hono.dev) 接口，PostgreSQL 一个数据库，Node 直接运行源码。对错、伤害和奖励都由服务器判定。

题目是提前写好的：大模型出题，程序检查格式和用词，再让模型不看答案做一遍，做不对的题就扔掉。

画面是纯像素风：全站一款像素字体，字和边框的每个像素都对齐屏幕的整数像素；塔、夜景、火把、图标和音效都用代码画出来、合成出来。

## 在本机运行

需要 Node.js 26、[pnpm](https://pnpm.io) 和 PostgreSQL 16 以上。

```bash
git clone https://github.com/JunieXD/WordTower.git
cd WordTower
pnpm install
cp .env.example .env      # 填数据库地址和模型的密钥
pnpm db:migrate
pnpm dev                  # 打开 http://localhost:5173
```

词典和题库不在仓库里，怎么准备见[开发说明](docs/development.md#词典和题库)。

## 许可

代码采用 [MIT](LICENSE) 许可。词典、字体和角色动画来自别处，各有各的许可，见[第三方说明](THIRD_PARTY_NOTICES.md)。

<p align="center">
  <img src="docs/assets/title.png" alt="WordTower 标题画面：夜色中的塔和塔下的骑士" width="100%" />
</p>

<p align="center">
  <b>在故事中学习英语单词，答题击败怪物，逐层登塔。</b>
</p>

<p align="center">
  <a href="https://wt.juniexd.cn">在线体验</a> ·
  <a href="#玩法">玩法</a> ·
  <a href="#在本机运行">在本机运行</a> ·
  <a href="docs/development.md">开发说明</a> ·
  <a href="docs/deploy.md">部署</a>
</p>

---

<p align="center">
  <img src="docs/assets/screens.png" alt="主页、故事题、翻译题和祝福" width="100%" />
</p>

## 玩法

- **闯塔**：选择词库后逐层登塔。答对题目即可攻击怪物，将其击败后进入下一层，并获得经验和金币；答错会受到攻击，生命值归零时本局结束。
- **四种题型**：阅读故事选择词义、完形填空、用给出的字母拼写单词、用给出的词块翻译句子。全部点击作答，不需要键盘。
- **伤害加成**：作答越快、连续答对越多，伤害越高；答对曾经答错的单词还有额外加成。首次遇到的单词不计时。
- **角色**：六个角色各有一项特长和一个技能，可以使用金币解锁。
- **怪物**：十二种怪物各有特点，每 5 层有一名首领。击败首领后可从三项祝福中选择一项，已遇到的怪物会收录在图鉴中。
- **查词**：点击故事中不认识的单词可以查看释义，并可加入生词本。查过的单词会优先出现。单词旁的喇叭图标提供朗读，使用设备自带的英语语音。
- **复习**：复习时间由 [FSRS](https://github.com/open-spaced-repetition) 算法根据答题情况安排，“已学单词”中可以查看每个单词的状态。系统根据答题情况判断用户的水平和对每个单词的掌握程度，早已认识的单词很少重复出现，不需要手动标记。
- **每日目标与每日挑战**：完成每日目标可获得金币。每日挑战的题目、怪物和角色对所有人相同，每天早上 6 点更新，按到达的层数排名。
- **词库**：内置中考、高考、四级、六级、考研、雅思、托福、GRE 词库，也可以自行创建；粘贴一段英文即可识别其中的单词。
- 无需注册即可试玩 50 题，注册后进度会保留。注册用户每天最多作答 400 题。

## 技术实现

项目全部使用 TypeScript：页面是 [React Router](https://reactrouter.com) 单页应用，接口使用 [Hono](https://hono.dev)，数据库为 PostgreSQL，由 Node 直接运行源码。答案判定、伤害和奖励均由服务器计算。

题目预先生成：由大模型出题，程序检查格式和用词，再由模型在不知道答案的情况下作答，答错的题目会被剔除。

画面为纯像素风格：全站使用同一款像素字体，文字和边框的每个像素都对齐屏幕像素；塔、夜景、火把、图标和音效均由代码生成。

## 在本机运行

需要 Node.js 26、[pnpm](https://pnpm.io) 和 PostgreSQL 16 以上。

```bash
git clone https://github.com/JunieXD/WordTower.git
cd WordTower
pnpm install
cp .env.example .env      # 填写数据库地址
pnpm db:migrate
pnpm dev                  # 打开 http://localhost:5173
```

词典和题库不包含在仓库中，准备方法见[开发说明](docs/development.md#词典和题库)。

## 许可

代码采用 [MIT](LICENSE) 许可。词典、字体和角色动画来自第三方，适用各自的许可，见[第三方说明](THIRD_PARTY_NOTICES.md)。

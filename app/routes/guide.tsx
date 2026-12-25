import type { ReactNode } from "react";
import { COMBO, FAST, GENTLE, HARD, REVENGE, UNTIMED } from "../../shared/battle.ts";
import { GOAL_IDS, GOALS } from "../../shared/goals.ts";
import { DAILY_QUESTIONS } from "../../shared/limits.ts";
import { SITE } from "../../shared/site.ts";
import { ButtonLink, PageTitle, Panel } from "../components/ui.tsx";
import type { Route } from "./+types/guide.ts";

export const meta: Route.MetaFunction = () => [{ title: `玩法说明 - ${SITE}` }];

export default function Guide() {
  return (
    <>
      <PageTitle icon="scroll" parent="/home">
        玩法说明
      </PageTitle>
      <div className="grid gap-6">
        <Part title="基本规则">
          <li>答对题目即可攻击怪物，将其击败后进入下一层；答错会受到怪物的攻击。</li>
          <li>生命值归零时，本局结束。</li>
          <li>
            可以随时离开，进度会保留。也可以主动结束本局，结束后无法继续，已获得的金币、经验和单词进度不受影响。
          </li>
          <li>每 5 层有一名首领。击败首领后恢复部分生命值，并可选择一项祝福。</li>
        </Part>
        <Part title="伤害加成">
          <li>速答：作答越快，伤害越高，最多提高 {FAST}%。作答较慢不会降低伤害。</li>
          <li>不计时：首次遇到的单词不计时，伤害固定提高 {UNTIMED}%，可以仔细阅读后再作答。</li>
          <li>
            连对：每连续答对一题，伤害提高 {COMBO.step}%，最多提高 {COMBO.most}
            %；答错后重新计算。
          </li>
          <li>难题：完形填空、单词拼写和翻译题的伤害提高 {HARD}%。</li>
          <li>雪耻：答对上次答错的单词，伤害提高 {REVENGE}%。</li>
          <li>查看单词释义时，计时会暂停。</li>
        </Part>
        <Part title="角色与金币">
          <li>每个角色有一项特长和一个技能。每答对一题积攒 1 点能量，能量充足时可以使用技能。</li>
          <li>击败怪物、提升等级和完成每日目标均可获得金币。</li>
          <li>金币可用于解锁角色、强化能力，也可在击败首领后更换祝福或恢复生命值。</li>
        </Part>
        <Part title="每日目标">
          {GOAL_IDS.map((goal) => (
            <li key={goal}>
              {GOALS[goal].text}，奖励 {GOALS[goal].coins} 金币。
            </li>
          ))}
        </Part>
        <Part title="单词复习">
          <li>
            每个单词的复习时间根据答题情况安排：答错的单词很快再次出现，答对的单词间隔逐渐延长，多次遗忘的单词间隔一周再出现。
          </li>
          <li>初次学习的单词以故事题的形式出现，掌握后会出现拼写题和翻译题。</li>
          <li>使用提示答对的单词会提前安排复习。</li>
          <li>首次遇到的单词答错时，受到的伤害减少 {GENTLE}%。</li>
          <li>
            系统根据答题情况判断用户的水平和对每个单词的掌握程度，早已认识的单词很少重复出现，不需要手动标记。
          </li>
          <li>
            查过释义的单词自动加入生词本，一小时后优先出现；学过的单词再次查看释义，会重新安排复习。不需要学习的单词可以在生词本中删除。
          </li>
        </Part>
        <Part title="查看题目和解析">
          <li>战斗中点击题目右上角的“上一题”，可以查看本局之前的题目和解析，此时计时暂停。</li>
          <li>历史记录保存每一局的题目，可以按单词、释义或原文搜索，也可以只看答错的题目。</li>
          <li>所有答错的题目汇总在历史记录的“错题”中。</li>
        </Part>
        <Part title="每日挑战">
          <li>所有人的角色、能力、怪物和题目均相同，每人每天可以参加一次。</li>
          <li>题目每天早上 6 点更新。</li>
        </Part>
        <Part title="答题数量">
          <li>注册用户每天最多作答 {DAILY_QUESTIONS} 题。</li>
        </Part>
        <Part title="学习数据">
          <li>
            本站记录每道题的作答结果、用时和查过的单词，用于安排复习、改进题目和复习算法，不提供给第三方。
          </li>
          <li>注销账号时，这些记录一并删除。</li>
        </Part>
        <ButtonLink to="/combat" size="lg">
          开始闯塔
        </ButtonLink>
      </div>
    </>
  );
}

function Part({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Panel>
      <h2 className="mb-2 text-lg text-gold">{title}</h2>
      <ul className="grid gap-1.5">{children}</ul>
    </Panel>
  );
}

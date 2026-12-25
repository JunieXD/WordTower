// Who is in the game, and in one sentence each what is special about them. What the sentences say is
// done in battle.ts, with the numbers from here.

export const HERO_IDS = ["knight", "samurai", "ranger", "mage", "king", "berserker"] as const;
export type Hero = (typeof HERO_IDS)[number];

// What they are good for, in percent.
export const TRAITS = {
  // Taken off every blow.
  knight: 10,
  // The most that answers in a row add, in place of COMBO.most.
  samurai: 100,
  // Added to what being fast is worth, of it.
  ranger: 50,
  // Added for the harder questions, on top of what they add for everyone.
  mage: 50,
  // More coins.
  king: 40,
  // Added when nearly dead; less with more health.
  berserker: 80,
};
export const SKILLS = {
  // Taken off the next blow, in percent.
  knight: 50,
  // Times the damage.
  samurai: 3,
  // Of all health, in percent.
  berserker: 15,
};

type HeroCard = {
  name: string;
  price: number;
  trait: { name: string; text: string };
  // `cost`: right answers until it can be used.
  skill: { name: string; text: string; cost: number };
};

export const HEROES: Record<Hero, HeroCard> = {
  knight: {
    name: "骑士",
    price: 0,
    trait: { name: "坚韧", text: `受到的攻击伤害减少 ${TRAITS.knight}%。` },
    skill: { name: "守护", text: `怪物下一次攻击的伤害减少 ${SKILLS.knight}%。`, cost: 6 },
  },
  samurai: {
    name: "武士",
    price: 200,
    trait: { name: "连斩", text: `连对加成的上限提高到 ${TRAITS.samurai}%。` },
    skill: { name: "居合", text: `下一次答对时，造成 ${SKILLS.samurai} 倍伤害。`, cost: 5 },
  },
  ranger: {
    name: "游侠",
    price: 300,
    trait: { name: "迅捷", text: `速答加成提高 ${TRAITS.ranger}%。` },
    skill: { name: "凝神", text: "停止计时，本题按最快速度计算速答加成。", cost: 3 },
  },
  mage: {
    name: "法师",
    price: 450,
    trait: { name: "博学", text: `完形、拼写和翻译题的伤害额外提高 ${TRAITS.mage}%。` },
    skill: { name: "启示", text: "获得本题的提示。", cost: 4 },
  },
  king: {
    name: "国王",
    price: 600,
    trait: { name: "征税", text: `击败怪物获得的金币增加 ${TRAITS.king}%。` },
    skill: { name: "悬赏", text: "击败当前怪物时，金币翻倍。", cost: 4 },
  },
  berserker: {
    name: "狂战士",
    price: 800,
    trait: { name: "背水", text: `生命值越低，伤害越高，最多提高 ${TRAITS.berserker}%。` },
    skill: { name: "痛饮", text: `立即恢复 ${SKILLS.berserker}% 的生命值。`, cost: 6 },
  },
};

export const MONSTER_IDS = [
  "slime",
  "rat",
  "goblin",
  "mushroom",
  "eye",
  "bat",
  "skeleton",
  "worm",
  "mimic",
  "mask",
  "necromancer",
  "shadow",
] as const;
export type Monster = (typeof MONSTER_IDS)[number];

export const POWERS = {
  // Added to its attack with every question, in percent.
  goblin: 10,
  // Lost with each of the next questions, in percent of all health.
  mushroom: { share: 3, questions: 3 },
  // How many times as fast the time runs.
  eye: 2,
  // Of its health, in percent: what it gets back, and what it rises again with.
  bat: 30,
  skeleton: 30,
  // Of its attack, in percent.
  worm: 50,
  shadow: { share: 40, every: 3 },
  // Blows it takes half of.
  mask: 2,
};

type MonsterCard = {
  name: string;
  power: { name: string; text: string } | null;
  // The first floor it is on. Those who guard every fifth have none.
  from: number | null;
  // Compared with others on its floor.
  hp: number;
  attack: number;
  coins: number;
};

const ordinary = { hp: 1, attack: 1, coins: 1 };
const guard = { from: null, hp: 1.7, attack: 1.15, coins: 3 };

export const MONSTERS: Record<Monster, MonsterCard> = {
  slime: { ...ordinary, name: "史莱姆", from: 1, power: null },
  rat: {
    ...ordinary,
    name: "巨鼠",
    from: 1,
    power: { name: "偷窃", text: "答错时偷走本局的部分金币，将其击败后归还。" },
  },
  goblin: {
    ...ordinary,
    name: "哥布林",
    from: 2,
    power: { name: "狂怒", text: `每答一题，它的攻击力提高 ${POWERS.goblin}%。` },
  },
  mushroom: {
    ...ordinary,
    name: "毒蘑菇",
    from: 3,
    power: {
      name: "剧毒",
      text: `答错后中毒，随后 ${POWERS.mushroom.questions} 题每题损失 ${POWERS.mushroom.share}% 的生命值。`,
    },
  },
  eye: {
    ...ordinary,
    name: "飞眼",
    from: 4,
    power: { name: "凝视", text: "计时速度加快一倍。" },
  },
  bat: {
    ...ordinary,
    name: "蝙蝠",
    from: 6,
    power: { name: "吸血", text: `答错时，它恢复 ${POWERS.bat}% 的生命值。` },
  },
  skeleton: {
    ...ordinary,
    hp: 0.85,
    name: "骷髅",
    from: 6,
    power: { name: "复生", text: `首次倒下后，以 ${POWERS.skeleton}% 的生命值复活。` },
  },
  worm: {
    ...ordinary,
    name: "火虫",
    from: 8,
    power: { name: "火球", text: `超时答对时，仍会受到其攻击力 ${POWERS.worm}% 的伤害。` },
  },
  mimic: {
    name: "宝箱怪",
    from: 3,
    hp: 1.1,
    attack: 1.3,
    coins: 3,
    power: { name: "藏宝", text: "攻击力较高，击败后获得三倍金币。" },
  },
  mask: {
    ...guard,
    name: "鬼面武士",
    power: { name: "格挡", text: "最先受到的两次攻击，伤害减半。" },
  },
  necromancer: {
    ...guard,
    name: "死灵法师",
    power: { name: "封印", text: "战斗期间无法使用技能。" },
  },
  shadow: {
    ...guard,
    name: "暗影巫师",
    power: {
      name: "暗影",
      text: `每答 ${POWERS.shadow.every} 题，受到其攻击力 ${POWERS.shadow.share}% 的伤害。`,
    },
  },
};
export const GUARDS = ["mask", "necromancer", "shadow"] as const satisfies readonly Monster[];

// What someone chooses one of after each guard, for the rest of the climb. Each can be had once, or the
// best would go on for ever; only the spring, which is over at once, comes again.
export const BLESSING_IDS = [
  "blade",
  "body",
  "spring",
  "wall",
  "calm",
  "chain",
  "drain",
  "charge",
  "shelter",
  "fortune",
  "sight",
  "revenge",
  "wisdom",
] as const;
export type Blessing = (typeof BLESSING_IDS)[number];

export const GIFTS = {
  blade: 20,
  body: 20,
  spring: 50,
  wall: 15,
  calm: 50,
  chain: 5,
  drain: 1,
  charge: 1,
  shelter: 50,
  fortune: 30,
  sight: 15,
  revenge: 50,
  wisdom: 4,
} satisfies Record<Blessing, number>;

// `alone`: not in the daily challenge, where it would be luck or what someone did before that counts.
type BlessingCard = { name: string; text: string; alone?: true };
export const BLESSINGS: Record<Blessing, BlessingCard> = {
  blade: { name: "锋刃", text: `造成的伤害提高 ${GIFTS.blade}%。` },
  body: { name: "体魄", text: `生命值上限提高 ${GIFTS.body}%，并恢复相应的生命值。` },
  spring: { name: "甘泉", text: `立即恢复 ${GIFTS.spring}% 的生命值。` },
  wall: { name: "铁壁", text: `受到的攻击伤害减少 ${GIFTS.wall}%。` },
  calm: { name: "沉着", text: `答题时限延长 ${GIFTS.calm}%。` },
  chain: { name: "连环", text: `每次连对的加成提高 ${GIFTS.chain}%，上限同步提高。` },
  drain: { name: "汲取", text: `每答对一题，恢复 ${GIFTS.drain}% 的生命值。` },
  charge: { name: "充能", text: `技能所需的能量减少 ${GIFTS.charge} 点。` },
  shelter: { name: "庇护", text: `每层首次受到攻击时，伤害减少 ${GIFTS.shelter}%。` },
  fortune: { name: "财运", text: `击败怪物获得的金币增加 ${GIFTS.fortune}%。`, alone: true },
  sight: { name: "锐眼", text: `暴击率提高 ${GIFTS.sight}%。`, alone: true },
  revenge: {
    name: "雪耻",
    text: `答对曾经答错的单词时，伤害额外提高 ${GIFTS.revenge}%。`,
    alone: true,
  },
  wisdom: {
    name: "求知",
    text: `答对第一次遇到的单词时，恢复 ${GIFTS.wisdom}% 的生命值。`,
    alone: true,
  },
};

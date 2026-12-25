# 第三方内容

根目录的 MIT 许可仅适用于本项目编写的代码和绘制的素材（塔、夜景、墙、火把、图标）。以下内容来自第三方，沿用各自的许可。

## 词典：ECDICT

- 来源：[skywind3000/ECDICT](https://github.com/skywind3000/ECDICT)，MIT 许可，文本见 [docs/licenses/ECDICT-MIT.txt](docs/licenses/ECDICT-MIT.txt)
- 用途：单词的释义、音标、变形和考试标签。数据不包含在仓库中。

## 字体：缝合像素字体 12px

- 来源：[TakWolf/fusion-pixel-font](https://github.com/TakWolf/fusion-pixel-font)，SIL Open Font License 1.1
- 用途：`app/assets/font/`。按用字拆分为多个文件，并补充绘制了音标字形（`scripts/cut-font.py`），改动后的字体同样采用 OFL 1.1。
- 该字体由多款字体合成，许可文本均在 [docs/licenses/](docs/licenses/)：`FusionPixel-OFL.txt`、`ArkPixel-OFL.txt`、`Cubic11-OFL.txt`、`Galmuri-OFL.txt`

## 角色动画：LuizMelo

- 角色：[Hero Knight](https://luizmelo.itch.io/hero-knight)、[Martial Hero](https://luizmelo.itch.io/martial-hero)、[Martial Hero 3](https://luizmelo.itch.io/martial-hero-3)、[Huntress 2](https://luizmelo.itch.io/huntress-2)、[Evil Wizard](https://luizmelo.itch.io/evil-wizard)、[Medieval King Pack 2](https://luizmelo.itch.io/medieval-king-pack-2)
- 怪物：[Monsters Creatures Fantasy](https://luizmelo.itch.io/monsters-creatures-fantasy)、[Monsters Creatures Fantasy 2](https://luizmelo.itch.io/monsters-creatures-fantasy-2)、[Fire Worm](https://luizmelo.itch.io/fire-worm)、[Martial Hero 2](https://luizmelo.itch.io/martial-hero-2)、[Evil Wizard 2](https://luizmelo.itch.io/evil-wizard-2)、[Evil Wizard 3](https://luizmelo.itch.io/evil-wizard-3)
- 许可：CC0，可以自由使用。由 `scripts/pack-sprites.sh` 拼合为 `app/assets/` 中的 WebP 文件。

## 软件包

记录在 `pnpm-lock.yaml` 中，各软件包附带各自的许可。

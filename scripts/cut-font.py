# Cuts the pixel font into what the pages load: `tower` with everything common, `tower-2` and
# `tower-3` with the rest by how often it is used, and `tower-en` with the narrow quotation marks
# of English. Adds the phonetic signs the font lacks, drawn on its own grid of 12.
#
#   uv run --with fonttools --with brotli scripts/cut-font.py
#
# From https://github.com/TakWolf/fusion-pixel-font (OFL): put the zh_hans and latin TTF of
# "12px proportional" into data/font/ first.
import collections, glob, json, os
from fontTools import subset
from fontTools.pens.ttGlyphPen import TTGlyphPen
from fontTools.ttLib import TTFont

SOURCE = "data/font/fusion-pixel-12px-proportional-%s.ttf"
OUT = "app/assets/font"

# Rows from the top down, the last one or two below the line where marked.
SIGNS = {
    "ə": (5, [".###.", "#...#", "....#", "#####", "#...#", ".###."]),
    "ɔ": (5, [".###.", "#...#", "....#", "....#", "#...#", ".###."]),
    "ɑ": (5, [".##.#", "#..##", "#...#", "#...#", "#..##", ".##.#"]),
    "ɒ": (5, ["#.##.", "##..#", "#...#", "#...#", "##..#", "#.##."]),
    "ʌ": (5, ["..#..", "..#..", ".#.#.", ".#.#.", "#...#", "#...#"]),
    "ɪ": (5, ["###", ".#.", ".#.", ".#.", ".#.", "###"]),
    "ʊ": (5, ["##.##", ".#.#.", "#...#", "#...#", "#...#", ".###."]),
    "ɜ": (5, [".###.", "#...#", "..##.", "....#", "#...#", ".###."]),
    "ɛ": (5, [".###.", "#...#", ".##..", "#....", "#...#", ".###."]),
    "ʒ": (5, ["#####", "...#.", "..#..", ".###.", "....#", "....#", "#...#", ".###."]),
    "ʃ": (8, ["...##", "..#..", "..#..", "..#..", "..#..", "..#..", "..#..", "..#..", "..#..", "..#..", "##..."]),
    "ː": (5, ["###", ".#.", "...", "...", ".#.", "###"]),
    "ˈ": (8, ["#", "#", "#"]),
    "ˌ": (0, ["#", "#", "#"]),
}


def drawn(rows, top):
    pen = TTGlyphPen(None)
    for i, row in enumerate(rows):
        y = (top - i) * 100
        x = 0
        while x < len(row):
            if row[x] == "#":
                end = x
                while end < len(row) and row[end] == "#":
                    end += 1
                pen.moveTo((x * 100, y))
                pen.lineTo((x * 100, y + 100))
                pen.lineTo((end * 100, y + 100))
                pen.lineTo((end * 100, y))
                pen.closePath()
                x = end
            x += 1
    return pen.glyph()


def add_signs(font):
    for sign, (top, rows) in SIGNS.items():
        name = f"uni{ord(sign):04X}"
        font.setGlyphOrder([*font.getGlyphOrder(), name])
        font["glyf"][name] = drawn(rows, top)
        font["hmtx"][name] = ((len(rows[0]) + 1) * 100, 0)
        for table in font["cmap"].tables:
            if table.isUnicode():
                table.cmap[ord(sign)] = name
    for table in font["cmap"].tables:
        if table.isUnicode():
            table.cmap[ord("ɡ")] = table.cmap[ord("g")]


def cut(name, language, characters):
    options = subset.Options()
    options.flavor = "woff2"
    options.layout_features = ["kern"]
    options.notdef_outline = True
    font = TTFont(SOURCE % language)
    # For writing downwards, which nothing here does.
    del font["vmtx"], font["vhea"]
    if language == "zh_hans":
        add_signs(font)
    subsetter = subset.Subsetter(options)
    subsetter.populate(unicodes=[ord(character) for character in characters])
    subsetter.subset(font)
    path = f"{OUT}/{name}.woff2"
    subset.save_font(font, path, options)
    print(path, len(font.getBestCmap()), "字", os.path.getsize(path), "B")


def is_han(character):
    return "\u4e00" <= character <= "\u9fff"


def texts(value):
    if isinstance(value, str):
        yield value
    elif isinstance(value, list):
        for one in value:
            yield from texts(one)
    elif isinstance(value, dict):
        for one in value.values():
            yield from texts(one)


pages = set()
for pattern in ["app/**/*.ts*", "server/**/*.ts", "shared/*.ts", "scripts/seed.ts"]:
    for path in glob.glob(pattern, recursive=True):
        if ".test." not in path:
            pages |= set(open(path, encoding="utf-8").read())

used = collections.Counter()
for path in glob.glob("data/bank/*.jsonl"):
    for line in open(path, encoding="utf-8"):
        for text in texts(json.loads(line)["content"]):
            used.update(filter(is_han, text))
# The dictionary, less by weight: it shows only while editing a library and at the end of a run.
for line in open("data/words.jsonl", encoding="utf-8"):
    word = json.loads(line)
    for character in filter(is_han, word["meaning"]):
        used[character] += 0.1 if word["tags"] else 0.001
gb2312 = [bytes([high, low]).decode("gb2312") for high in range(0xB0, 0xF8) for low in range(0xA1, 0xFF) if (high, low) <= (0xD7, 0xF9) or high >= 0xD8]
for character in gb2312:
    used[character] += 0

latin = {chr(code) for code in [*range(0x20, 0x7F), *range(0xA0, 0x100)]}
marks = set("，。？！：；（）“”‘’…—·《》、％／～×￥→←↑↓") | {chr(code) for code in range(0x3000, 0x3012)}
common = [character for character, _ in used.most_common()]
first = {c for c in pages if c > "\u00ff"} | set(common[:1000]) | latin | marks | set(SIGNS) | set("ɡθðŋæ")
rest = [character for character in common if character not in first]

os.makedirs(OUT, exist_ok=True)
cut("tower", "zh_hans", first)
cut("tower-2", "zh_hans", rest[:1200])
cut("tower-3", "zh_hans", rest[1200:])
cut("tower-en", "latin", "“”‘’…—")

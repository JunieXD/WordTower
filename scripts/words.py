"""Makes the dictionary out of ECDICT: the words of the exams, and of the others those common enough
to have a place by frequency.

    python3 scripts/words.py data/ecdict/ecdict.csv data/words.jsonl [data/word-order.json]

ECDICT has the meanings of a word by its kinds (n., vt., …), not the common one first, which is the
one the pages show. The last file says in which order they should stand, for the words where that
makes a difference: {"want": [2, 3, 1]}.
"""

import csv
import json
import re
import sys

WORD = re.compile(r"^[A-Za-z]+(?:-[A-Za-z]+)*$")
# Written with full stops, but in the word lists of the exams.
ODD = ("B.C.", "A.D.")
# Which of ECDICT's marks are forms of the word itself: past, participles, plural and so on.
FORMS = "pdi3rts"


def number(text):
    text = text.strip()
    return int(text) if text.isdigit() else 0


def read(path):
    """Every word once: of two entries the one an exam has."""
    entries = {}
    csv.field_size_limit(10**9)
    with open(path, encoding="utf-8") as file:
        for entry in csv.DictReader(file):
            word = entry["word"].strip()
            before = entries.get(word)
            if before is None or (entry["tag"] and not before["tag"]):
                entries[word] = entry
    return entries


def exchange(entry):
    """ "p:went/d:gone" as {"p": "went", "d": "gone"}."""
    parts = [part.split(":", 1) for part in entry["exchange"].split("/") if ":" in part]
    # The first of each counts.
    return {mark: form.strip() for mark, form in reversed(parts)}


def meaning_of(entry, order):
    lines = entry["translation"].replace("\\r", "").replace("\\n", "\n").split("\n")
    lines = [line.strip() for line in lines if line.strip()]
    # What was found on the web only when there is nothing else.
    lines = [line for line in lines if not line.startswith("[网络]")] or [
        line.replace("[网络]", "").strip() for line in lines
    ]
    text = "\n".join(lines)[:400]
    if not order:
        return text
    lines = text.split("\n")
    # Those of the trades, "[计] 工作簿", weren't put in order and stay at the end.
    main = [line for line in lines if not line.startswith("[")]
    return "\n".join([main[i - 1] for i in order] + [line for line in lines if line.startswith("[")])


def main(source, target, orders=None):
    entries = read(source)
    order = {}
    if orders:
        with open(orders, encoding="utf-8") as file:
            order = json.load(file)

    kept = []
    for word, entry in entries.items():
        if not entry["translation"].strip() or not (WORD.match(word) or word in ODD):
            continue
        tags = entry["tag"].split()
        rank = min([n for n in (number(entry["bnc"]), number(entry["frq"])) if n], default=0)
        others = exchange(entry)
        base = others.get("0", "")
        is_form = base != "" and base.lower() != word.lower() and base in entries
        common = rank or number(entry["collins"]) or number(entry["oxford"])
        if not tags and (not common or is_form):
            continue
        forms = {others[mark] for mark in FORMS if others.get(mark)}
        kept.append(
            {
                "text": word,
                "phonetic": entry["phonetic"].strip(),
                "meaning": meaning_of(entry, order.get(word)),
                "rank": rank or None,
                "tags": tags,
                "forms": sorted(
                    form for form in forms if form.lower() != word.lower() and WORD.match(form)
                ),
            }
        )

    # The words of the exams first, the common before the rare.
    kept.sort(key=lambda row: (not row["tags"], row["rank"] or 10**6, row["text"]))
    with open(target, "w", encoding="utf-8") as file:
        for row in kept:
            file.write(json.dumps(row, ensure_ascii=False) + "\n")
    print(f"{len(kept)} 个词，其中考试词 {sum(1 for row in kept if row['tags'])} 个")


main(*sys.argv[1:])

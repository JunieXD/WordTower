import csv, sys, re, json, collections
src, out = sys.argv[1], sys.argv[2]
csv.field_size_limit(10**9)
rows = {}
for r in csv.DictReader(open(src, encoding="utf-8")):
    w = r["word"].strip(); num = lambda k: int(r[k]) if r[k].strip().isdigit() else 0
    r["_n"] = {k: num(k) for k in ("collins", "oxford", "bnc", "frq")}
    if w in rows and not (r["tag"] and not rows[w]["tag"]): continue
    rows[w] = r
plain = re.compile(r"^[A-Za-z]+(?:-[A-Za-z]+)*$")
def forms(x):
    d = {}
    for p in x.split("/"):
        if ":" in p: k, v = p.split(":", 1); d.setdefault(k, v.strip())
    return d
stat = collections.Counter(); keep = []
for w, r in rows.items():
    n, tag = r["_n"], r["tag"].split()
    if not r["translation"].strip() or not plain.match(w) and w not in ("B.C.", "A.D."): stat["无释义或非单词"] += bool(tag); continue
    rank = min([x for x in (n["bnc"], n["frq"]) if x] or [0]); ex = forms(r["exchange"])
    infl = ex.get("0") and ex["0"].lower() != w.lower() and ex["0"] in rows
    if not tag and (not (rank or n["collins"] or n["oxford"]) or infl): continue
    stat["标签词" if tag else "扩展词"] += 1; stat["标签词是别的词的变形"] += bool(tag and infl)
    keep.append((w, r, tag, rank, ex))
print(dict(stat)); print("标签", collections.Counter(t for _, _, tag, _, _ in keep for t in tag).most_common())
print("核心五档并集", sum(1 for k in keep if set(k[2]) & {"zk", "gk", "cet4", "cet6", "ky"}), "大写开头的标签词", sum(1 for k in keep if k[2] and k[0] != k[0].lower()))
print("例:", [(k[0], k[2], k[3], k[4]) for k in keep if k[0] in ("go", "discover", "lethargic", "found", "Moscow", "sound")])
print("标签变形词例:", [(k[0], k[4].get("0")) for k in keep if k[2] and k[4].get("0") and k[4]["0"] != k[0]][:25])
def clean(t):
    ls = [l.strip() for l in t.replace("\\r", "").replace("\\n", "\n").split("\n")]
    ls = [l for l in ls if l and not l.startswith("[网络]")] or [l.replace("[网络]", "").strip() for l in ls if l]
    return "\n".join(ls)[:400]
with open(out, "w", encoding="utf-8") as f:
    for w, r, tag, rank, ex in sorted(keep, key=lambda k: (not k[2], k[3] or 10**6, k[0])):
        fs = sorted({v for k, v in ex.items() if k in "pdi3rts" and v and v.lower() != w.lower() and plain.match(v)})
        f.write(json.dumps({"text": w, "phonetic": r["phonetic"].strip(), "meaning": clean(r["translation"]), "rank": rank or None, "tags": tag, "forms": fs, "core": bool(r["_n"]["oxford"])}, ensure_ascii=False) + "\n")

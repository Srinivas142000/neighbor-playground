"""Link RQ2 masked words and RQ3 sentiment words to their RQ1 layer records.

    python scripts/build_links.py      (after build_data.py; reads and writes public/data/)

RQ1 measured each word on its own, in a word-translation prompt. RQ2 and RQ3
use the same words inside sentences. Where a masked or swapped word is one of
RQ1's 150 words for its language, this writes links.json with the word's
early Indonesian lean (RQ1, Gemma 4 E4B) next to what happened in RQ2 or RQ3.

Exploratory: these pairings are not an analysis in the paper.
"""
import json
import math
import os
import re

from scipy.stats import spearmanr

D = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "public", "data")
EARLY = range(0, 9)  # layers 0-8: where retrieval puts local words nearest Indonesian


def load(name):
    with open(os.path.join(D, name), encoding="utf-8") as f:
        return json.load(f)


def norm(s):
    return re.sub(r"[^\w']", "", s.lower())


def lean(w, l):
    n = w.get("n") or 150
    v = (math.log(max(1, w["re"][l])) - math.log(max(1, w["ri"][l]))) / math.log(n) * 1.6
    return max(-1, min(1, v))


def early(w):
    return round(sum(lean(w, l) for l in EARLY) / len(EARLY), 3)


def main():
    r1 = load("rq1-gemma-4-E4B.json")["words"]
    by = {}
    for w in r1:
        by.setdefault(w["l"], {}).setdefault(norm(w["w"]), w)
    meta = load("meta.json")

    rq2 = []
    for L in meta["languages"]:
        code = L["code"]
        for s in load(f"rq2-{code}.json"):
            for m in s["m"]:
                if m["c"].endswith("_control"):
                    continue
                word, group = s["w"][m["i"]][0], s["w"][m["i"]][1]
                w = by.get(code, {}).get(norm(word))
                if not w:
                    continue
                ctl = next((x for x in s["m"] if x["c"] == m["c"] + "_control"), None)
                rq2.append({"l": code, "id": s["id"], "w": word, "g": m["c"], "e": early(w),
                            "d": round(s["bf"] - m["f"], 1),
                            "x": None if ctl is None else round((s["bf"] - m["f"]) - (s["bf"] - ctl["f"]), 1)})

    def rho(rows, key):
        rows = [r for r in rows if r[key] is not None]
        if len(rows) < 10:
            return None
        r, p = spearmanr([r["e"] for r in rows], [r[key] for r in rows])
        return {"n": len(rows), "rho": round(float(r), 3), "p": float(p)}

    rq2s = {g: rho([r for r in rq2 if r["g"] == g], "x") for g in ("shared", "near_cognate", "local_only")}
    rq2s["all"] = rho(rq2, "x")

    rq3 = {}
    for slug in ("gemma-4-E4B", "qwen3-4b"):
        rows = []
        for s in load(f"rq3-{slug}.json"):
            ws = [by.get(s["lang"], {}).get(norm(f)) for f, _, _ in s["subs"]]
            ws = [w for w in ws if w]
            if not ws or s["v"]["original"]["fl"] is None:
                continue
            v = s["v"]
            rows.append({"l": s["lang"], "id": s["id"], "w": ws[0]["w"], "e": early(ws[0]),
                         "fo": v["original"]["fl"], "fi": v["indonesian"]["fl"], "fe": v["english"]["fl"]})
        def split(f):
            flips = [r for r in rows if r["fo"] == 1 and f(r)]
            return {"flips": len(flips), "ind": sum(r["fi"] == 0 for r in flips),
                    "eng": sum(r["fe"] == 0 for r in flips), "n": sum(f(r) for r in rows)}
        rq3[slug] = {"rows": rows, "lean_ind": split(lambda r: r["e"] > 0), "lean_eng": split(lambda r: r["e"] <= 0)}

    out = {"early_layers": [EARLY.start, EARLY.stop - 1], "rq2": rq2, "rq2_stats": rq2s, "rq3": rq3}
    with open(os.path.join(D, "links.json"), "w", encoding="utf-8") as f:
        json.dump(out, f, ensure_ascii=False, separators=(",", ":"))
    print("rq2 masks linked:", len(rq2), rq2s)
    for k, v in rq3.items():
        print(k, len(v["rows"]), v["lean_ind"], v["lean_eng"])


if __name__ == "__main__":
    main()

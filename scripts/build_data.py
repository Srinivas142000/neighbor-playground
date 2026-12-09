"""Build the playground's data files from the project's recorded results.

    cd ../CS6120_FinalProject
    PYTHONPATH=. python ../neighbor-playground/scripts/build_data.py

Writes ../neighbor-playground/public/data/:
- rq1-<model>.json   per-word layer records (the explorer export, rq1/explorer.py)
- rq2-<language>.json per test sentence: word groups, the unmasked and masked
                     translations of Gemma 4 E4B, sentence chrF++ against the reference
- rq3-<model>.json   per RQ3 sentence: the three versions, translations and sentiment
- meta.json          languages (closeness, model accuracy) and the headline statistics

Nothing is recomputed except sentence-level chrF++, which the app labels as
illustrative (the paper's RQ2 numbers are corpus-level, from results/rq2/masking.csv).
"""
import json
import os
import sys

import pandas as pd
from sacrebleu.metrics import CHRF

from neighbor.data import load_sentences
from neighbor.words import label_sentence

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "..", "public", "data")
R = "results"
CODE = {"acehnese": "ace", "balinese": "ban", "banjarese": "bjn", "buginese": "bug", "javanese": "jav",
        "madurese": "mad", "minangkabau": "min", "ngaju": "nij", "sundanese": "sun", "toba_batak": "bbc"}
chrf = CHRF(word_order=2)


def read(path):
    return pd.read_csv(path, keep_default_na=False)


def dump(name, obj):
    path = os.path.join(OUT, name)
    with open(path, "w", encoding="utf-8") as f:
        json.dump(obj, f, ensure_ascii=False, separators=(",", ":"))
    print(f"{name}: {os.path.getsize(path) // 1024} KB")


def rq1():
    for slug in ("gemma-4-E4B", "qwen2.5-7b"):
        with open(os.path.join("explorer", "data", slug + ".json"), encoding="utf-8") as f:
            recs = json.load(f)
        head, words = recs[0], recs[1:]
        dump(f"rq1-{slug}.json", {"head": head, "words": words})


def rq2():
    masked = read(f"{R}/rq2/masked.csv")
    base = pd.concat([read(f"{R}/original_translations.csv"), read(f"{R}/rq2/baseline.csv")])
    base = {(r.language, int(r.id)): r.translation for r in base.itertuples()}
    for lang in CODE:
        sents = {s.id: s for s in load_sentences(None, languages=(lang, "indonesian", "english"))}
        out = []
        m = masked[masked.language == lang]
        for i, g in m.groupby(m["id"].astype(int)):
            if i not in sents or (lang, i) not in base:
                continue
            s = sents[i]
            ref = s.text["english"]
            words = label_sentence(s.text[lang], s.text["indonesian"], ref)
            b = base[(lang, i)]
            masks = [{"c": r.condition, "i": int(r.word_index), "t": r.translation,
                      "f": round(chrf.sentence_score(r.translation, [ref]).score, 1)} for r in g.itertuples()]
            out.append({"id": i, "label": s.label, "src": s.text[lang], "ind": s.text["indonesian"], "ref": ref,
                        "w": [[w.text, w.label, w.match or "", round(w.similarity, 2)] for w in words],
                        "b": b, "bf": round(chrf.sentence_score(b, [ref]).score, 1), "m": masks})
        out.sort(key=lambda r: len(r["w"]))
        dump(f"rq2-{CODE[lang]}.json", out)


def rq3():
    variants = read(f"{R}/rq3/variants.csv")
    subs = read(f"{R}/rq3/substitutions.csv")
    for slug, path in (("gemma-4-E4B", f"{R}/rq3/translation_labels.csv"),
                       ("qwen3-4b", f"{R}/rq3/qwen3-4b/translation_labels.csv")):
        lab = read(path)
        lab = {(r["language"], int(r["id"]), r["condition"]): r for r in lab.to_dict("records")}
        out = []
        for v in variants.itertuples():
            key = (v.language, int(v.id))
            if not all(key + (c,) in lab for c in ("original", "indonesian", "english")):
                continue
            sb = subs[(subs.language == v.language) & (subs.id.astype(int) == int(v.id))]
            pairs = sorted({(r.form, r.indonesian, r.english) for r in sb.itertuples()})
            vers = {}
            for c in ("original", "indonesian", "english"):
                x = lab[key + (c,)]
                fl = x["flip_reference-conditioned"]
                vers[c] = {"s": getattr(v, c), "t": x["translation"], "pr": x["predicted"],
                           "p": [float(x["p_negative"]), float(x["p_neutral"]), float(x["p_positive"])],
                           "fl": None if fl == "" else int(fl)}
            out.append({"lang": CODE[v.language], "id": int(v.id), "label": v.label, "subs": pairs, "v": vers})
        dump(f"rq3-{slug}.json", out)


def meta():
    summ = read("eda/tables/summary.csv").set_index("lang")
    rq2m = read(f"{R}/rq2/masking.csv")
    checks = read(f"{R}/rq2/checks.csv")
    eff = checks[(checks.kind == "effect") & (checks.check == "all")]
    num = read(f"{R}/rq1/figures/rq1_paper_numbers.csv").set_index("model")
    stats = read(f"{R}/rq3/statistics.csv")
    langs = []
    for name, code in CODE.items():
        g = rq2m[rq2m.language == name].set_index("group")
        langs.append({"code": code, "key": name, "name": name.replace("_", " ").title(),
                      "share": float(summ.loc[code, "word_share"]),
                      "rq2": {grp: {"base": float(g.loc[grp, "baseline"]), "effect": float(g.loc[grp, "effect"]),
                                    "lo": float(g.loc[grp, "effect low"]), "hi": float(g.loc[grp, "effect high"]),
                                    "n": int(g.loc[grp, "sentences"])} for grp in g.index}})
    langs.sort(key=lambda l: -l["share"])
    rq3s = stats[(stats.group == "all") & (stats.definition == "reference-conditioned")]
    qs = read(f"{R}/rq3/qwen3-4b/statistics.csv")
    qs = qs[(qs.group == "all") & (qs.definition == "reference-conditioned")]
    dump("meta.json", {
        "languages": langs,
        "rq2": {r.group: [float(r.value), float(r.low), float(r.high), float(r.p)] for r in eff.itertuples()},
        "rq1": {m: {k: (float(v) if isinstance(v, float) else v) for k, v in num.loc[m].items()} for m in num.index},
        "rq3": {slug: [{"comparison": r.comparison, "value": float(r.value), "p": float(r.p), "counts": r.counts}
                       for r in t.itertuples()] for slug, t in (("gemma-4-E4B", rq3s), ("qwen3-4b", qs))},
    })


if __name__ == "__main__":
    os.makedirs(OUT, exist_ok=True)
    for part in sys.argv[1:] or ("rq1", "rq2", "rq3", "meta"):
        globals()[part]()

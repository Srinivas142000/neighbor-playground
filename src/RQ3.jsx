import { useMemo, useState } from "react";
import { Article, LangTiles, Player, Seg } from "./App.jsx";
import { LayerTrace, normWord, rq1Index } from "./Trace.jsx";
import { pick, reduced, usePlayer, useJSON } from "./lib.js";

const MODELS = [["gemma-4-E4B", "Gemma 4 E4B"], ["qwen3-4b", "Qwen3-4B"]];
const VERS = [["original", "As written", "local word"], ["indonesian", "Indonesian swap", "Indonesian word"], ["english", "English swap", "English word"]];
const VCOL = { original: "var(--ink)", indonesian: "var(--ind)", english: "var(--eng)" };
const SCOL = { negative: "var(--neg)", neutral: "var(--neu)", positive: "var(--pos)" };
const RQ3_LANGS = new Set(["min", "ban", "nij", "bbc", "bug"]);
const clean = (t) => t.toLowerCase().replace(/^[^\p{L}]+|[^\p{L}']+$/gu, "");

export default function RQ3({ meta, lang, setLang }) {
  const [model, setModel] = useState("gemma-4-E4B");
  const [d, err, kb] = useJSON(`rq3-${model}.json`);
  const [r1, err1, kb1] = useJSON("rq1-gemma-4-E4B.json");
  const [links, err2] = useJSON("links.json");
  if (err || err1 || err2) return <p className="status">Could not load RQ3 results: {err || err1 || err2}</p>;
  if (!d || !r1 || !links) return <p className="status">Loading RQ3 translations and RQ1 layer records… {kb + kb1 ? `${kb + kb1} KB` : ""}</p>;
  const code = RQ3_LANGS.has(lang) ? lang : "bug";
  return <RQ3View key={model + code} d={d} r1={r1} links={links} meta={meta} model={model} setModel={setModel} lang={code} setLang={setLang} />;
}

function Split({ t, r }) {
  return <><span>{t}</span><span>{r.flips ? `${r.ind} / ${r.eng} of ${r.flips}` : "no flips"}</span></>;
}

function RQ3View({ d, r1, links, meta, model, setModel, lang, setLang }) {
  const head = r1.head, N = head.layers;
  const idx = useMemo(() => rq1Index(r1.words)[lang] || {}, [r1, lang]);
  const traceOf = (s) => s.subs.map(([f]) => idx[normWord(f)]).find(Boolean);
  const [onlyLinked, setOnlyLinked] = useState(true);
  const [onlyFlips, setOnlyFlips] = useState(false);
  const list = useMemo(() => d.filter((s) => s.lang === lang && s.v.original.fl != null && (!onlyLinked || traceOf(s)) && (!onlyFlips || s.v.original.fl === 1))
    .sort((a, b) => (b.v.original.fl - a.v.original.fl) || a.v.original.s.split(" ").length - b.v.original.s.split(" ").length), [d, lang, onlyLinked, onlyFlips]); // eslint-disable-line
  const [sid, setSid] = useState(null);
  const s = list.find((x) => x.id === sid) || list[0];
  const [Lc, setL] = useState(N);
  const [seed, setSeed] = useState(3);
  const [on, setOn] = usePlayer(() => { if (Lc >= N) return false; setL(Lc + 1); return true; }, 90);
  const play = (v) => { if (v && reduced()) return; if (v && Lc >= N) setL(0); setOn(v); };
  const choose = (x) => { setOn(false); setSid(x.id); setL(N); };

  const langName = meta.languages.find((l) => l.code === lang)?.name;
  const mname = MODELS.find((m) => m[0] === model)[1];
  const stat = (cmp) => meta.rq3[model]?.find((r) => r.comparison === cmp);
  const rr = stat("repair rate: indonesian - english"), fi = stat("flip rate: indonesian - original"), fe = stat("flip rate: english - original");
  const ex = links.rq3[model];

  const bar = (
    <div className="bar">
      <Player on={on} setOn={play} step={() => setL((x) => Math.min(N, x + 1))} reset={() => { setOn(false); setL(0); }}
              label="Layer · sentiment word" value={`${String(Lc).padStart(2, "0")} / ${N}`} />
      <Seg label="Model" value={model} options={MODELS} onChange={(m) => { setOn(false); setModel(m); }} />
      <label className="field">Sentence ({list.length} in {langName})
        <select value={s?.id ?? ""} onChange={(e) => choose(list.find((x) => x.id === +e.target.value))}>
          {list.map((x) => <option key={x.id} value={x.id}>#{x.id} · {x.v.original.fl ? "flips · " : ""}{x.v.original.s.slice(0, 42)}{x.v.original.s.length > 42 ? "…" : ""}</option>)}
        </select>
      </label>
      <div className="checks">
        <label className="check"><input type="checkbox" checked={onlyLinked} onChange={(e) => { setOnlyLinked(e.target.checked); setSid(null); }} /> Only RQ1 words</label>
        <label className="check"><input type="checkbox" checked={onlyFlips} onChange={(e) => { setOnlyFlips(e.target.checked); setSid(null); }} /> Only flipped sentences</label>
      </div>
      <button type="button" className="btn" disabled={!list.length} onClick={() => { setSeed(seed + 1); choose(pick(list, seed)); }}>Random sentence</button>
    </div>
  );
  if (!s) return <>{bar}<p className="status">No sentences match these filters in {langName}.</p></>;

  const tr = traceOf(s);
  const sets = { original: new Set(s.subs.map((x) => x[0].toLowerCase())), indonesian: new Set(s.subs.map((x) => x[1].toLowerCase())),
                 english: new Set(s.subs.flatMap((x) => x[2].toLowerCase().split(" "))) };
  const verdict = (k) => {
    const v = s.v[k];
    if (k !== "original" && s.v.original.fl && !v.fl) return ["repaired", "ok"];
    if (k !== "original" && !s.v.original.fl && v.fl) return ["broken by swap", "bad"];
    return v.fl ? ["sentiment flipped", "bad"] : ["sentiment kept", "ok"];
  };

  return (
    <>
      {bar}
      <div className="pg">
        <section className="col">
          <LangTiles langs={meta.languages} lang={lang} setLang={setLang} enabled={RQ3_LANGS}
                     note="RQ3 covers the five languages with enough local-only sentiment words. The bar is word share with Indonesian." />
          <div className="sep" />
          <h2>Sentiment word</h2>
          <div className="kv">{s.subs.map(([f, i, e]) => <span key={f + i + e} style={{ display: "contents" }}><span>{f}</span><span><span className="ind">{i}</span> / <span className="eng">{e}</span></span></span>)}</div>
          <div className="kv"><span>Gold label</span><span style={{ color: SCOL[s.label] }}>{s.label}</span></div>
        </section>

        <section className="col">
          <h2>1 · Three versions of {langName} #{s.id}, translated by {mname}</h2>
          <p className="hint">Only the sentiment word changes. A classifier labels each English translation; gold is <b style={{ color: SCOL[s.label] }}>{s.label}</b>.</p>
          <div className="vers">
            {VERS.map(([k, t, wname]) => {
              const v = s.v[k], [vt, ok] = verdict(k);
              return (
                <div key={k} className={"ver " + ok} style={{ "--vc": VCOL[k] }}>
                  <span className="lab">{t}</span>
                  <p className="src">{v.s.split(/\s+/).map((w, i) => <span key={i}>{sets[k].has(clean(w)) ? <b title={wname}>{w}</b> : w} </span>)}</p>
                  <p className="tr">“{v.t}”</p>
                  <div className="sent" role="img" aria-label={`negative ${v.p[0]}, neutral ${v.p[1]}, positive ${v.p[2]}`}>
                    {["negative", "neutral", "positive"].map((c, i) => <i key={c} style={{ width: `${100 * v.p[i]}%`, background: SCOL[c] }}>{v.p[i] > 0.22 ? c.slice(0, 3) : ""}</i>)}
                  </div>
                  <span className="verdict">{ok === "ok" ? "✓" : "✗"} {v.pr} · {vt}</span>
                </div>
              );
            })}
          </div>

          <div className="sep" />
          <h2>2 · Inside Gemma: “{tr ? tr.w : s.subs[0]?.[0]}” through {N} layers</h2>
          {tr ? <>
            <p className="hint">From RQ1, where Gemma 4 E4B translated “{tr.w}” on its own (→ <span className="ind">{tr.i}</span> / <span className="eng">{tr.e.split("|")[0]}</span>).
              {model !== "gemma-4-E4B" ? " RQ1 did not trace Qwen3-4B, so this is Gemma's path for the same word." : ""} Press play to run the layers.</p>
            <LayerTrace w={tr} head={head} L={Lc} setL={(l) => { setOn(false); setL(l); }} />
          </> : <p className="hint">This sentiment word is not one of RQ1's 150 {langName} words, so its layers were not recorded. Tick “Only RQ1 words” to see sentences that have a layer view.</p>}
        </section>

        <section className="col">
          <h2>RQ3 result · {mname}</h2>
          <div className="kv">
            {rr && <><span>Flips repaired, Indonesian vs English swap</span><span>{rr.counts.replace(" of ", " / ").replace(" flips", "")}</span>
              <span>Difference (McNemar)</span><span>p = {rr.p.toFixed(2)}</span></>}
            {fi && <><span>Indonesian swap: flips fixed / caused</span><span>{fi.counts.match(/(\d+) repaired, (\d+) broken/)?.slice(1).join(" / ")}</span></>}
            {fe && <><span>English swap: flips fixed / caused</span><span>{fe.counts.match(/(\d+) repaired, (\d+) broken/)?.slice(1).join(" / ")}</span></>}
          </div>
          <p className="hint" style={{ marginTop: 8 }}>Both swaps fix flips about equally: the Indonesian word is no better a repair than the English one.</p>
          <div className="sep" />
          <h2>Does the layer path predict the repair?</h2>
          <p className="hint">The {ex.rows.length} sentences whose sentiment word RQ1 also traced, split by where the word's layers 0–8 sit (Gemma's path). Flips repaired by the Indonesian / English swap. Exploratory, not in the paper.</p>
          <div className="kv">
            <Split t={`Word sits nearer Indonesian (${ex.lean_ind.n} sentences)`} r={ex.lean_ind} />
            <Split t={`Word sits nearer English (${ex.lean_eng.n} sentences)`} r={ex.lean_eng} />
          </div>
          <p className="hint" style={{ marginTop: 8 }}>Neither group shows a clear Indonesian advantage, though the counts are too small to say much.</p>
        </section>
      </div>
      <Article items={[
        ["The question", "Do sentiment errors in translation concentrate on local-only sentiment words, and does swapping that word for its Indonesian equivalent fix them more often than swapping in the English one?",
          "If the model reads local words through Indonesian, the Indonesian swap should repair more flips."],
        ["How it is measured", "Each sentence is translated three times: as written, with the local sentiment word replaced by its Indonesian equivalent, and by its English one. A RoBERTa sentiment classifier labels each English translation.",
          "A flip is a translation whose label differs from the gold label, counted only when the reference translation is itself classified correctly. The layer view is borrowed from RQ1, which traced each word on its own."],
        ["What we found", "Both swaps repair about half of the flips, and Indonesian does not beat English in either model (Gemma 56 vs 52 of 106, p = 0.57; Qwen3-4B 116 vs 105 of 211, p = 0.14).",
          "Flips are three to four times more likely when the translation drops the local sentiment word, so missing words, not an Indonesian route, explain most of them."],
      ]} />
    </>
  );
}

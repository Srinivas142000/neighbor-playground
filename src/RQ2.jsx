import { Fragment, useMemo, useState } from "react";
import { Article, LangTiles, Player } from "./App.jsx";
import { LayerTrace, normWord, rq1Index } from "./Trace.jsx";
import { GROUP_NAME, pick, reduced, usePlayer, useJSON } from "./lib.js";

const GROUPS = ["shared", "near_cognate", "local_only"];
const GCOL = { shared: "var(--ind)", near_cognate: "color-mix(in srgb,var(--ind) 45%,var(--card))", local_only: "var(--unr)",
               name: "var(--rule)", number: "var(--rule)" };
const MAXW = 16;

export default function RQ2({ meta, lang, setLang }) {
  const [d, err, kb] = useJSON(`rq2-${lang}.json`);
  const [r1, err1, kb1] = useJSON("rq1-gemma-4-E4B.json");
  const [links, err2] = useJSON("links.json");
  const name = meta.languages.find((l) => l.code === lang)?.name;
  if (err || err1 || err2) return <p className="status">Could not load RQ2 results: {err || err1 || err2}</p>;
  if (!d || !r1 || !links) return <p className="status">Loading {name} sentences and RQ1 layer records… {kb + kb1 ? `${kb + kb1} KB` : ""}</p>;
  return <RQ2View key={lang} d={d} r1={r1} links={links} meta={meta} lang={lang} setLang={setLang} />;
}

function RQ2View({ d, r1, links, meta, lang, setLang }) {
  const L = meta.languages.find((l) => l.code === lang);
  const head = r1.head, N = head.layers;
  const idx = useMemo(() => rq1Index(r1.words)[lang] || {}, [r1, lang]);
  const traceOf = (s, i) => idx[normWord(s.w[i][0])];
  const targets = (s) => s.m.filter((m) => !m.c.endsWith("_control")).map((m) => m.i);
  const linked = (s) => targets(s).some((i) => traceOf(s, i));
  const [onlyLinked, setOnlyLinked] = useState(true);
  const list = useMemo(() => d.filter((s) => s.w.length <= MAXW && s.m.length >= 2 && (!onlyLinked || linked(s))), [d, onlyLinked]); // eslint-disable-line
  const [sid, setSid] = useState(null);
  const s = list.find((x) => x.id === sid) || list[0];
  const firstMask = (x) => { const t = targets(x); return t.find((i) => traceOf(x, i)) ?? t[0] ?? x.m[0].i; };
  const [masked, setMasked] = useState(() => (s ? firstMask(s) : null));
  const [Lc, setL] = useState(N);
  const [seed, setSeed] = useState(1);
  const choose = (x) => { setOn(false); setSid(x.id); setMasked(firstMask(x)); setL(N); };

  const order = s ? [...new Set(s.m.map((m) => m.i))].sort((a, b) => a - b) : [];
  const nextMask = () => { const i = order.indexOf(masked); return i < 0 || i + 1 >= order.length ? null : order[i + 1]; };
  // play: sweep the layers of the masked word, then move to the next recorded mask
  const [on, setOn] = usePlayer(() => {
    if (Lc < N + 12) { setL(Lc + 1); return true; }
    const n = nextMask();
    if (n == null) { setL(N); return false; }
    setMasked(n); setL(0); return true;
  }, 70);
  const play = (v) => { if (v && reduced()) return; if (v && Lc >= N) setL(0); setOn(v); };

  if (!s) return <p className="status">No short sentences with an RQ1 word in {L.name}.</p>;
  const rec = (i) => s.m.filter((m) => m.i === i);
  const m = masked == null ? null : rec(masked)[0];
  const tr = masked == null ? null : traceOf(s, masked);
  const drop = m ? s.bf - m.f : 0;
  const ctl = m && !m.c.endsWith("_control") ? s.m.find((x) => x.c === m.c + "_control") : null;
  const word = masked == null ? "" : s.w[masked][0];
  const all = meta.rq2;

  return (
    <>
      <div className="bar">
        <Player on={on} setOn={play} step={() => setL((x) => Math.min(N, x + 1))} reset={() => { setOn(false); setL(0); }}
                label={`Layer · “${word}”`} value={`${String(Math.min(Lc, N)).padStart(2, "0")} / ${N}`} />
        <label className="field">Sentence ({list.length} short test sentences)
          <select value={s.id} onChange={(e) => choose(list.find((x) => x.id === +e.target.value))}>
            {list.map((x) => <option key={x.id} value={x.id}>#{x.id} · {x.src.slice(0, 46)}{x.src.length > 46 ? "…" : ""}</option>)}
          </select>
        </label>
        <label className="check"><input type="checkbox" checked={onlyLinked} onChange={(e) => { setOnlyLinked(e.target.checked); setSid(null); }} />
          Only sentences with an RQ1 word</label>
        <button type="button" className="btn" onClick={() => { setSeed(seed + 1); choose(pick(list, seed)); }}>Random sentence</button>
      </div>
      <div className="pg">
        <section className="col">
          <LangTiles langs={meta.languages} lang={lang} setLang={setLang} />
          <div className="sep" />
          <h2>Word groups</h2>
          <p className="hint">Each word is compared with the parallel Indonesian sentence.</p>
          <div className="legend" style={{ display: "grid", gap: 6 }}>
            <span><i style={{ background: GCOL.shared }} />shared: the same word is in the Indonesian sentence</span>
            <span><i style={{ background: GCOL.near_cognate }} />near-cognate: spelled within 0.67 similarity</span>
            <span><i style={{ background: GCOL.local_only }} />local-only: no close Indonesian word</span>
            <span><i style={{ background: GCOL.name }} />names and numbers, never masked</span>
            <span><b className="has">◆</b> one of RQ1's 150 words, so its layers are recorded</span>
          </div>
        </section>

        <section className="col">
          <h2>1 · Mask a word in {L.name} #{s.id}</h2>
          <p className="hint">Click any outlined word to replace it with ___. Faint words were not masked in RQ2 (it masks one word per group, plus a control of matched length and position).</p>
          <div className="chips">
            {s.w.map(([t, g, mt], i) => {
              const r = rec(i), has = r.length && traceOf(s, i);
              return (
                <button key={i} type="button" className={"chip" + (masked === i ? " on" : "") + (r.length ? "" : " na")} disabled={!r.length}
                        style={{ "--g": GCOL[g] || "var(--rule)" }} onClick={() => { setOn(false); setMasked(i); setL(N); }}
                        title={r.length ? `${GROUP_NAME[g]}${mt && g !== "shared" ? `, nearest Indonesian “${mt}”` : ""}; ${r.map((x) => x.c.replace("_", " ")).join(", ")}` : "not masked in RQ2"}>
                  {t}{has ? <b className="has">◆</b> : null}
                </button>
              );
            })}
          </div>
          <div className="cmp">
            <div><span className="lab">Full sentence</span><p className="tr">“{s.b}”</p><span className="num">chrF++ {s.bf.toFixed(1)}</span></div>
            <div><span className="lab">“{word}” masked {m ? `· ${m.c.endsWith("_control") ? `control for ${GROUP_NAME[m.c.replace("_control", "")]}` : GROUP_NAME[m.c]}` : ""}</span>
              <p className="tr">“{m?.t}”</p>
              <span className="num">chrF++ {m?.f.toFixed(1)} <b className={drop > 0 ? "eng" : "ind"}>{drop > 0 ? "−" : "+"}{Math.abs(drop).toFixed(1)}</b></span></div>
          </div>
          <p className="ref">Reference: “{s.ref}”</p>
          {ctl && <p className="hint">Its control, “{s.w[ctl.i][0]}”, costs {(s.bf - ctl.f).toFixed(1)}. Effect for this sentence: <b>{(drop - (s.bf - ctl.f)).toFixed(1)}</b> chrF++ (positive = this word mattered more than a matched word).</p>}

          <div className="sep" />
          <h2>2 · Inside Gemma: “{word}” through {N} layers</h2>
          {tr ? <>
            <p className="hint">From RQ1, where Gemma translated “{tr.w}” on its own (→ <span className="ind">{tr.i}</span> / <span className="eng">{tr.e.split("|")[0]}</span>). Press play to run the layers; hover a cell for its numbers.</p>
            <LayerTrace w={tr} head={head} L={Lc} setL={(l) => { setOn(false); setL(l); }} />
          </> : <p className="hint">“{word}” is not one of RQ1's 150 {L.name} words, so its layers were not recorded. Words marked ◆ have a layer view.</p>}
        </section>

        <section className="col">
          <h2>Does the layer path predict the cost?</h2>
          <p className="hint">Each dot is a masked word that RQ1 also traced. Across: how near Indonesian its layers 0–8 sit. Up: how much more its mask cost than its control. Exploratory, not in the paper.</p>
          <Scatter rows={links.rq2} lang={lang} cur={{ id: s.id, w: word }} />
          <div className="kv">
            {GROUPS.map((g) => { const r = links.rq2_stats[g]; return r && <Fragment key={g}><span>{GROUP_NAME[g]} (n = {r.n})</span><span>ρ = {r.rho.toFixed(2)}</span></Fragment>; })}
          </div>
          <p className="hint" style={{ marginTop: 8 }}>Every correlation is weak (|ρ| ≤ {Math.max(...GROUPS.map((g) => Math.abs(links.rq2_stats[g]?.rho ?? 0))).toFixed(2)}): a word sitting near Indonesian inside the model is not one whose removal costs its sentence more.</p>
          <div className="sep" />
          <h2>RQ2 result · {L.name}</h2>
          <p className="hint">Extra chrF++ lost by masking a word of each group beyond its matched control (corpus-level, 95% interval).</p>
          {GROUPS.map((g) => <EffectBar key={g} label={GROUP_NAME[g]} e={L.rq2[g]} colour={GCOL[g]} />)}
          <h2 style={{ marginTop: 10 }}>All ten languages</h2>
          {GROUPS.map((g) => <EffectBar key={g} label={GROUP_NAME[g]} e={{ effect: all[g][0], lo: all[g][1], hi: all[g][2] }} colour={GCOL[g]} />)}
        </section>
      </div>
      <Article items={[
        ["The question", "Does Gemma's translation depend more on the words a local sentence shares with Indonesian than on near-cognates or local-only words?",
          "If the model reads local languages through Indonesian, losing a shared word should hurt more than losing any other word of the same length."],
        ["How it is measured", "In every test sentence, one word of each group is replaced by ___, and so is a control word from another group, matched on length and position. The drop in chrF++ against the reference is compared with the control's drop.",
          "The layer view is borrowed from RQ1, which traced 150 words per language on their own. It shows how the model handles the word, not that particular sentence."],
        ["What we found", `Across all languages a shared word costs ${all.shared[0].toFixed(2)} chrF++ more than its control, a near-cognate ${all.near_cognate[0].toFixed(2)} and a local-only word ${all.local_only[0].toFixed(2)}: the translation leans on what it can match to Indonesian.`,
          "That reliance happens at the surface: words whose hidden states sit near Indonesian (RQ1) are not the ones whose removal costs most."],
      ]} />
    </>
  );
}

function Scatter({ rows, lang, cur }) {
  const W = 280, H = 200, P = 26, Y = 40;
  const x = (v) => P + ((v + 1) / 2) * (W - P - 6), y = (v) => 6 + ((Y - Math.max(-Y, Math.min(Y, v))) / (2 * Y)) * (H - 6 - P);
  const pts = rows.filter((r) => r.x != null);
  return (
    <svg className="scatter" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Early Indonesian lean against extra chrF++ cost">
      <line x1={P} x2={W - 6} y1={y(0)} y2={y(0)} stroke="var(--mute)" strokeWidth="1" />
      <line x1={x(0)} x2={x(0)} y1={6} y2={H - P} stroke="var(--rule)" />
      {pts.filter((r) => r.l !== lang).map((r, i) => <circle key={"o" + i} cx={x(r.e)} cy={y(r.x)} r="2" fill="var(--rule)" />)}
      {pts.filter((r) => r.l === lang).map((r, i) => <circle key={"m" + i} cx={x(r.e)} cy={y(r.x)} r="3.2" fill={GCOL[r.g]} stroke="var(--ink)" strokeWidth=".4"><title>{r.w} (#{r.id}): {r.x > 0 ? "+" : ""}{r.x}</title></circle>)}
      {pts.filter((r) => r.l === lang && r.id === cur.id && r.w === cur.w).map((r, i) => <circle key={"c" + i} cx={x(r.e)} cy={y(r.x)} r="7" fill="none" stroke="var(--ink)" strokeWidth="2" />)}
      <text x={P} y={H - 8} fontSize="11" fill="var(--eng)">← English</text>
      <text x={W - 6} y={H - 8} fontSize="11" fill="var(--ind)" textAnchor="end">Indonesian →</text>
      <text x={2} y={12} fontSize="11" fill="var(--mute)">+{Y}</text>
      <text x={2} y={H - P} fontSize="11" fill="var(--mute)">−{Y}</text>
    </svg>
  );
}

function EffectBar({ label, e, colour }) {
  const lo = -3, hi = 3, x = (v) => `${((v - lo) / (hi - lo)) * 100}%`;
  return (
    <div className="hbar">
      <span>{label}</span>
      <div className="track" title={`${e.effect.toFixed(2)} (${e.lo.toFixed(2)} to ${e.hi.toFixed(2)})`}>
        <div className="zero" style={{ left: x(0) }} />
        <div className="ci" style={{ left: x(Math.max(lo, e.lo)), width: `calc(${x(Math.min(hi, e.hi))} - ${x(Math.max(lo, e.lo))})` }} />
        <div className="pt" style={{ left: x(Math.max(lo, Math.min(hi, e.effect))), background: colour, boxShadow: "0 0 0 1px var(--ink)" }} />
      </div>
      <span className="v">{e.effect > 0 ? "+" : ""}{e.effect.toFixed(2)}</span>
    </div>
  );
}

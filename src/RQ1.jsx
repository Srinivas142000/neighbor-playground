import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { Article, LangTiles, Player, Seg } from "./App.jsx";
import { clamp, editRatio, palette, pct, pick, reduced, usePlayer, useJSON, useSize } from "./lib.js";

const MODELS = [["gemma-4-E4B", "Gemma 4 E4B"], ["qwen2.5-7b", "Qwen2.5-7B"]];
const SWAPS = [["indonesian", "Indonesian"], ["english", "English"], ["unrelated_indonesian", "Unrelated"]];
const KINDS = [["ret", "Retrieval", "nearest translation"], ["lens", "Logit lens", "what the output head reads"], ["swap", "Swap test", "answer kept?"]];
const S = 54, ROWGAP = 20, TOP = 50;

// ---- what each node measures, for one word at one layer, in [-1, 1] (blue = Indonesian side)
const lnr = (r) => Math.log(Math.max(1, r));
export const retLean = (w, l) => clamp((lnr(w.re[l]) - lnr(w.ri[l])) / Math.log(w.n || 150) * 1.6, -1, 1);
export const lensLean = (w, l) => clamp((w.pi[l] - w.pe[l]) / 300, -1, 1);
export function swapKept(w, l, cond, head) {
  const i = head.patch_layers.indexOf(l);
  const k = w.p?.[cond]?.k;
  return i < 0 || !k ? null : k[i] === "1";
}

function drawNode(cv, kind, words, sel, l, cond, head, size, big) {
  const pal = palette(), dpr = devicePixelRatio || 1;
  cv.width = size * dpr; cv.height = size * dpr;
  cv.style.width = cv.style.height = size + "px";
  const c = cv.getContext("2d");
  c.scale(dpr, dpr);
  const W = size, H = size;
  c.fillStyle = pal.bg; c.fillRect(0, 0, W, H);
  if (kind === "ret" || kind === "lens") {
    // two half-planes: lower right = nearer Indonesian, upper left = nearer English
    c.globalAlpha = 0.16; c.fillStyle = pal.eng; c.fillRect(0, 0, W, H);
    c.fillStyle = pal.ind; c.beginPath(); c.moveTo(W, 0); c.lineTo(W, H); c.lineTo(0, H); c.closePath(); c.fill();
    c.globalAlpha = 1;
    const xy = kind === "ret"
      ? (w) => [1 - lnr(w.ri[l]) / Math.log(w.n || 150), 1 - lnr(w.re[l]) / Math.log(w.n || 150)]
      : (w) => [clamp((w.pi[l] / 100 + 8) / 8, 0, 1), clamp((w.pe[l] / 100 + 8) / 8, 0, 1)];
    if (kind === "lens") { // the corner where neither answer is readable (both below 0.1%)
      c.fillStyle = pal.rule; c.globalAlpha = 0.5; c.fillRect(0, H * (1 - 5 / 8), W * 5 / 8, H * 5 / 8); c.globalAlpha = 1;
    }
    const r = big ? 3.2 : 1.6;
    for (const w of words) {
      if (w === sel) continue;
      const [x, y] = xy(w), lean = kind === "ret" ? retLean(w, l) : lensLean(w, l);
      c.fillStyle = Math.abs(lean) < 0.02 ? pal.unr : lean > 0 ? pal.ind : pal.eng;
      c.globalAlpha = big ? 0.75 : 0.85;
      c.beginPath(); c.arc(4 + x * (W - 8), 4 + (1 - y) * (H - 8), r, 0, 7); c.fill();
    }
    c.globalAlpha = 1;
    if (sel) {
      const [x, y] = xy(sel);
      c.lineWidth = big ? 3 : 1.8; c.strokeStyle = pal.ink; c.fillStyle = pal.bg;
      c.beginPath(); c.arc(4 + x * (W - 8), 4 + (1 - y) * (H - 8), big ? 8 : 4, 0, 7); c.fill(); c.stroke();
    }
    return;
  }
  // swap test: one cell per patched word, filled when the answer survives the swap
  const P = words.filter((w) => w.p);
  const idx = head.patch_layers.indexOf(l);
  if (idx < 0 || !P.length) {
    c.strokeStyle = pal.rule; c.lineWidth = 1;
    for (let x = -H; x < W; x += 6) { c.beginPath(); c.moveTo(x, H); c.lineTo(x + H, 0); c.stroke(); }
    return;
  }
  const n = Math.ceil(Math.sqrt(P.length)), cell = (W - 4) / n, col = cond === "english" ? pal.eng : cond === "indonesian" ? pal.ind : pal.unr;
  P.forEach((w, i) => {
    const kept = w.p[cond]?.k[idx] === "1";
    c.fillStyle = kept ? col : pal.rule;
    c.globalAlpha = kept ? 0.9 : 0.55;
    c.fillRect(2 + (i % n) * cell + 0.5, 2 + Math.floor(i / n) * cell + 0.5, cell - 1, cell - 1);
    if (w === sel) { c.globalAlpha = 1; c.strokeStyle = pal.ink; c.lineWidth = big ? 2.5 : 1.5; c.strokeRect(2 + (i % n) * cell, 2 + Math.floor(i / n) * cell, cell, cell); }
  });
  c.globalAlpha = 1;
}

function Node({ kind, words, sel, l, cond, head, size, big, theme }) {
  const ref = useRef(null);
  useEffect(() => { if (ref.current) drawNode(ref.current, kind, words, sel, l, cond, head, size, big); },
    [kind, words, sel, l, cond, head, size, big, theme]);
  return <canvas ref={ref} role="img" aria-label={`${kind} at layer ${l}`} />;
}

function keyLayers(head, meta, model) {
  const N = head.layers, num = meta.rq1[model === "gemma-4-E4B" ? "Gemma 4 E4B" : "Qwen2.5-7B"];
  const peak = Math.round(num?.retrieval_peak_layer ?? 4);
  return [...new Set([0, peak, Math.round(N / 3), head.transfer, head.decodable, N])].sort((a, b) => a - b);
}
const even = (N, k) => [...new Set(Array.from({ length: k }, (_, i) => Math.round((i * N) / (k - 1))))];

export default function RQ1({ meta, lang, setLang }) {
  const [model, setModel] = useState("gemma-4-E4B");
  const [d, err, kb] = useJSON(`rq1-${model}.json`);
  if (err) return <p className="status">Could not load RQ1 results: {err}</p>;
  if (!d) return <p className="status">Loading {model} layer records… {kb ? `${kb} KB` : ""}</p>;
  return <RQ1View key={model} d={d} meta={meta} model={model} setModel={setModel} lang={lang} setLang={setLang} />;
}

function RQ1View({ d, meta, model, setModel, lang, setLang }) {
  const head = d.head, N = head.layers;
  const langs = useMemo(() => head.languages.map((l) => ({ ...l, share: l.closeness, extra: `${Math.round(100 * l.accuracy)}% right` }))
    .sort((a, b) => b.share - a.share), [head]);
  const code = langs.some((l) => l.code === lang) ? lang : langs[0].code;
  const words = useMemo(() => d.words.filter((w) => w.l === code && /\p{L}/u.test(w.w)), [d, code]);
  const best = useMemo(() => {
    const ok = words.filter((w) => w.p && w.c && editRatio(w.w, w.i) >= 0.5);
    const score = (w) => w.ri.slice(0, 9).reduce((s, _, l) => s + retLean(w, l), 0);
    return (ok.length ? ok : words).reduce((a, b) => (score(b) > score(a) ? b : a), words[0]);
  }, [words]);
  const [wordKey, setWordKey] = useState(null);
  const sel = words.find((w) => w.w === wordKey) || best;
  const [cols, setCols] = useState(() => keyLayers(head, meta, model));
  const [L, setL] = useState(N);
  const [cond, setCond] = useState("indonesian");
  const [focus, setFocus] = useState(null);
  const [hover, setHover] = useState(null);
  const [seed, setSeed] = useState(1);
  const [theme, setTheme] = useState(0);
  useEffect(() => { const m = matchMedia("(prefers-color-scheme: dark)"); const f = () => setTheme((t) => t + 1); m.addEventListener("change", f); return () => m.removeEventListener("change", f); }, []);
  const [on, setOn] = usePlayer(() => { let more = true; setL((x) => { if (x >= N) { more = false; return N; } return x + 1; }); return more; }, 150);
  const play = (v) => { if (v && L >= N) setL(0); if (v && reduced()) { setL(N); return; } setOn(v); };

  const [ref, size] = useSize();
  const stageW = Math.max(size.w - 2, 140 + cols.length * (S + 30) + 100);
  const firstX = 136, lastX = stageW - 96 - S;
  const cx = (i) => (cols.length === 1 ? firstX : firstX + (i * (lastX - firstX)) / (cols.length - 1));
  const ry = (r) => TOP + r * (S + ROWGAP);
  const H = ry(2) + S + 18;
  const curCol = cols.reduce((a, c, i) => (c <= L ? i : a), -1);
  const shown = hover || focus || { kind: "ret", l: cols[Math.max(0, curCol)] };
  const tags = { 0: "embeddings", [head.transfer]: "last useful swap", [head.decodable]: "lens reads", [N]: "output" };
  const peak = Math.round(meta.rq1[model === "gemma-4-E4B" ? "Gemma 4 E4B" : "Qwen2.5-7B"]?.retrieval_peak_layer ?? -1);
  if (peak >= 0 && !tags[peak]) tags[peak] = "retrieval peak";

  const val = (kind, l) => kind === "ret" ? retLean(sel, l) : kind === "lens" ? lensLean(sel, l) : (() => { const k = swapKept(sel, l, cond, head); return k == null ? 0 : k ? 1 : -1; })();
  const colour = (kind, v) => kind === "swap" ? (v > 0 ? (cond === "english" ? "var(--eng)" : cond === "indonesian" ? "var(--ind)" : "var(--unr)") : "var(--rule)") : v > 0 ? "var(--ind)" : "var(--eng)";
  const links = [];
  const inY = ry(1) + S / 2;
  cols.forEach((l, i) => KINDS.forEach(([k], r) => {
    const v = val(k, l), lit = l <= L, cls = "link" + (on && lit ? " flow" : "");
    const srcs = i === 0 ? [[104, inY]] : KINDS.map((_, r0) => [cx(i - 1) + S, ry(r0) + S / 2]);
    srcs.forEach(([x1, y1], j) => {
      const x2 = cx(i), y2 = ry(r) + S / 2, m = (x1 + x2) / 2;
      links.push(<path key={`${i}-${r}-${j}`} className={cls} d={`M${x1},${y1} C${m},${y1} ${m},${y2} ${x2},${y2}`}
        stroke={colour(k, v)} strokeWidth={0.6 + 2.6 * Math.abs(v)} opacity={lit ? 0.85 : 0.12} />);
    });
  }));
  const kindName = Object.fromEntries(KINDS.map(([k, t]) => [k, t]));
  const P = words.filter((w) => w.p), at = shown.l, idx = head.patch_layers.indexOf(at);
  const share = (f, list = words) => (list.length ? list.filter(f).length / list.length : 0);
  const eng = sel.e.split("|");

  return (
    <>
      <div className="bar">
        <Player on={on} setOn={play} step={() => setL((x) => (x >= N ? 0 : x + 1))} reset={() => { setOn(false); setL(0); }}
                label="Layer" value={`${String(L).padStart(2, "0")} / ${N}`} />
        <Seg label="Model" value={model} options={MODELS} onChange={(m) => { setOn(false); setModel(m); }} />
        <Seg label="Swap in" value={cond} options={SWAPS} onChange={setCond} />
        <div className="field">Layers shown
          <div className="addcols" style={{ margin: 0 }}>
            <button type="button" className="icon" aria-label="Fewer layers" onClick={() => setCols(even(N, Math.max(2, cols.length - 1)))}>−</button>
            <b style={{ color: "var(--ink)" }}>{cols.length}</b>
            <button type="button" className="icon" aria-label="More layers" onClick={() => setCols(even(N, Math.min(10, cols.length + 1)))}>+</button>
            <button type="button" className="btn" onClick={() => setCols(keyLayers(head, meta, model))}>Key layers</button>
          </div>
        </div>
      </div>
      <div className="pg">
        <section className="col">
          <LangTiles langs={langs} lang={code} setLang={(c) => { setLang(c); setWordKey(null); setFocus(null); }} />
          <div className="sep" />
          <h2>Input word</h2>
          <p className="hint">The model is asked to translate this word into English. Its Indonesian translation never appears in the prompt.</p>
          <div className="pickrow">
            <label className="field">Word
              <select value={sel.w} onChange={(e) => setWordKey(e.target.value)}>
                {words.map((w) => <option key={w.w} value={w.w}>{w.w} → {w.i} / {w.e.split("|")[0]}{w.c ? " ✓" : ""}</option>)}
              </select>
            </label>
            <button type="button" className="btn" onClick={() => { setSeed(seed + 1); setWordKey(pick(words, seed).w); }}>Random</button>
          </div>
          <div className="kv">
            <span>Indonesian</span><span className="ind">{sel.i}</span>
            <span>English</span><span className="eng">{eng.slice(0, 3).join(", ")}</span>
            <span>Model's answer</span><span>{sel.c ? "correct" : "wrong"}</span>
            <span>Swap tested</span><span>{sel.p ? "yes" : "no (only correct words)"}</span>
          </div>
        </section>

        <section className="col">
          <h2>{head.model}: “{sel.w}” through {N} layers</h2>
          <p className="hint">Each column is one layer; each node is a plot of every {langs.find((l) => l.code === code)?.name} word at that layer, with “{sel.w}” ringed. Line colour and width show where “{sel.w}” sits: <span className="ind">blue</span> toward Indonesian, <span className="eng">orange</span> toward English. Hover or click a node to enlarge it.</p>
          <div className="net" ref={ref}>
            <div className="stage" style={{ width: stageW, height: H }}>
              <svg width={stageW} height={H} aria-hidden="true">{links}
                {KINDS.map((_, r) => <path key={r} className="link" d={`M${lastX + S},${ry(r) + S / 2} L${lastX + S + 12},${ry(r) + S / 2}`} stroke="var(--rule)" />)}
              </svg>
              <div className="inword" style={{ left: 0, top: inY - 34, width: 104, height: 68 }}>{sel.w}<small>{langs.find((l) => l.code === code)?.name}</small></div>
              {cols.map((l, i) => (
                <div key={l}>
                  <div className={"colhead" + (i === curCol ? " cur" : "")} style={{ left: cx(i) + S / 2, top: 2 }}><b>Layer {l}</b>{tags[l] || " "}</div>
                  {KINDS.map(([k], r) => (
                    <div key={k} className={"neuron" + (l > L ? " dim" : "") + (shown.kind === k && shown.l === l ? " on" : "")}
                         style={{ left: cx(i), top: ry(r), width: S, height: S }} tabIndex={0}
                         onMouseEnter={() => setHover({ kind: k, l })} onMouseLeave={() => setHover(null)}
                         onFocus={() => setHover({ kind: k, l })} onBlur={() => setHover(null)}
                         onClick={() => setFocus({ kind: k, l })} title={`${kindName[k]}, layer ${l}`}>
                      <Node kind={k} words={words} sel={sel} l={l} cond={cond} head={head} size={S} theme={theme} />
                    </div>
                  ))}
                </div>
              ))}
              {KINDS.map(([k, t, s], r) => (
                <div key={k} className="rowlab" style={{ left: lastX + S + 14, top: ry(r) + S / 2 - 16, width: 84, textAlign: "left" }}><b>{t}</b>{s}</div>
              ))}
            </div>
          </div>
        </section>

        <section className="col">
          <h2>Output · {kindName[shown.kind]} at layer {at}</h2>
          <p className="hint">{shown.kind === "ret" ? "Each dot is a word: right = its Indonesian translation is among its nearest candidates, up = its English one is. Lower right is nearer Indonesian." :
            shown.kind === "lens" ? `Probability the output head gives each answer at this layer, from 10⁻⁸ (left, bottom) to 1. The grey corner is where neither is readable.` :
            `One square per correctly translated word (${P.length}). Filled = the answer survives when its state at this layer is swapped for the ${SWAPS.find((s) => s[0] === cond)[1].toLowerCase()} word's.`}</p>
          {shown.kind !== "swap" && <div className="ylab">↑ {shown.kind === "ret" ? "English nearer" : "P(English)"}</div>}
          <div className="big" style={{ width: 290, maxWidth: "100%" }}>
            <Node kind={shown.kind} words={words} sel={sel} l={at} cond={cond} head={head} size={290} big theme={theme} />
          </div>
          {shown.kind !== "swap" && <div className="axis" style={{ width: 290, maxWidth: "100%" }}><span>far</span><span>{shown.kind === "ret" ? "Indonesian nearer →" : "P(Indonesian) →"}</span></div>}
          <div className="kv">
            {shown.kind === "ret" && <>
              <span>Words whose Indonesian is nearest</span><span className="ind">{pct(share((w) => w.ri[at] === 1))}</span>
              <span>Words whose English is nearest</span><span className="eng">{pct(share((w) => w.re[at] === 1))}</span>
              <span>“{sel.w}”: Indonesian / English rank</span><span>#{sel.ri[at]} / #{sel.re[at]}</span>
            </>}
            {shown.kind === "lens" && <>
              <span>Words with P(English) ≥ 1%</span><span className="eng">{pct(share((w) => w.pe[at] >= -200))}</span>
              <span>Words with P(Indonesian) ≥ 1%</span><span className="ind">{pct(share((w) => w.pi[at] >= -200))}</span>
              <span>“{sel.w}”: P(Indonesian) / P(English)</span><span>{(10 ** (sel.pi[at] / 100)).toExponential(0)} / {(10 ** (sel.pe[at] / 100)).toExponential(0)}</span>
            </>}
            {shown.kind === "swap" && (idx < 0 ? <><span>No swap at layer 0</span><span>—</span></> : <>
              {SWAPS.map(([k, t]) => <Fragment key={k}><span>Answer kept, {t.toLowerCase()} swap</span><span className={k === "english" ? "eng" : k === "indonesian" ? "ind" : ""}>{pct(share((w) => w.p[k]?.k[idx] === "1", P))}</span></Fragment>)}
              <span>“{sel.w}”</span><span>{sel.p ? (swapKept(sel, at, cond, head) ? "kept" : "lost") : "not tested"}</span>
            </>)}
          </div>
          {shown.kind === "swap" && at > head.transfer && <p className="hint" style={{ marginTop: 8 }}>After layer {head.transfer} even an unrelated word keeps the answer: the model has already read the word, so these layers say nothing either way.</p>}
          {focus && <button type="button" className="btn" style={{ marginTop: 10 }} onClick={() => setFocus(null)}>Follow the current layer</button>}
        </section>
      </div>
      <Article items={[
        ["The question", "When the model translates a local word into English, does Indonesian show up in its layers before English, even though Indonesian is not in the prompt? And more so for languages closer to Indonesian?",
          "Each column is a snapshot of one layer. Press play to run the forward pass: the counter climbs through the layers and the lines light up as the word moves through them."],
        ["Three ways to look", "Logit lens reads each layer through the model's output head. It works only late: English is readable from layer " + head.decodable + " of " + N + ", so the middle row is grey for most of the network.",
          "Retrieval asks which translation the word's hidden state is nearest to, which works at every layer. The swap test replaces the word's state with its translation's and checks whether the answer survives."],
        ["What we found", "The logit lens never shows Indonesian ahead of English. But early layers put local words nearer their Indonesian translation (retrieval peaks around layer " + peak + "), and in Gemma swapping in the Indonesian state keeps the answer more often than the English one (96.8% vs 87.9%). Qwen2.5-7B shows the early closeness but not the swap advantage.",
          "Closeness to Indonesian predicts accuracy (the tile's % correct) but not these internal signals once spelling is controlled."],
      ]} />
    </>
  );
}

import { useEffect, useState } from "react";
import { useJSON } from "./lib.js";
import RQ1 from "./RQ1.jsx";
import RQ2 from "./RQ2.jsx";
import RQ3 from "./RQ3.jsx";

const MODES = [
  ["rq1", "RQ1 · Inside the layers", "Is Indonesian there before English?"],
  ["rq2", "RQ2 · Mask a word", "Which input words carry the translation?"],
  ["rq3", "RQ3 · Swap a sentiment word", "Does Indonesian fix flipped sentiment?"],
];

export default function App() {
  const [mode, setMode] = useState(() => (location.hash.slice(1) in { rq1: 1, rq2: 1, rq3: 1 } ? location.hash.slice(1) : "rq1"));
  const [lang, setLang] = useState("bug");
  const [meta, err] = useJSON("meta.json");
  const go = (m) => { setMode(m); history.replaceState(null, "", "#" + m); };
  useEffect(() => {
    const f = () => { const h = location.hash.slice(1); if (h in { rq1: 1, rq2: 1, rq3: 1 }) setMode(h); };
    addEventListener("hashchange", f);
    return () => removeEventListener("hashchange", f);
  }, []);
  return (
    <>
      <header className="head">
        <h1>Neighbor Playground - Lost in the Neighbor: Indonesian as a Hidden Pivot in LLM Translation
</h1>
        <p>Tinker with what our models do with words from Indonesia's local languages. Every node, line and number is a recorded result from the Lost in the Neighbor experiments; nothing runs live.</p>
        <nav className="tabs" aria-label="Research question">
          {MODES.map(([k, t, s]) => (
            <button key={k} type="button" aria-pressed={mode === k} onClick={() => go(k)}>{t}<small>{s}</small></button>
          ))}
        </nav>
      </header>
      <main className="wrap">
        {err && <p className="status">Could not load the results: {err}</p>}
        {!meta && !err && <p className="status">Loading results…</p>}
        {meta && mode === "rq1" && <RQ1 meta={meta} lang={lang} setLang={setLang} />}
        {meta && mode === "rq2" && <RQ2 meta={meta} lang={lang} setLang={setLang} />}
        {meta && mode === "rq3" && <RQ3 meta={meta} lang={lang} setLang={setLang} />}
        <p className="foot">CS 6120 final project, Northeastern University. Models run in bfloat16 with greedy decoding and five-shot prompts. RQ1 tests single words from the NusaX lexicons (150 per language); RQ2 masks one word per group in NusaX test sentences against a length- and position-matched control; RQ3 uses 745 sentences with a local-only sentiment word in five languages. Sentence-level chrF++ shown here is illustrative; the paper's statistics are corpus-level with bootstrap intervals.</p>
      </main>
    </>
  );
}

/** Language tiles, closest to Indonesian first, like a playground's dataset picker. */
export function LangTiles({ langs, lang, setLang, enabled, note }) {
  return (
    <>
      <h2>Data</h2>
      <p className="hint">{note ?? "Languages, closest to Indonesian first. The bar is word share with the parallel Indonesian sentence."}</p>
      <div className="tiles" role="group" aria-label="Language">
        {langs.map((l) => (
          <button key={l.code} type="button" className="tile" aria-pressed={l.code === lang}
                  disabled={enabled && !enabled.has(l.code)} onClick={() => setLang(l.code)}>
            <b>{l.name}</b>
            <i style={{ "--w": `${Math.round(l.share / 0.45 * 100)}%` }} />
            <small>{Math.round(100 * l.share)}% shared{l.extra ? <><br />{l.extra}</> : ""}</small>
          </button>
        ))}
      </div>
    </>
  );
}

export function Player({ on, setOn, step, reset, label, value }) {
  return (
    <div className="player">
      <button type="button" className="icon" onClick={reset} aria-label="Reset" title="Reset">↺</button>
      <button type="button" className="play" onClick={() => setOn(!on)} aria-label={on ? "Pause" : "Play"}>{on ? "❚❚" : "▶"}</button>
      <button type="button" className="icon" onClick={step} aria-label="Step" title="Step">⏭</button>
      <div className="counter"><span>{label}</span><b>{value}</b></div>
    </div>
  );
}

export function Seg({ label, value, options, onChange }) {
  return (
    <div className="field">{label}
      <div className="seg" role="group" aria-label={label}>
        {options.map(([k, t]) => (
          <button key={k} type="button" aria-pressed={value === k} onClick={() => onChange(k)}>{t}</button>
        ))}
      </div>
    </div>
  );
}

export function Article({ items }) {
  return (
    <section className="article">
      {items.map(([h, ...ps]) => (
        <div key={h}><h3>{h}</h3>{ps.map((p, i) => <p key={i}>{p}</p>)}</div>
      ))}
    </section>
  );
}

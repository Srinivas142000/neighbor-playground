// One word's path through every layer, from RQ1's records: the layer view RQ2 and RQ3 borrow.
import { useEffect, useRef, useState } from "react";
import { lensLean, retLean } from "./RQ1.jsx";
import { palette, useSize } from "./lib.js";

const ROWS = [["Retrieval", "nearest translation"], ["Logit lens", "readable answer"], ["Swap test", "answer kept?"]];
const LAB = 118, CELL_H = 26, GAP = 6, TOP = 22;

function kept(w, l, cond, head) {
  const i = head.patch_layers.indexOf(l), k = w.p?.[cond]?.k;
  return i < 0 || !k ? null : k[i] === "1";
}

function draw(cv, w, head, width, L) {
  const pal = palette(), dpr = devicePixelRatio || 1, N = head.layers;
  const H = TOP + 3 * CELL_H + 2 * GAP + 4, cw = (width - LAB) / (N + 1);
  cv.width = width * dpr; cv.height = H * dpr; cv.style.width = width + "px"; cv.style.height = H + "px";
  const c = cv.getContext("2d");
  c.scale(dpr, dpr);
  c.clearRect(0, 0, width, H);
  const y = (r) => TOP + r * (CELL_H + GAP);
  const cell = (l, r, colour, a) => { c.globalAlpha = a; c.fillStyle = colour; c.fillRect(LAB + l * cw + 0.5, y(r), Math.max(1, cw - 1), CELL_H); };
  for (let l = 0; l <= N; l++) {
    const dim = l > L ? 0.35 : 1;
    const r0 = retLean(w, l);
    cell(l, 0, r0 >= 0 ? pal.ind : pal.eng, (0.12 + 0.88 * Math.abs(r0)) * dim);
    const readable = w.pi[l] > -500 || w.pe[l] > -500;
    const r1 = lensLean(w, l);
    if (readable) cell(l, 1, r1 >= 0 ? pal.ind : pal.eng, (0.12 + 0.88 * Math.abs(r1)) * dim);
    else cell(l, 1, pal.rule, 0.7 * dim);
    const ki = kept(w, l, "indonesian", head), ke = kept(w, l, "english", head);
    if (ki == null) cell(l, 2, pal.rule, 0.35 * dim);
    else {
      c.globalAlpha = (ki ? 0.95 : 0.25) * dim; c.fillStyle = ki ? pal.ind : pal.rule;
      c.fillRect(LAB + l * cw + 0.5, y(2), Math.max(1, cw - 1), CELL_H / 2 - 1);
      c.globalAlpha = (ke ? 0.95 : 0.25) * dim; c.fillStyle = ke ? pal.eng : pal.rule;
      c.fillRect(LAB + l * cw + 0.5, y(2) + CELL_H / 2, Math.max(1, cw - 1), CELL_H / 2);
    }
  }
  c.globalAlpha = 1;
  // layer ticks and the play cursor
  c.fillStyle = pal.ink; c.font = "12px Inter, sans-serif"; c.textAlign = "center";
  for (const l of [0, 10, 20, 30, N]) c.fillText(String(l), LAB + (l + 0.5) * cw, 13);
  const mark = (l) => {
    c.strokeStyle = pal.ink; c.globalAlpha = 0.55; c.setLineDash([3, 3]);
    c.beginPath(); c.moveTo(LAB + (l + 1) * cw, TOP - 4); c.lineTo(LAB + (l + 1) * cw, H - 2); c.stroke();
    c.setLineDash([]); c.globalAlpha = 1;
  };
  mark(head.transfer);
  if (L <= N) {
    c.strokeStyle = pal.ink; c.lineWidth = 2;
    c.strokeRect(LAB + L * cw - 0.5, TOP - 3, cw + 1, 3 * CELL_H + 2 * GAP + 6);
    c.lineWidth = 1;
  }
}

/** w: an RQ1 word record. L: the layer the play cursor is on. */
export function LayerTrace({ w, head, L, setL, theme }) {
  const [ref, size] = useSize();
  const cv = useRef(null);
  const [hov, setHov] = useState(null);
  const N = head.layers, width = Math.max(420, size.w);
  useEffect(() => { if (cv.current && size.w) draw(cv.current, w, head, width, hov ?? L); }, [w, head, width, L, hov, size.w, theme]);
  const at = hov ?? Math.min(L, N);
  const layerAt = (e) => {
    const x = e.clientX - e.currentTarget.getBoundingClientRect().left;
    const l = Math.floor((x - LAB) / ((width - LAB) / (N + 1)));
    return l >= 0 && l <= N ? l : null;
  };
  const ki = kept(w, at, "indonesian", head), ke = kept(w, at, "english", head);
  const p = (v) => (10 ** (v / 100)).toExponential(0);
  return (
    <div className="trace" ref={ref}>
      <div style={{ position: "relative" }}>
        <canvas ref={cv} role="img" aria-label={`“${w.w}” through ${N} layers`}
                onMouseMove={(e) => setHov(layerAt(e))} onMouseLeave={() => setHov(null)}
                onClick={(e) => { const l = layerAt(e); if (l != null) setL?.(l); }} />
        {ROWS.map(([t, s], r) => (
          <div key={t} className="rowlab" style={{ left: 0, top: TOP + r * (CELL_H + GAP) - 1, width: LAB - 8, textAlign: "left" }}><b>{t}</b>{s}</div>
        ))}
      </div>
      <div className="readout">
        <b>Layer {at}</b>
        <span>Retrieval rank: <span className="ind">Indonesian #{w.ri[at]}</span> · <span className="eng">English #{w.re[at]}</span> of {w.n}</span>
        <span>Logit lens: <span className="ind">P(Indonesian) {p(w.pi[at])}</span> · <span className="eng">P(English) {p(w.pe[at])}</span></span>
        <span>Swap test: {ki == null ? (w.p ? "not run at this layer" : "not run (RQ1 only swaps words the model translated correctly)") :
          <><span className="ind">Indonesian {ki ? "kept" : "lost"}</span> · <span className="eng">English {ke ? "kept" : "lost"}</span></>}</span>
      </div>
      <p className="hint" style={{ margin: "6px 0 0" }}>
        Cells left to right are layers 0–{N}. <span className="ind">Blue</span> = nearer the Indonesian translation, <span className="eng">orange</span> = nearer English; deeper = stronger.
        Grey lens cells: neither answer readable yet. Swap cells: top half Indonesian swap, bottom half English swap, filled when the answer survives.
        Dashed line: after layer {head.transfer} even an unrelated word keeps the answer.
      </p>
    </div>
  );
}

/** Mean retrieval lean over layers 0–8, the same summary links.json uses. */
export const earlyLean = (w) => Array.from({ length: 9 }, (_, l) => retLean(w, l)).reduce((a, b) => a + b, 0) / 9;
export const normWord = (s) => s.toLowerCase().replace(/[^\p{L}\p{N}_']/gu, "");

/** Index RQ1 words by language and normalised spelling. */
export function rq1Index(words) {
  const by = {};
  for (const w of words) (by[w.l] ||= {})[normWord(w.w)] ||= w;
  return by;
}

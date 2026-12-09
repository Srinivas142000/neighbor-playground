// Data loading, colours and small helpers shared by the three modes.
import { useEffect, useRef, useState } from "react";

const cache = new Map();

/** Fetch a JSON file under data/ once, reporting bytes received while it loads. */
export function loadJSON(name, onProgress) {
  if (!cache.has(name)) {
    cache.set(name, (async () => {
      const r = await fetch(`./data/${name}`);
      if (!r.ok) throw new Error(`${name}: HTTP ${r.status}`);
      const reader = r.body.getReader();
      const parts = [];
      let got = 0;
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        parts.push(value);
        got += value.length;
        onProgress?.(got);
      }
      const buf = new Uint8Array(got);
      let o = 0;
      for (const p of parts) { buf.set(p, o); o += p.length; }
      return JSON.parse(new TextDecoder().decode(buf));
    })());
  }
  return cache.get(name);
}

/** Load one file; returns [data, error, kilobytes received]. */
export function useJSON(name) {
  const [state, set] = useState({ data: null, err: null, kb: 0 });
  useEffect(() => {
    let live = true;
    set({ data: null, err: null, kb: 0 });
    loadJSON(name, (b) => live && set((s) => ({ ...s, kb: Math.round(b / 1024) })))
      .then((d) => live && set({ data: d, err: null, kb: 0 }))
      .catch((e) => live && set({ data: null, err: e.message, kb: 0 }));
    return () => { live = false; };
  }, [name]);
  return [state.data, state.err, state.kb];
}

/** Resolved theme colours for canvas drawing (CSS variables can't be used there). */
export function palette() {
  const cs = getComputedStyle(document.documentElement);
  const g = (n) => cs.getPropertyValue(n).trim();
  return { ind: g("--ind-c"), eng: g("--eng-c"), unr: g("--unr-c"), bg: g("--card-c"), ink: g("--ink-c"),
           rule: g("--rule-c"), neg: g("--neg-c"), pos: g("--pos-c"), neu: g("--neu-c") };
}

export function useSize() {
  const ref = useRef(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  useEffect(() => {
    if (!ref.current) return;
    const ro = new ResizeObserver(([e]) => setSize({ w: e.contentRect.width, h: e.contentRect.height }));
    ro.observe(ref.current);
    return () => ro.disconnect();
  }, []);
  return [ref, size];
}

/** A play loop: calls step() every ms milliseconds while on; step returns false to stop. */
export function usePlayer(step, ms) {
  const [on, setOn] = useState(false);
  const stepRef = useRef(step);
  stepRef.current = step;
  useEffect(() => {
    if (!on) return;
    const id = setInterval(() => { if (stepRef.current() === false) setOn(false); }, ms);
    return () => clearInterval(id);
  }, [on, ms]);
  return [on, setOn];
}

export const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
export const pct = (x, d = 0) => `${(100 * x).toFixed(d)}%`;
export const GROUP_NAME = { shared: "shared", near_cognate: "near-cognate", local_only: "local-only", name: "name", number: "number" };
export const reduced = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Normalized edit distance, used to prefer example words spelled unlike their Indonesian translation. */
export function editRatio(a, b) {
  a = a.toLowerCase(); b = b.toLowerCase();
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++)
    for (let j = 1; j <= b.length; j++)
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return d[a.length][b.length] / Math.max(a.length, b.length, 1);
}

/** Seeded pick, so "random" is stable for a given click count. */
export function pick(list, seed) {
  let s = (seed * 16807 + 11) % 2147483647;
  s = (s * 16807) % 2147483647;
  return list[s % list.length];
}

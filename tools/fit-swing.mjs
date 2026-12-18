// Fits swingVol() in js/sim/model.js: the yearly volatility at which a typical (median) random path around a flat trend has a
// worst fall, high to low, of `swing` over the 24 years to 2050. Run: node tools/fit-swing.mjs
import * as M from '../js/sim/model.js';
const flat = Array(25).fill(1), n = 20000, W = M.randomPaths(flat, 1, n, 2026), v1 = M.swingVol(1);
const worst = (v) => {
  const d = W.map((q) => { let hi = 0, dd = 0; for (const x of q) { const y = Math.pow(x, v / v1); if (y > hi) hi = y; dd = Math.max(dd, 1 - y / hi); } return dd; });
  return d.sort((a, b) => a - b)[n / 2];
};
for (const s of [0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.77, 0.85]) {
  let lo = 0, hi = 2; for (let k = 0; k < 30; k++) { const m = (lo + hi) / 2; if (worst(m) < s) lo = m; else hi = m; }
  console.log(`swing ${s}  volatility needed ${hi.toFixed(4)}  swingVol ${M.swingVol(s).toFixed(4)}  its typical worst fall ${(100 * worst(M.swingVol(s))).toFixed(1)}%`);
}

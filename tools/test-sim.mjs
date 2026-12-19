// Checks the simulator's model (js/sim/model.js): against the Bitcoin24 v1.0 workbook (commit 30c97a7), against the
// first version of the simulator, and for the tax, borrowing and STRC additions.
// Run: node tools/test-sim.mjs   (Node 18+, no dependencies)
import * as M from '../js/sim/model.js';
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

let passed = 0, failed = 0;
function report(ok, name, detail) {
  ok ? passed++ : failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}  ${detail}`);
}
// Relative tolerance check.
function near(name, actual, expected, relTol, fmt = v => v.toPrecision(8)) {
  const err = Math.abs(actual / expected - 1);
  report(err <= relTol, name, `actual ${fmt(actual)}  expected ${fmt(expected)}  diff ${(err * 100).toFixed(4)}%  (limit ${relTol < 1e-4 ? (relTol * 100).toExponential(0) : (relTol * 100).toFixed(2)}%)`);
}
// Absolute tolerance check, in percentage points.
function nearPts(name, actual, expected, ptsTol) {
  const d = Math.abs(actual - expected) * 100;
  report(d <= ptsTol, name, `actual ${(actual * 100).toFixed(4)}%  expected ${(expected * 100).toFixed(4)}%  diff ${d.toFixed(4)} pts  (limit ${ptsTol} pts)`);
}
const $M = v => '$' + (v / 1e6).toFixed(4) + 'M';

// ---------- Bitcoin24 anchor: 2024, $65K, default inputs ----------
const cases = M.defaultAssumptions().cases;
const path = k => M.pricePath({ model: 'b24', c: cases[k], startYear: 2024, startPrice: 65000, endYear: 2045 });
const P = { bear: path('bear'), base: path('base'), bull: path('bull') };

console.log('\nBTC price (BTC and Macro sheets)');
near('2026 Base price (BTC!C16)', P.base.price[2026 - 2024], 143812.5, 0.001, v => '$' + v.toFixed(1));
near('2045 Bear price (BTC!L7 / Macro!X21)', P.bear.price2045, 68.13599650629455e12 / 20.968e6, 0.001, $M);
near('2045 Base price (BTC!M6)', P.base.price2045, 13.399566130733223e6, 0.001, $M);
near('2045 Bull price (BTC!N6)', P.bull.price2045, 49.22780964683621e6, 0.001, $M);

console.log('\nWorld assets (Macro sheet)');
nearPts('2045 Base BTC share of world assets (Macro!AG22)', P.base.share2045, 0.07049489533594591, 0.05);
nearPts('2045 Bear BTC share (BTC!L9)', P.bear.share2045, 0.018060080205793895, 0.05);
nearPts('2045 Bull BTC share (BTC!N9)', P.bull.share2045, 0.2179120560110045, 0.05);
near('2045 Base world assets (Macro!X29)', P.base.world2045, 3985.5666327367317e12, 0.001, v => '$' + (v / 1e12).toFixed(2) + 'T');
near('Equity implied return (Macro!X71)', M.impliedReturn('equity'), 0.08910891089108919, 1e-9, v => (v * 100).toFixed(4) + '%');
near('Real estate implied return (Macro!X72)', M.impliedReturn('realEstate'), 0.0490196078431373, 1e-9, v => (v * 100).toFixed(4) + '%');

console.log('\nIndividual sheet, 2045 net assets, Base case, default inputs');
const asm = M.defaultAssumptions();
function individual(i) {
  const st = M.B24_STRATEGIES[i];
  const p = { startYear: 2024, endYear: 2045, stack: 0, assets: 1e6, earnings: 2e5, save: st.save, strategy: st,
    mix: asm.mix, returns: asm.returns, tax: asm.incomeTax, earningsGrowth: asm.earningsGrowth,
    mortgageShare: asm.mortgageShare, mortgageRate: asm.mortgageRate, spend: 0, inflation: 0 };
  return M.simulate(p, P.base.price, Infinity);
}
const expectNet = [null, 19.160762026075282, 107.75238108308346, 158.48442332368464, 213.2258302125592];
const expectBtc = [0, 0.9880531961761272, 7.9044255694090175, 11.803608884838194, 15.914910077368692];
const cells = ['C66', 'C67', 'C68', 'C69', 'C70'];
M.B24_STRATEGIES.forEach((st, i) => {
  const r = individual(i), last = r.rows[r.rows.length - 1];
  if (expectNet[i] != null) near(`${st.name} net assets (Individual!${cells[i]})`, last.net, expectNet[i] * 1e6, 0.005, $M);
  else {
    const cagr = Math.pow(last.net / r.netStart, 1 / 21) - 1;
    nearPts(`Normie net-asset CAGR (Individual!D66), net ${$M(last.net)}`, cagr, 0.10834493777551524, 0.01);
  }
  if (expectBtc[i] > 0) near(`${st.name} BTC held in 2045 (Individual!E${66 + i})`, last.btc, expectBtc[i], 0.005, v => v.toFixed(4) + ' BTC');
});

// ---------- The simulator's anchoring and post-2045 extension ----------
console.log('\nSimulator anchoring (2026) and the post-2045 extension');
const p26 = M.modelPrice(cases.base, 2026);
const app = M.pricePath({ model: 'b24', c: cases.base, startYear: 2026, startPrice: p26, endYear: 2090 });
near('Anchored at 2026 on the model value, 2045 Base price', app.price2045, 13.399566130733223e6, 0.001, $M);
let maxDrift = 0, gMin = Infinity, gMax = -Infinity;
for (let y = 2046; y <= 2090; y++) {
  const i = y - 2026, cap = app.price[i] * M.supply(y), share = cap / (cap + M.worldOther(y));
  maxDrift = Math.max(maxDrift, Math.abs(share - app.share2045));
  const g = app.price[i] / app.price[i - 1] - 1; gMin = Math.min(gMin, g); gMax = Math.max(gMax, g);
}
report(maxDrift < 1e-9, 'BTC share of world assets holds at its 2045 level, 2046-2090', `max drift ${maxDrift.toExponential(2)} (limit 1e-9)`);
report(gMax < 0.12, 'Yearly BTC growth after 2045 stays with world assets', `range ${(gMin * 100).toFixed(2)}% to ${(gMax * 100).toFixed(2)}% (limit < 12%)`);
report(Math.abs(app.price[2046 - 2026] / app.price[2045 - 2026] - 1 - 0.0727) < 0.001, '2046 growth equals world non-BTC growth (about 7.27%)',
  `actual ${((app.price[20] / app.price[19] - 1) * 100).toFixed(3)}%`);

// ---------- Freedom-year logic ----------
console.log('\nFreedom-year sanity');
const Y0 = 2026, YEND = 2090, SMAX = 2075;
function life(o) {
  const st = M.STRATEGIES[o.strat ?? 2], a2 = M.defaultAssumptions();
  const pr = o.model === 'power'
    ? M.pricePath({ model: 'power', mult: o.mult ?? 1, startYear: Y0, endYear: YEND })
    : M.pricePath({ model: 'b24', c: a2.cases[o.case ?? 'base'], startYear: Y0, startPrice: o.price ?? 84000, endYear: YEND });
  const p = { startYear: Y0, endYear: YEND, stack: o.stack ?? 3, assets: o.assets ?? 1e6, earnings: o.earn ?? 2e5,
    save: o.save ?? st.save, strategy: st, mix: a2.mix, returns: a2.returns, tax: a2.incomeTax, earningsGrowth: a2.earningsGrowth,
    mortgageShare: a2.mortgageShare, mortgageRate: a2.mortgageRate, spend: o.spend ?? 2e5, inflation: o.inf ?? 0.07 };
  return { p, pr, r: M.solve(p, pr.price, SMAX) };
}
const yr = s => (s == null ? Infinity : s);
const stacks = [0, 0.1, 0.25, 0.5, 1, 2, 3, 5, 10, 25, 50, 100];
const spends = [30e3, 50e3, 80e3, 120e3, 200e3, 300e3, 500e3, 1e6];
let combos = 0, bad = [];
for (const model of ['b24', 'power']) for (const k of ['bear', 'base', 'bull']) for (let strat = 0; strat < 5; strat++) for (const spend of spends) {
  let prev = Infinity;
  for (const stack of stacks) {
    const s = yr(life({ model, case: k, mult: { bear: .5, base: 1, bull: 1.6 }[k], strat, spend, stack }).r.s); combos++;
    if (s > prev) bad.push(`stack ${stack} ${model}/${k}/${M.STRATEGIES[strat].name}/spend ${spend}: ${s} after ${prev}`);
    prev = s;
  }
}
report(bad.length === 0, 'More stack never makes freedom later', `${combos} cases, ${bad.length} violations${bad.length ? ': ' + bad.slice(0, 3).join('; ') : ''}`);
combos = 0; bad = [];
for (const model of ['b24', 'power']) for (const k of ['bear', 'base', 'bull']) for (let strat = 0; strat < 5; strat++) for (const stack of stacks) {
  let prev = -Infinity;
  for (const spend of spends) {
    const s = yr(life({ model, case: k, mult: { bear: .5, base: 1, bull: 1.6 }[k], strat, spend, stack }).r.s); combos++;
    if (s < prev) bad.push(`spend ${spend} ${model}/${k}/${M.STRATEGIES[strat].name}/stack ${stack}: ${s} before ${prev}`);
    prev = s;
  }
}
report(bad.length === 0, 'Higher cost never makes freedom earlier', `${combos} cases, ${bad.length} violations${bad.length ? ': ' + bad.slice(0, 3).join('; ') : ''}`);
combos = 0; bad = [];
for (let strat = 0; strat < 5; strat++) for (const stack of stacks) for (const spend of spends) {
  const [sb, sm, su] = ['bear', 'base', 'bull'].map(k => yr(life({ case: k, strat, stack, spend }).r.s)); combos++;
  if (!(su <= sm && sm <= sb)) bad.push(`${M.STRATEGIES[strat].name}/stack ${stack}/spend ${spend}: bear ${sb} base ${sm} bull ${su}`);
}
report(bad.length === 0, 'Bull never later than Base, Base never later than Bear', `${combos} cases, ${bad.length} violations${bad.length ? ': ' + bad.slice(0, 3).join('; ') : ''}`);

const rich = life({ stack: 100, spend: 30e3 }).r.s;
report(rich === 2026, '100 BTC and a $30K life: free now', `freedom year ${rich}`);
const broke = life({ stack: 0, assets: 0, earn: 0, spend: 1e6 }).r.s;
report(broke === null, 'Nothing owned, nothing earned, $1M life: not yet', `freedom year ${broke}`);
const d = life({}), s = d.r.s;
const after = d.r.rows.filter(x => x.y >= s);
report(s != null && after.every(x => x.net > 0) && !M.simulate(d.p, d.pr.price, s - 1).ok,
  'Default-like case: solvent from the freedom year to 2090, and one year earlier fails',
  `freedom ${s}; min net worth after it ${'$' + Math.round(Math.min(...after.map(x => x.net))).toLocaleString('en-US')}; year ${s - 1} ok=${M.simulate(d.p, d.pr.price, s - 1).ok}`);


// ---------- The first version, for regression (only when its draft is present) ----------
const v1file = join(dirname(fileURLToPath(import.meta.url)), '../simulator/index.html');
if (existsSync(v1file)) {
  console.log('\nSame answers as the first version when there is no tax and costs are met by selling');
  const html = readFileSync(v1file, 'utf8');
  const a = html.indexOf('/* MODEL:BEGIN */'), b = html.indexOf('/* MODEL:END */');
  const V1 = new Function(html.slice(a, b) + '\nreturn SovModel;')();
  let n = 0, diff = [];
  for (const k of ['bear', 'base', 'bull']) for (let strat = 0; strat < 4; strat++) for (const stack of [0, 0.5, 3, 25]) for (const spend of [5e4, 2e5, 8e5]) {
    const L = life({ case: k, strat, stack, spend }), r1 = V1.solve(L.p, L.pr.price, SMAX); n++;
    const a1 = L.r.rows[L.r.rows.length - 1].net, b1 = r1.rows[r1.rows.length - 1].net;
    if (L.r.s !== r1.s || Math.abs(a1 - b1) > Math.abs(b1) * 1e-12 + 1e-6) diff.push(`${k}/${strat}/${stack}/${spend}: ${L.r.s} vs ${r1.s}`);
  }
  report(diff.length === 0, 'Freedom year and 2090 net worth match the first version', `${n} cases, ${diff.length} differ${diff.length ? ': ' + diff.slice(0, 3).join('; ') : ''}`);
}

// ---------- Taxes ----------
console.log('\nTaxes on selling bitcoin');
const withOpts = (o, extra) => { const L = life(o); Object.assign(L.p, extra); return { p: L.p, pr: L.pr, r: M.solve(L.p, L.pr.price, SMAX) }; };
{
  let n = 0, bad = [];
  for (const k of ['bear', 'base', 'bull']) for (const stack of [0.5, 3, 25]) for (const spend of [8e4, 2e5, 5e5]) for (const cgt of [0.1, 0.25, 0.5]) {
    const a = yr(withOpts({ case: k, stack, spend }, { basis: 20000, cgt: 0 }).r.s), b = yr(withOpts({ case: k, stack, spend }, { basis: 20000, cgt }).r.s); n++;
    if (b < a) bad.push(`${k}/${stack}/${spend}/${cgt}: ${b} before ${a}`);
  }
  report(bad.length === 0, 'Tax never makes freedom earlier', `${n} cases, ${bad.length} violations${bad.length ? ': ' + bad.slice(0, 3).join('; ') : ''}`);
  const a = withOpts({ stack: 3, spend: 2e5 }, { basis: 1e12, cgt: 0.5 }), b = withOpts({ stack: 3, spend: 2e5 }, { basis: 1e12, cgt: 0 });
  report(a.r.s === b.r.s && a.r.taxPaid === 0, 'No gain, no tax: a cost above every price changes nothing', `freedom ${a.r.s} vs ${b.r.s}, tax ${a.r.taxPaid}`);
  // One sale, checked by hand: all gain (cost 0), 25% tax. Raising $75K after tax needs $100K of bitcoin.
  const one = withOpts({ stack: 10, assets: 0, earn: 0, spend: 75000, inf: 0 }, { basis: 0, cgt: 0.25 });
  const r0 = M.simulate(one.p, one.pr.price, 2026).rows[0];
  near('Selling with no cost basis at 25% tax: coins sold for a $75K year', r0.sold * r0.price, 100000, 1e-9, v => '$' + v.toFixed(2));
  near('The same sale gives up $25K of bitcoin to tax', r0.taxBtc * r0.price, 25000, 1e-9, v => '$' + v.toFixed(2));
}

// ---------- Borrowing against bitcoin ----------
console.log('\nBorrowing against bitcoin');
{
  const B = (maxLtv, rate = 0.1) => ({ path: 'borrow', basis: 20000, cgt: 0.25, borrow: { rate, maxLtv, liqLtv: 0.8 } });
  const a = withOpts({ stack: 3, spend: 2e5 }, B(0)), b = withOpts({ stack: 3, spend: 2e5 }, { basis: 20000, cgt: 0.25 });
  report(a.r.s === b.r.s && Math.abs(a.r.rows[64].net - b.r.rows[64].net) < 1e-3, 'A borrowing cap of 0% is the same as selling', `freedom ${a.r.s} vs ${b.r.s}`);
  let n = 0, over = 0;
  for (const k of ['bear', 'base', 'bull']) for (const cap of [0.1, 0.25, 0.4]) for (const rate of [0.05, 0.12, 0.2]) {
    const L = withOpts({ case: k, stack: 5, spend: 3e5 }, B(cap, rate));
    for (const row of L.r.rows) { n++; if (row.loan > cap * row.btc * row.price * (1 + 1e-9) + 1e-6) over++; }
  }
  report(over === 0, 'The loan never ends a year above its cap', `${n} years checked, ${over} over the cap`);
  const c = withOpts({ stack: 5, spend: 2e5 }, B(0.3));
  report(c.r.crashMargin > 0 && c.r.crashMargin <= 1 && Math.abs(c.r.crashMargin - (1 - c.r.peakLtv / 0.8)) < 1e-12,
    'Crash margin = 1 - peak loan-to-value / liquidation level', `peak LTV ${(c.r.peakLtv * 100).toFixed(1)}%, margin ${(c.r.crashMargin * 100).toFixed(1)}%`);
  // The lender liquidates at liqLtv, so a free run's loan never reaches it, even with the cap set at or above it.
  let runs = 0, bad = 0, capped = 0;
  for (const k of ['bear', 'base', 'bull']) for (const [cap, liq] of [[0.6, 0.4], [0.5, 0.5], [0.3, 0.8], [0.45, 0.4]]) for (const spend of [1e5, 2e5, 4e5]) for (const rate of [0.05, 0.2]) {
    const L = withOpts({ case: k, stack: 5, spend }, { path: 'borrow', basis: 20000, cgt: 0.25, borrow: { rate, maxLtv: cap, liqLtv: liq } });
    if (L.r.s == null) continue;
    runs++;
    if (L.r.peakLtv >= liq) bad++;
    if (cap >= liq && L.r.s !== withOpts({ case: k, stack: 5, spend }, { path: 'borrow', basis: 20000, cgt: 0.25, borrow: { rate, maxLtv: cap, liqLtv: 1 } }).r.s) capped++;
  }
  report(bad === 0 && capped > 0, 'A free run\'s loan never reaches the liquidation level', `${runs} free runs, ${bad} reach it; a cap at or above it delays freedom in ${capped} runs`);
}

// ---------- STRC ----------
console.log('\nSwapping bitcoin for STRC');
{
  const S = (share, rate = 0.12, roc = true) => ({ path: 'strc', basis: 20000, cgt: 0.25, strc: { share, rate, roc } });
  const a = withOpts({ stack: 3, spend: 2e5 }, S(0)), b = withOpts({ stack: 3, spend: 2e5 }, { basis: 20000, cgt: 0.25 });
  report(a.r.s === b.r.s, 'Swapping 0% for STRC is the same as selling', `freedom ${a.r.s} vs ${b.r.s}`);
  // By hand: 10 BTC, cost 0, 25% tax; swap half in 2026 at the 2026 price; 12% dividend, returned capital first.
  const L = withOpts({ stack: 10, assets: 0, earn: 0, spend: 0, inf: 0 }, S(0.5, 0.12, true));
  const r = M.simulate(L.p, L.pr.price, 2026), y0 = r.rows[0], px = L.pr.price[0];
  const swapTax = 5 * (px - 20000) * 0.25, strc0 = 5 * px - swapTax;
  near('The swap: half the stack, less 25% tax on the gain over a $20K cost, buys STRC', y0.strc, strc0, 1e-12, v => '$' + v.toFixed(0));
  const taxUntil = r.rows.findIndex(x => x.taxPaid > swapTax + 1e-6);
  report(taxUntil === Math.floor(1 / 0.12), 'Dividends are tax-free until they have returned the cost (the 9th dividend at 12%)', `first taxed year index ${taxUntil}`);
  const noRoc = withOpts({ stack: 10, assets: 0, earn: 0, spend: 0, inf: 0 }, S(0.5, 0.12, false));
  const r2 = M.simulate(noRoc.p, noRoc.pr.price, 2026);
  near('Without return of capital, dividends are taxed as income from year one', r2.rows[0].taxPaid - swapTax, strc0 * 0.12 * noRoc.p.tax, 1e-9, v => '$' + v.toFixed(0));
  // All the bitcoin swapped, no dividend, no gain: costs of $10K a year come from selling STRC at $100.
  const all = withOpts({ stack: 10, assets: 0, earn: 0, spend: 10000, inf: 0 }, { path: 'strc', basis: 1e12, cgt: 0.25, strc: { share: 1, rate: 0, roc: true } });
  const ra = M.simulate(all.p, all.pr.price, 2026), last = ra.rows[ra.rows.length - 1];
  near('With all bitcoin swapped and no dividend, STRC is sold at $100 to pay costs', last.strc, 10 * all.pr.price[0] - 65 * 10000, 1e-9, v => '$' + v.toFixed(0));
  report(ra.ok, 'That run stays solvent through 2090', `ok ${ra.ok}`);
}

// ---------- Rates ease after 2045 (the simulator's own long-run rule) ----------
console.log('\nRates ease after 2045');
{
  const E = M.defaultAssumptions().ease;
  report(E.after === 2045 && E.floor === 0.02 && E.halfLife === 5, 'Default: after 2045, toward 2% (Bitcoin24\'s CPI), gap halves every 5 years', JSON.stringify(E));
  report(M.eased(0.07, 2045, E) === 0.07 && M.eased(0.01, 2080, E) === 0.01, 'Unchanged through 2045, and a rate at or below 2% is never raised', `${M.eased(0.07, 2045, E)}, ${M.eased(0.01, 2080, E)}`);
  near('Five years on, the gap above 2% has halved: 7% becomes 4.5%', M.eased(0.07, 2050, E), 0.045, 1e-12);
  // Costs: your rate through 2045, then easing.
  const L = life({ stack: 3, spend: 2e5, inf: 0.07 }); L.p.ease = E;
  const r = M.simulate(L.p, L.pr.price, 2030), rows = r.rows, g = (y) => rows[y - Y0].spend / rows[y - Y0 - 1].spend - 1;
  near('Costs grow 7% in 2045', g(2045), 0.07, 1e-9);
  near('Costs grow at the eased rate in 2046', g(2046), M.eased(0.07, 2046, E), 1e-9);
  report(g(2090) < 0.021 && g(2090) > 0.02, 'By 2090 costs grow just over 2% a year', `${(g(2090) * 100).toFixed(2)}%`);
  // Bitcoin: Bitcoin24 through 2045, then easing; the 2045 price is untouched.
  const c = M.defaultAssumptions().cases.base;
  const a0 = M.pricePath({ model: 'b24', c, startYear: Y0, startPrice: 84000, endYear: YEND });
  const a1 = M.pricePath({ model: 'b24', c, startYear: Y0, startPrice: 84000, endYear: YEND, ease: E });
  report(a1.price2045 === a0.price2045, 'Easing leaves every price through 2045 as Bitcoin24 has it', `${a1.price2045.toFixed(0)} vs ${a0.price2045.toFixed(0)}`);
  const gp = (pp, y) => pp.price[y - Y0] / pp.price[y - Y0 - 1] - 1;
  report(gp(a1, 2090) < 0.021 && gp(a1, 2090) >= 0.02, 'By 2090 bitcoin grows just over 2% a year', `${(gp(a1, 2090) * 100).toFixed(2)}%`);
  let most = 0;
  for (const k of ['bear', 'base', 'bull']) most = Math.max(most, M.pricePath({ model: 'b24', c: M.defaultAssumptions().cases[k], startYear: Y0, startPrice: 84000, endYear: YEND, ease: E }).price[YEND - Y0]);
  for (const m of [0.5, 1, 1.6]) most = Math.max(most, M.pricePath({ model: 'power', mult: m, startYear: Y0, endYear: YEND, ease: E }).price[YEND - Y0]);
  report(most < 1e8, 'No case reaches $100M a coin by 2090', `highest $${(most / 1e6).toFixed(1)}M`);
  report(a1.price[YEND - Y0] < a0.price[YEND - Y0] / 3, 'The base-case 2090 price falls to under a third of the uneased one', `$${(a1.price[YEND - Y0] / 1e6).toFixed(1)}M vs $${(a0.price[YEND - Y0] / 1e6).toFixed(1)}M`);
  const p1 = M.pricePath({ model: 'power', mult: 1, startYear: Y0, endYear: YEND, ease: E }), p0 = M.pricePath({ model: 'power', mult: 1, startYear: Y0, endYear: YEND });
  report(p1.price2045 === p0.price2045 && gp(p1, 2090) < 0.021, 'The power law also eases after 2045', `2090: $${(p1.price[YEND - Y0] / 1e6).toFixed(0)}M vs $${(p0.price[YEND - Y0] / 1e6).toFixed(0)}M uneased`);
}

// ---------- Working years pay their own costs (the simulator's own rule) ----------
console.log('\nWhile you work, your pay covers your costs; any gap comes from savings, then assets');
{
  const W = (o, extra = {}) => { const L = life(o); Object.assign(L.p, { workGap: true }, extra); return { p: L.p, pr: L.pr, r: M.solve(L.p, L.pr.price, SMAX) }; };
  let n = 0, bad = [];
  for (const k of ['bear', 'base', 'bull']) for (const stack of [0, 3, 30, 100]) for (const spend of [5e4, 2e5, 5e5]) {
    const r = W({ case: k, stack, earn: 0, save: 0, spend }).r; n++;
    if (r.s != null && r.s !== Y0) bad.push(`${k}/${stack}/${spend}: ${r.s}`);
  }
  report(bad.length === 0, 'With no pay, the freedom year is now or never', `${n} cases${bad.length ? ': ' + bad.join('; ') : ''}`);
  bad = []; n = 0;
  for (const k of ['bear', 'base', 'bull']) for (const spend of [1e5, 2e5, 4e5]) {
    let prev = Infinity; // the freedom year with less pay
    for (const earn of [0, 5e4, 1e5, 2e5, 4e5, 8e5]) { const s = yr(W({ case: k, stack: 3, earn, spend }).r.s); n++; if (s > prev) bad.push(`${k}/${spend}/${earn}`); prev = s; }
  }
  report(bad.length === 0, 'More pay never makes freedom later', `${n} cases, ${bad.length} violations${bad.length ? ': ' + bad.slice(0, 3).join('; ') : ''}`);
  const same = W({ stack: 0.5, assets: 2e5, earn: 3e5, save: 0.25, spend: 1.2e5, inf: 0.05 }), old = life({ stack: 0.5, assets: 2e5, earn: 3e5, save: 0.25, spend: 1.2e5, inf: 0.05 });
  report(same.r.s === old.r.s && Math.abs(same.r.rows[64].net - old.r.rows[64].net) < 1e-6 * Math.abs(old.r.rows[64].net),
    'When your pay always covers your costs, nothing changes', `freedom ${same.r.s} vs ${old.r.s}`);
  report(same.r.s > Y0, '(that case is not free at once)', `freedom ${same.r.s}`);
  const gap = W({ stack: 3, assets: 1e6, earn: 1e5, save: 0, spend: 1.5e5, inf: 0 }), r0 = M.simulate(gap.p, gap.pr.price, 2040).rows[0], base0 = M.simulate(life({ stack: 3, assets: 1e6, earn: 1e5, save: 0, spend: 1.5e5, inf: 0 }).p, gap.pr.price, 2040).rows[0];
  near('A $50K gap in a working year comes out of shares, bonds and cash', (base0.eq + base0.bd + base0.cu) - (r0.eq + r0.bd + r0.cu), 5e4, 1e-9, (v) => '$' + v.toFixed(0));
  const never = W({ stack: 1, earn: 0, save: 0, spend: 3e5 });
  const stopNow = M.simulate(never.p, never.pr.price, Y0);
  report(never.r.s == null && stopNow.failYear > Y0 && stopNow.failYear <= YEND, 'Never free: the model reports the year the money would run out', `runs out in ${stopNow.failYear}`);
}

// ---------- Four-year cycles (the simulator's own volatility) ----------
console.log('\nFour-year cycles');
{
  const c = M.defaultAssumptions().cases.base, E = M.defaultAssumptions().ease, Y0 = 2026, YEND = 2050;
  const mk = (cycle) => M.pricePath({ model: 'b24', c, startYear: Y0, startPrice: 45000, endYear: YEND, ease: E, cycle });
  const flat = mk(undefined), zero = mk({ depth: 0 }), cy = mk({ depth: 0.75 });
  const px = (y) => cy.price[y - Y0], rel = (y) => cy.price[y - Y0] / flat.price[y - Y0];
  report(zero.price.every((v, i) => v === flat.price[i]), 'A 0% cycle leaves every price as it was', '');
  near('The highs fall in bitcoin\'s own high years (2025 + 4): from 2029 the price falls 75% in 2030', 1 - px(2030) / px(2029), 0.75, 1e-9);
  near('Each fall is 15% smaller than the one before: 2033 to 2034 falls 63.75%', 1 - px(2034) / px(2033), 0.6375, 1e-9);
  report([2026, 2027, 2028, 2031, 2032].every((y) => rel(y) === 1), 'Between cycles bitcoin is on its path, and today is today\'s price', `${rel(2026)}, ${rel(2031)}`);
  near('By the fifth cycle (2045 to 2046) the fall is 0.75 x 0.85^4', 1 - px(2046) / px(2045), 0.75 * Math.pow(0.85, 4), 1e-9);
  near('The high sits as far above the path as the low sits below it', rel(2029) * rel(2030), 1, 1e-9);
  // A loan near its cap in a deep cycle gets liquidated; a small one lives.
  // Borrowing from now against a stack, with no pay; stack, costs, cap, loan rate and crash depth vary.
  const A = M.defaultAssumptions();
  const B = ({ stack = 5, spend = 1e5, cap = 0.6, rate = 0.1, depth = 0, k = 'base' }) => {
    const L = life({ stack, assets: 0, earn: 0, save: 0, spend, inf: 0.03 });
    Object.assign(L.p, { path: 'borrow', basis: 20000, cgt: 0.25, borrow: { rate, maxLtv: cap, liqLtv: 0.8 }, ease: E, workGap: true });
    const pp = M.pricePath({ model: 'b24', c: A.cases[k], startYear: Y0, startPrice: 84000, endYear: YEND, ease: E, cycle: { depth } });
    return M.simulate(L.p, pp.price, Y0);
  };
  const big = B({ stack: 10, spend: 2.5e5, depth: 0.8 }), calm = B({ stack: 10, spend: 2.5e5, depth: 0 }), small = B({ stack: 10, spend: 2.5e5, cap: 0.1, depth: 0.8 });
  report(big.failReason === 'liquidated', 'A loan at a 60% cap in an 80% crash is liquidated', `${big.failReason} in ${big.failYear}`);
  report(!calm.failYear || calm.failYear > big.failYear + 4, 'The same loan with no crash lasts years longer', `${big.failYear} with the crash, ${calm.failYear || 'never'} without`);
  report(small.failReason !== 'liquidated', 'A loan held to a 10% cap survives the 80% crash', `${small.failReason || 'lasts to 2050'}`);
  const f0 = B({ stack: 20, spend: 2e5, cap: 0.3, depth: 0, k: 'bear' }), f1 = B({ stack: 20, spend: 2e5, cap: 0.3, depth: 0.5, k: 'bear' });
  report(f1.failYear < f0.failYear, 'In the Bear case, 50% crashes make a borrower run out sooner',
    `runs out ${f1.failYear} vs ${f0.failYear}; forced sales ${f1.forced.toFixed(2)} vs ${f0.forced.toFixed(2)} BTC`);
}

// ---------- Bitcoin can lose, and every model starts from today's price ----------
console.log('\nLosing cases and the real starting price');
const Q = (o) => { // the page's default person, with every rule the page switches on
  const A = M.defaultAssumptions(), st = M.STRATEGIES[o.i ?? 0];
  return { startYear: 2026, endYear: 2050, stack: 3, assets: 1e6, earnings: 1.5e5, save: st.save, strcSave: st.strc || 0, strategy: st, mix: A.mix, returns: A.returns,
    tax: A.incomeTax, earningsGrowth: A.earningsGrowth, mortgageShare: A.mortgageShare, mortgageRate: A.mortgageRate, spend: 1.1e5, inflation: 0.07, basis: 30000, cgt: 0.25,
    eqGain: A.eqGain, strcStress: true, path: 'sell', borrow: { rate: 0.1, rateEnd: 0.05, rateYear: 2050, maxLtv: 0.15, liqLtv: 0.8 },
    strc: { share: 0.3, rate: 0.12, rateEnd: 0.05, rateYear: 2050, roc: true }, ease: A.ease, workGap: true, ...o };
};
const trendOf = (o) => M.pricePath({ startYear: 2026, startPrice: 45000, endYear: 2050, ease: M.defaultAssumptions().ease, ...o }).trend;
{
  const br = trendOf({ model: 'b24', losing: M.LOSING.broken }), fl = trendOf({ model: 'power', losing: M.LOSING.flat });
  near('Broken: 90% gone by 2028', br[2], 4500, 1e-9, (v) => '$' + v.toFixed(0));
  report(br[24] === br[2], 'and it never comes back', '');
  report(fl.every((v) => v === 45000), 'Flat: today\'s price for good, in either price model', '');
  for (const endGap of [(g) => g / 2, null, () => 1]) report(trendOf({ model: 'power', endGap })[0] === 45000, 'The power law starts from today\'s price', '');
  near('Its Bull closes the gap to the trend by 2035', trendOf({ model: 'power', endGap: () => 1 })[9], M.powerLaw(2035), 1e-9);
  near('Its Bear doubles the gap by 2035', trendOf({ model: 'power', endGap: (g) => g / 2 })[9] / trendOf({ model: 'power', endGap: null })[9], 0.5, 1e-9);
}

// ---------- Tax on the move into bitcoin, and on shares sold later ----------
console.log('\nTax when shares are sold');
{
  const p = Q({ i: 2 }), flat = Array(25).fill(45000), w = M.simulate(p, flat, Infinity);
  // BTC Maxi moves 80% of $300K shares, $150K bonds and $50K cash. 30% of the shares' value is gain, taxed at 25%.
  const tax = 0.8 * 3e5 * 0.3 * 0.25;
  near('BTC Maxi pays tax on the shares it sells today', w.rows[0].taxPaid, tax, 1e-9, (v) => '$' + v.toFixed(0));
  near('and buys bitcoin with what is left', (w.rows[0].btc - 3) * 45000, 0.8 * 5e5 - tax, 1e-9, (v) => '$' + v.toFixed(0));
  near('Normie pays none today', M.simulate(Q({ i: 0 }), flat, Infinity).rows[0].taxPaid + 1, 1, 1e-12);
  const a = M.simulate(Q({ i: 0, stack: 0 }), flat, 2040).rows[14], b = M.simulate(Q({ i: 0, stack: 0, eqGain: undefined }), flat, 2040).rows[14];
  report(a.taxPaid > 0 && a.eq < b.eq, 'Normie pays tax on shares sold to live on, like everyone else', `$${Math.round(a.taxPaid)}`);
}

// ---------- STRC falls with bitcoin ----------
console.log('\nSTRC under stress');
{
  const one = (px) => M.simulate(Q({ i: 4, earnings: 0, save: 0, spend: 0, mortgageShare: 0 }), px, Infinity).rows;
  const half = one([100000, 50000, 100000, 100000].concat(Array(21).fill(100000))), calm = one(Array(25).fill(100000));
  near('Bitcoin halves: each share trades at $75', (half[1].strc) / (calm[1].strc), 0.75 * (1 + 0.1171 / 0.75) / 1.1171, 0.01);
  report(half[2].strc > half[1].strc * 1.2, 'and comes back with bitcoin', '');
  const gone = one([45000, 10000].concat(Array(23).fill(10000)));
  report(gone[1].income === 0 && gone[1].strc < calm[1].strc * 0.45, 'Below $24,400 the dividend stops and STRC is worth its share of the bitcoin', `income ${gone[1].income}`);
}

// ---------- Many paths ----------
console.log('\nMany price paths');
{
  const t = trendOf({ model: 'b24', c: M.defaultAssumptions().cases.base }), paths = M.randomPaths(t, 0.77, 400, 2026);
  const mid = (y) => paths.map((q) => q[y - 2026]).sort((a, b) => a - b)[200];
  near('The middle of the paths is the smooth path', mid(2040), t[14], 0.03);
  report(paths.every((q) => q[0] === 45000), 'Every path starts at today\'s price', '');
  report(M.randomPaths(t, 0, 4, 2026).every((q) => q.every((v, i) => v === t[i])), 'With no swings, every path is the smooth one', '');
  let bad = 0;
  for (const i of [0, 2, 3, 4]) for (const path of ['sell', 'borrow', 'strc']) { // the search against trying every year by hand
    const p = Q({ i, path }), o = M.odds(p, paths, 2049), ok = (y) => paths.filter((q) => M.simulate(p, q, y).ok).length / 400;
    const first = (x) => { for (let y = 2026; y <= 2049; y++) if (ok(y) >= x) return y; return null; };
    if (o.half !== first(0.5) || Math.abs((o.nine ?? 2050) - (first(0.9) ?? 2050)) > 1) bad++;
  }
  report(bad === 0, 'The two years match trying every year in every path', `${bad} of 12 differ`);
  const p = Q({ i: 2 }), o = M.odds(p, paths, 2049), l = M.lasts(p, paths, o.nine);
  report(o.nine >= o.half && l.middle >= l.bad, 'Nine in ten is never sooner than half', `${o.half}, ${o.nine}`);
  const g = M.growthToBeat(Q({ i: 2 }), Q({ i: 0 }), 45000, 2045);
  const steady = (r) => Array.from({ length: 25 }, (_, k) => 45000 * Math.pow(1 + r, k)), after = (i, r) => { const z = M.simulate(Q({ i }), steady(r), Infinity).rows[19]; return z.net - z.owed; };
  report(g > 0.05 && g < 0.15 && after(2, g + 0.01) > after(0, g + 0.01) && after(2, g - 0.01) < after(0, g - 0.01), 'BTC Maxi beats Normie only above this growth, after tax', `${(g * 100).toFixed(1)}% a year`);
  const broken = trendOf({ model: 'b24', losing: M.LOSING.broken });
  const loser = M.simulate(Q({ i: 2 }), broken, Infinity).rows[10].net, calm = M.simulate(Q({ i: 0 }), broken, Infinity).rows[10].net;
  report(loser < calm, 'In Broken, BTC Maxi ends poorer than Normie', `$${Math.round(loser)} vs $${Math.round(calm)}`);

  // Symmetric equity volatility: Normie is no longer artificially risk-free when swings > 0, while median matches smooth trend
  const normPure = Q({ i: 0, stack: 0, save: 0 }), normSmooth = M.simulate(normPure, t, Infinity).rows[19].net;
  const normMed = M.netPercentilesAt(normPure, paths, Infinity, 19);
  near('Median equity path matches Bitcoin24 smooth equity trend', normMed.p50, normSmooth, 0.02);
  report(normMed.p10 < normMed.p50 * 0.78 && normMed.p90 > normMed.p50 * 1.22, 'Normie faces realistic equity dispersion across paths',
    `p10 $${(normMed.p10/1e6).toFixed(2)}M, p50 $${(normMed.p50/1e6).toFixed(2)}M, p90 $${(normMed.p90/1e6).toFixed(2)}M`);
  const normBrokenPaths = M.randomPaths(broken, 0.77, 400, 2026), normBrokenOdds = M.odds(Q({ i: 0 }), normBrokenPaths, 2049);
  report(normBrokenOdds.nine > normBrokenOdds.half, 'Normie 9-in-10 year requires sequence-of-returns buffer over median',
    `half ${normBrokenOdds.half}, nine ${normBrokenOdds.nine}`);
  const zeroPaths = M.randomPaths(t, 0, 4, 2026);
  report(zeroPaths.every((q) => !q.eq), 'At 0% swings, equity volatility is also 0%', '');

  // Fast engine parity against full row-by-row simulate()
  let fastMismatches = 0;
  for (const i of [0, 1, 2, 3, 4]) for (const path of ['sell', 'borrow', 'strc']) {
    const pTest = Q({ i, path });
    for (let k = 0; k < 20; k++) {
      const sTest = 2026 + (k % 20);
      const full = M.simulate(pTest, paths[k], sTest, false), lite = M.simulate(pTest, paths[k], sTest, true);
      if (full.ok !== lite.ok || full.failYear !== lite.failYear) fastMismatches++;
    }
  }
  report(fastMismatches === 0, 'Zero-allocation simFast matches full simulate() across 300 runs', `${fastMismatches} mismatches`);
}

// ---------- Bitcoin-backed credit gets cheaper as bitcoin matures ----------
console.log('\nLoan and STRC rates move toward the mortgage rate');
{
  near('A 10% loan rate is 10% today', M.toward(0.10, 0.05, 2050, 2026, 2026), 0.10, 1e-12);
  near('Halfway to 2050 (2038) it is 7.5%', M.toward(0.10, 0.05, 2050, 2038, 2026), 0.075, 1e-12);
  near('In 2050 it is the 5% mortgage rate, and it stays there', M.toward(0.10, 0.05, 2050, 2060, 2026), 0.05, 1e-12);
  report(M.toward(0.10, null, 2050, 2040, 2026) === 0.10, 'Without an end rate, the rate stays as given', '');
  // In a borrow run the loan grows at the year's rate: check a year with no new borrowing and no sales.
  const L = life({ stack: 100, assets: 0, earn: 0, save: 0, spend: 1e5, inf: 0, strat: 0 });
  Object.assign(L.p, { endYear: 2050, path: 'borrow', basis: 20000, cgt: 0.25, borrow: { rate: 0.10, rateEnd: 0.05, rateYear: 2050, maxLtv: 0.3, liqLtv: 0.8 }, workGap: true });
  const pr = M.pricePath({ model: 'b24', c: M.defaultAssumptions().cases.base, startYear: Y0, startPrice: 84000, endYear: 2050 });
  const rr = M.simulate(L.p, pr.price, Y0).rows, y = 2038, q = rr[y - Y0], q0 = rr[y - Y0 - 1];
  near('The loan grows at 7.5% in 2038, plus that year\'s new borrowing', q.loan - q0.loan * 1.075, 1e5, 1e-6, (v) => '$' + v.toFixed(0));
  // STRC: the dividend follows the same line.
  const S = life({ stack: 10, assets: 0, earn: 0, save: 0, spend: 0, inf: 0 });
  Object.assign(S.p, { endYear: 2050, path: 'strc', basis: 1e12, cgt: 0, strc: { share: 1, rate: 0.12, rateEnd: 0.05, rateYear: 2050, roc: true } });
  const sp = M.pricePath({ model: 'b24', c: M.defaultAssumptions().cases.base, startYear: Y0, startPrice: 84000, endYear: 2050 });
  const sr = M.simulate(S.p, sp.price, Y0).rows;
  near('STRC pays 12% in 2026', sr[0].income / sr[0].strc, 0.12, 1e-9);
  near('and 8.5% in 2038', sr[12].income / sr[12].strc, 0.085, 1e-9);
}

// ---------- STRC as savings, and Double Dipper (the simulator's own) ----------
console.log('\nSaving in STRC, and Double Dipper');
{
  const A = M.defaultAssumptions(), c = A.cases.base;
  const pr = M.pricePath({ model: 'b24', c, startYear: Y0, startPrice: 84000, endYear: 2050 });
  const P = (o) => ({ startYear: Y0, endYear: 2050, stack: 0, assets: 1e6, earnings: 2e5, save: 0.25, mix: A.mix, returns: A.returns, tax: A.incomeTax,
    earningsGrowth: A.earningsGrowth, mortgageShare: A.mortgageShare, mortgageRate: A.mortgageRate, spend: 1e5, inflation: 0.03, basis: 30000, cgt: 0.25,
    strc: { share: 0, rate: 0.12, roc: true }, workGap: true, ...o });
  const dd = M.STRATEGIES[4];
  report(dd.name === 'Double Dipper' && M.STRATEGIES.length === 5 && !M.STRATEGIES.some((x) => x.name === 'Triple Maxi'), 'The strategies: four from Bitcoin24, then Double Dipper', M.STRATEGIES.map((x) => x.name).join(', '));
  // Double Dipper moves all shares, bonds and cash plus a 25% loan on real estate: half to bitcoin, half to STRC.
  const moved = 1e6 * (1 - A.mix.realEstate) + 0.25 * 1e6 * A.mix.realEstate;
  const r0 = M.simulate(P({ strategy: dd }), pr.price, Infinity).rows[0];
  near('Double Dipper puts half of what it moves into STRC today', r0.strc - r0.income, moved / 2, 1e-9, (v) => '$' + v.toFixed(0));
  near('and half into bitcoin', r0.btc * 84000, moved / 2, 1e-9, (v) => '$' + v.toFixed(0));
  // A share of each year's savings goes to STRC; the rest follows the strategy.
  const maxi = M.STRATEGIES[2];
  const a = M.simulate(P({ strategy: maxi, strcSave: 0.3 }), pr.price, Infinity).rows, b = M.simulate(P({ strategy: maxi, strcSave: 0 }), pr.price, Infinity).rows;
  near('With 30% of savings in STRC, 30% of 2027\'s invested savings buys STRC', a[1].strc - a[0].strc - a[1].income, 0.3 * 0.25 * 2e5 * 1.05, 1e-9, (v) => '$' + v.toFixed(0));
  near('and bitcoin gets 80% of the other 70%', a[1].bought / b[1].bought, 0.7, 1e-9);
  // While you work, the dividend is reinvested: STRC grows by it.
  const w = M.simulate(P({ strategy: dd, earnings: 0, save: 0, spend: 0 }), pr.price, Infinity).rows;
  near('While you work, STRC\'s dividend is reinvested', w[1].strc / w[0].strc, 1.12, 1e-9);
  report(w[0].income === 0, 'but not in the start year: like every other return, it begins next year', `2026 dividend $${w[0].income}`);
  // Once free, STRC saved while working pays costs first on the sell path too, so less bitcoin is sold.
  const f1 = M.simulate(P({ strategy: maxi, assets: 0, stack: 5, spend: 1.5e5, strcSave: 0.5, path: 'sell' }), pr.price, 2035).rows,
    f0 = M.simulate(P({ strategy: maxi, assets: 0, stack: 5, spend: 1.5e5, strcSave: 0, path: 'sell' }), pr.price, 2035).rows;
  const y = 2036 - Y0;
  report(f1[y].income > 0 && f1[y].sold < f0[y].sold, 'Once free, STRC from savings pays costs first on the sell path too', `dividend $${Math.round(f1[y].income)}; bitcoin sold ${f1[y].sold.toFixed(3)} vs ${f0[y].sold.toFixed(3)}`);
}

// ---------- Phase 2: Current STRC cashflow, ring-fenced BTC collateral, and one-time cash walls ----------
console.log('\nCurrent STRC position, ring-fenced loan collateral, and one-time cash walls');
{
  // 1. Current STRC (`strcNow`) market-to-par conversion and Day-0 dividend cashflow
  const flat45 = Array(25).fill(45000);
  const pStrc = Q({ i: 0, stack: 5, assets: 0, earnings: 0, save: 0, spend: 1.1e5, inflation: 0, strcNow: 920000 });
  const rStrc = M.simulate(pStrc, flat45, 2026);
  // $920K at $92 market (f0 = 0.92) = $1,000,000 stated par -> 12% dividend = $120,000/yr net under ROC
  near('$920K STRC at $92 market ($1M par) pays $120K net dividend in year 0 (13.04% cash yield)', rStrc.rows[0].income, 120000, 1e-9, (v) => '$' + v.toFixed(0));
  report(rStrc.rows[0].sold === 0 && Math.abs(rStrc.rows[0].cu - 10000) < 1e-6,
    'When STRC dividends exceed living costs, 0 BTC is sold and surplus cash accumulates',
    `sold ${rStrc.rows[0].sold} BTC, surplus cash $${Math.round(rStrc.rows[0].cu)}`);

  // Working-year paycheck shortfall covered by existing STRC dividends before selling assets
  const pGapNoStrc = Q({ i: 0, stack: 3, assets: 0, earnings: 80000, save: 0, spend: 100000, inflation: 0, strcNow: 0 });
  const pGapWithStrc = Q({ i: 0, stack: 3, assets: 0, earnings: 80000, save: 0, spend: 100000, inflation: 0, strcNow: 184000 }); // $200K par -> $24K/yr div covers $20K gap
  const rNoS = M.simulate(pGapNoStrc, flat45, 2035), rWithS = M.simulate(pGapWithStrc, flat45, 2035);
  report(rNoS.rows[0].sold > 0 && rWithS.rows[0].sold === 0,
    'Existing STRC dividends cover a working-year pay shortfall before touching BTC',
    `BTC sold without STRC: ${rNoS.rows[0].sold.toFixed(3)}, with STRC: ${rWithS.rows[0].sold}`);

  const baseTrend = trendOf({ model: 'b24', c: M.defaultAssumptions().cases.base });
  const basePaths = M.randomPaths(baseTrend, 0.77, 400, 2026);
  const oNoStrc = M.odds(Q({ i: 2, strcNow: 0 }), basePaths, 2049);
  const oWithStrc = M.odds(Q({ i: 2, strcNow: 460000 }), basePaths, 2049);
  report(oWithStrc.nine < oNoStrc.nine, 'Holding STRC today moves the 9-in-10 freedom year earlier', `${oNoStrc.nine} -> ${oWithStrc.nine}`);

  // 2. Ring-fenced loan collateral (`borrow.pledge < 1`) under early sequence-of-returns crash
  const A = M.defaultAssumptions(), E = A.ease;
  const baseFrom100 = M.pricePath({ model: 'b24', c: A.cases.base, startYear: 2026, startPrice: 100000, endYear: 2050, ease: E }).trend;
  // Two flat years of borrowing ($100K), then a -73% bear crash ($27K in 2028, milder than 2022's -77%), then Base recovery
  const earlyCrash = baseFrom100.map((v, idx) => (idx === 1 ? 100000 : idx === 2 ? 27000 : v));
  const mkBorrow = (pledge) => {
    const L = life({ stack: 10, assets: 0, earn: 0, save: 0, spend: 9.5e4, inf: 0.03 });
    Object.assign(L.p, {
      endYear: 2050, path: 'borrow', basis: 20000, cgt: 0.25,
      borrow: { rate: 0.10, rateEnd: 0.05, rateYear: 2050, maxLtv: 0.60, marginLtv: 0.70, liqLtv: 0.80, pledge },
      ease: E, workGap: true,
    });
    return M.simulate(L.p, earlyCrash, 2026);
  };
  const bFull = mkBorrow(1.0), bRing = mkBorrow(0.35);
  report(!bFull.ok && bFull.failReason === 'liquidated', '100% pledged stack at 60% LTV cap is wiped out by a 73% drawdown after 2 yrs borrowing', `${bFull.failReason} in ${bFull.failYear}`);
  report(bRing.ok && bRing.trancheLiqYear === 2028 && bRing.rows[24].vaultBtc > 0,
    '35% ring-fenced pledge stops out only the loan tranche; cold-vault BTC survives through 2050',
    `tranche stopped out ${bRing.trancheLiqYear}, 2050 cold vault ${bRing.rows[24].vaultBtc.toFixed(2)} BTC`);
  const calmBorrow = M.simulate(Q({ i: 2, path: 'borrow', borrow: { rate: 0.10, rateEnd: 0.05, rateYear: 2050, maxLtv: 0.25, marginLtv: 0.70, liqLtv: 0.80, pledge: 0.6 } }), baseTrend, 2030);
  report(calmBorrow.peakLtv > 0 && calmBorrow.marginCallMargin < calmBorrow.crashMargin,
    'Margin-call cushion triggers ahead of hard liquidation threshold',
    `to call ${(calmBorrow.marginCallMargin * 100).toFixed(1)}% vs to liq ${(calmBorrow.crashMargin * 100).toFixed(1)}%`);

  // 3. One-time cash wall / balloon debt payoff (`cashWall`)
  const pNoWall = Q({ i: 2 }), pWall = Q({ i: 2, cashWall: { amount: 300000, year: 2029 } });
  const rNoW = M.simulate(pNoWall, baseTrend, 2032), rW = M.simulate(pWall, baseTrend, 2032);
  near('Cash wall adds exact lump sum only in its due year (2029)', rW.rows[3].spend - rNoW.rows[3].spend, 300000, 1e-9, (v) => '$' + v.toFixed(0));
  report(rW.rows[2].spend === rNoW.rows[2].spend && rW.rows[4].spend === rNoW.rows[4].spend, 'Adjacent years keep normal living-cost schedule', '');
  const oWall = M.odds(pWall, basePaths, 2049);
  report((oWall.nine ?? 9999) >= oNoStrc.nine && rW.rows[24].net < rNoW.rows[24].net,
    'A $300K cash wall reduces ending net worth and never advances freedom', `freedom ${oNoStrc.nine} -> ${oWall.nine}`);

  // 4. simFast vs full simulate() parity across all Phase 2 features
  let p2Mismatch = 0, netMismatch = 0;
  const buf = new Float64Array(25);
  for (const strcNow of [0, 300000]) for (const pledge of [1, 0.45]) for (const cw of [null, { amount: 250000, year: 2028 }]) {
    for (const path of ['sell', 'borrow', 'strc']) {
      const pT = Q({
        i: 2, path, strcNow, cashWall: cw,
        borrow: { rate: 0.10, rateEnd: 0.05, rateYear: 2050, maxLtv: 0.45, marginLtv: 0.70, liqLtv: 0.80, pledge },
      });
      const P = M.prep(pT);
      for (let k = 0; k < 12; k++) {
        const sT = 2026 + (k % 15);
        const full = M.simulate(pT, basePaths[k], sT, false), lite = M.simulate(pT, basePaths[k], sT, true);
        if (full.ok !== lite.ok || full.failYear !== lite.failYear) p2Mismatch++;
        M.simFast(P, basePaths[k], sT, false, -1, buf);
        for (let j = 0; j <= 24; j++) {
          if (Math.abs(buf[j] - Math.max(0, full.rows[j].net)) > 1e-4 * Math.max(1, Math.abs(full.rows[j].net))) netMismatch++;
        }
      }
    }
  }
  report(p2Mismatch === 0 && netMismatch === 0,
    'simFast matches full simulate() solvency & net-worth series across all Phase 2 features (288 runs)',
    `solvency mismatches: ${p2Mismatch}, net mismatches: ${netMismatch}`);
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);

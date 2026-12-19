// The Sovereignty simulator on the page: controls, Quantum Scenario Timeline, results, marginal leverage callouts, and the "Your sunrise" scene.
import * as M from './model.js';
import { createSunrise } from './scene.js';

const Y0 = Math.min(2040, Math.max(2026, new Date().getFullYear())), YEND = 2050, PATHS_N = 1000, SMAX = YEND - 1, H45 = M.B24.horizon, SOON = Y0 + 10;
const FALLBACK_PRICE = 45000;
const SYM = { USD: '$', CAD: 'CA$', EUR: '€' };
const DEFAULT_FX = { USD: 1, CAD: 1.435, EUR: 0.95 };
const $ = (id) => document.getElementById(id);

const CASES = {
  broken: { name: 'Broken', color: '#ff7b6b', losing: M.LOSING.broken },
  flat:   { name: 'Flat',   color: '#7fb5a5', losing: M.LOSING.flat },
  bear:   { name: 'Bear',   color: '#c98a3c', endGap: (g) => g / 2, pl: 'half as high' },
  base:   { name: 'Base',   color: '#f7931a', endGap: null, pl: 'same gap' },
  bull:   { name: 'Bull',   color: '#ffd166', endGap: () => 1, pl: 'back to trend' },
};
const QT_ORDER = ['bull', 'base', 'bear', 'flat', 'broken'];
const PATHS = { sell: 'Selling bitcoin', borrow: 'Borrowing against it', strc: 'Swapping some for STRC' };

const savedPx = (() => { try { const v = +sessionStorage.getItem('sim_btc_usd'); return v > 0 ? v : null; } catch { return null; } })();
const savedFx = (() => {
  try {
    const j = JSON.parse(sessionStorage.getItem('sim_fx_usd') || 'null');
    if (j && j.CAD > 0 && j.EUR > 0) return { USD: 1, CAD: +j.CAD, EUR: +j.EUR };
  } catch {}
  return { ...DEFAULT_FX };
})();

const state = {
  model: 'b24', caseKey: 'base', strat: 2, path: 'sell', saveOverride: null, strcOverride: null,
  price: savedPx || FALLBACK_PRICE, priceSource: savedPx ? 'live' : 'fallback', live: savedPx ? 'ok' : 'pending',
  cur: 'USD', fxRates: savedFx, privacy: false,
  stack: 3, strcNow: 0, basis: 30000, cgt: 0.25, asm: M.defaultAssumptions(), hoverYear: null,
};

const fx = () => state.fxRates[state.cur] || 1;
const sym = () => SYM[state.cur] || '$';

const el = {
  assets: $('sAssets'), earn: $('sEarn'), save: $('sSave'), spend: $('sSpend'),
  wallAmt: $('sWallAmt'), wallYear: $('sWallYear'), inf: $('sInf'), vol: $('sVol'),
  pledge: $('sPledge'), rate: $('sRate'), ltv: $('sLtv'), margin: $('sMargin'), liq: $('sLiq'),
  share: $('sShare'), div: $('sDiv'), strcSave: $('sStrcSave'),
};
const btcFrom = (v) => (v <= 0 ? 0 : 0.1 * Math.pow(21000, v / 1000));
const btcTo = (b) => (b <= 0 ? 0 : Math.min(1000, Math.max(1, 1000 * Math.log(b / 0.1) / Math.log(21000))));
const strcFrom = (v) => (v <= 0 ? 0 : 5000 * Math.pow(2000, v / 1000));
const strcTo = (u) => (u <= 0 ? 0 : Math.min(1000, Math.max(1, 1000 * Math.log(u / 5000) / Math.log(2000))));
const assetsFrom = (v) => (v <= 0 ? 0 : 1e4 * Math.pow(10, 4 * v / 1000));
const earnFrom = (v) => (v <= 0 ? 0 : 2e4 * Math.pow(10, 2 * v / 1000));
const spendFrom = (v) => 30000 * Math.pow(10, 1.5229 * v / 1000);
const wallFrom = (v) => (v <= 0 ? 0 : 10000 * Math.pow(500, v / 1000));
const basisFrom = (v) => (v <= 0 ? 0 : 100 * Math.pow(10, 4 * v / 1000));
const basisTo = (b) => (b <= 0 ? 0 : Math.min(1000, Math.max(1, 250 * Math.log10(b / 100))));
const nice = (v) => { if (v <= 0) return 0; const f = Math.pow(10, Math.floor(Math.log10(v)) - 1); return Math.round(v / f) * f; };

const parse = (s, moneyOk) => {
  const cleaned = s.trim().toLowerCase().replace(/ca\$|cad|usd|eur|[€$,%\s]/g, '');
  const m = cleaned.match(/^(\d+(?:\.\d*)?|\.\d+)([kmb]?)$/);
  if (!m || (m[2] && !moneyOk)) return NaN;
  const v = parseFloat(m[1]) * { '': 1, k: 1e3, m: 1e6, b: 1e9 }[m[2]];
  return v < 1e13 ? v : NaN;
};
const parseMoneyUsd = (s) => {
  const local = parse(s, true);
  return isFinite(local) ? local / fx() : NaN;
};
const parseStrcUsd = (s) => {
  const shMatch = s.trim().toLowerCase().replace(/[,\s]/g, '').match(/^(\d+(?:\.\d*)?|\.\d+)([kmb]?)(?:sh|shr|share|shares)$/);
  if (shMatch) {
    const shares = parseFloat(shMatch[1]) * { '': 1, k: 1e3, m: 1e6, b: 1e9 }[shMatch[2]];
    return shares >= 0 && shares < 1e10 ? shares * 100 * M.strcFactor0(state.price, true) : NaN;
  }
  return parseMoneyUsd(s);
};

function money(v) {
  if (!isFinite(v)) return '—';
  if (v < 0) return '−' + money(-v);
  const x = v * fx(), s = sym();
  if (x >= 1e9) return s + (x / 1e9).toFixed(x >= 1e10 ? 0 : 1) + 'B';
  if (x >= 1e6) return s + (x / 1e6).toFixed(x >= 1e7 ? 0 : 1) + 'M';
  if (x >= 1e3) return s + Math.round(x / 1e3) + 'K';
  return s + Math.round(x);
}
function moneyMo(v) {
  if (!isFinite(v)) return '—';
  if (v < 0) return '−' + moneyMo(-v);
  const x = v * fx(), s = sym();
  if (x >= 1e6) return s + (x / 1e6).toFixed(x >= 1e7 ? 0 : 2) + 'M';
  if (x >= 1e4) return s + (x / 1e3).toFixed(x >= 1e5 ? 0 : 1) + 'K';
  return s + Math.round(x).toLocaleString('en-US');
}
function big(v) {
  if (!isFinite(v)) return '—';
  const neg = v < 0, s = sym();
  let a = Math.abs(v) * fx();
  if (a > 0) { const f = Math.pow(10, Math.floor(Math.log10(a)) - 2); a = Math.round(a / f) * f; }
  const u = a >= 1e12 ? [1e12, 'T'] : a >= 1e9 ? [1e9, 'B'] : a >= 1e6 ? [1e6, 'M'] : a >= 1e3 ? [1e3, 'K'] : [1, ''];
  const x = a / u[0];
  return (neg ? '−' + s : s) + String(+x.toFixed(x >= 100 ? 0 : x >= 10 ? 1 : 2)) + u[1];
}
const pct = (x) => { const p = x * 100; return String(+p.toFixed(Math.abs(p) >= 10 ? 1 : 2)) + '%'; };
const num = (x, d) => String(+(x * 100).toFixed(d));
const btcFmt = (b) => (b <= 0 ? '0 BTC' : b < 0.01 ? Math.round(b * 1e8).toLocaleString('en-US') + ' sats' : (b < 10 ? b.toFixed(2) : b < 1000 ? b.toFixed(1) : Math.round(b).toLocaleString('en-US')) + ' BTC');
const yearWord = (s) => (s == null ? 'Not yet' : s === Y0 ? 'Now' : String(s));
const currentCase = () => state.asm.cases[state.caseKey];
const swing = () => +el.vol.value / 100;

function paramsFor(i, path = state.path, endYear = YEND) {
  const st = M.STRATEGIES[i], a = state.asm;
  const wAmt = nice(wallFrom(+el.wallAmt.value));
  return {
    startYear: Y0, endYear, stack: state.stack, strcNow: state.strcNow,
    assets: assetsFrom(+el.assets.value), earnings: earnFrom(+el.earn.value),
    save: state.saveOverride != null ? state.saveOverride : st.save,
    strcSave: state.strcOverride != null ? state.strcOverride : (st.strc || 0),
    strategy: st, mix: a.mix, returns: a.returns, tax: a.incomeTax,
    earningsGrowth: a.earningsGrowth, mortgageShare: a.mortgageShare, mortgageRate: a.mortgageRate,
    spend: spendFrom(+el.spend.value),
    cashWall: wAmt > 0 ? { amount: wAmt, year: +el.wallYear.value } : null,
    inflation: +el.inf.value / 100,
    basis: state.basis, cgt: state.cgt, eqGain: a.eqGain, eqVol: a.eqVol, strcStress: true, path,
    borrow: {
      rate: +el.rate.value / 100, rateEnd: a.mortgageRate, rateYear: YEND,
      maxLtv: +el.ltv.value / 100, marginLtv: +el.margin.value / 100, liqLtv: +el.liq.value / 100,
      pledge: +el.pledge.value / 100,
    },
    strc: { share: +el.share.value / 100, rate: +el.div.value / 100, rateEnd: a.mortgageRate, rateYear: YEND, roc: $('sRoc').checked },
    ease: a.ease, workGap: true,
  };
}

function priceForCase(caseKey, endYear = YEND) {
  const cs = CASES[caseKey], o = { startYear: Y0, startPrice: state.price, endYear, ease: state.asm.ease, cycle: { depth: swing() } };
  return M.pricePath(cs.losing ? { ...o, losing: cs.losing } : state.model === 'power' ? { ...o, model: 'power', endGap: cs.endGap } : { ...o, model: 'b24', c: state.asm.cases[caseKey] });
}

// Cached Monte Carlo path bundle across all 5 scenarios; invalidated only when price, model, swing, eqVol or price assumptions change.
let cachedKey = '', cachedBundle = null;
function getScenarioBundle() {
  const a = state.asm, sw = swing();
  const key = `${state.price}|${state.model}|${sw}|${a.eqVol}|${JSON.stringify(a.cases)}|${JSON.stringify(a.ease)}`;
  if (key === cachedKey && cachedBundle) return cachedBundle;
  const bundle = {};
  for (const k of QT_ORDER) {
    const pp = priceForCase(k, YEND);
    const paths = M.randomPaths(pp.trend, sw, PATHS_N, Y0, a.eqVol);
    const pp90 = priceForCase(k, 2090);
    const farPaths = M.randomPaths(pp90.trend, sw, PATHS_N / 2, Y0, a.eqVol);
    bundle[k] = { pp, paths, farPaths };
  }
  cachedKey = key; cachedBundle = bundle;
  return bundle;
}

const fill = (input) => input.style.setProperty('--p', ((input.value - input.min) / (input.max - input.min)) * 100 + '%');
const press = (sel, on) => document.querySelectorAll(sel + ' button').forEach((b) => b.setAttribute('aria-pressed', String(on(b))));
const fit = (input) => { input.style.width = Math.max(4, input.value.length + 0.6) + 'ch'; };

function stratText(st) {
  if (!st.convert && !st.excess) return 'Normie keeps what you own as it is. Your savings go into shares, bonds and cash.';
  const part = (v) => (v >= 1 ? 'all' : Math.round(v * 100) + '%');
  const loan = st.extraMortgage ? `, plus a new loan of ${Math.round(st.extraMortgage * 100)}% of your real estate's value` : '';
  if (st.strc) {
    const h = (v) => (Math.abs(v - 0.5) < 1e-9 ? 'half' : Math.round(v * 100) + '%');
    return `${st.name} moves ${part(st.convert)} of your shares, bonds and cash today${loan}, less the tax on your shares' gains: ${h(1 - st.strc)} into bitcoin, ${h(st.strc)} into STRC. `
      + `Each year, ${h((1 - st.strc) * st.excess)} of your savings buy bitcoin and ${h(st.strc)} buy STRC.`;
  }
  return `${st.name} moves ${part(st.convert)} of your shares, bonds and cash into bitcoin today${loan}, less the tax on your shares' gains. ${st.excess >= 1 ? 'All' : part(st.excess)} of your savings buy bitcoin each year.`;
}

function syncStrategy() {
  const st = M.STRATEGIES[state.strat], d = Math.round(st.save * 100), ds = Math.round((st.strc || 0) * 100);
  const who = M.B24_STRATEGIES.includes(st) ? `Bitcoin24's ${st.name}` : st.name;
  press('#simStrats', (b) => +b.dataset.strat === state.strat);
  $('stratHint').textContent = stratText(st);
  if (state.saveOverride == null) {
    el.save.value = d;
    $('saveHintText').textContent = `Default for ${who}, invested yearly from ${Y0 + 1} until your freedom year.`;
    $('saveReset').hidden = true;
  } else {
    el.save.value = Math.round(state.saveOverride * 100);
    $('saveHintText').textContent = `Custom savings rate (${who} default: ${d}%).`;
    $('saveReset').textContent = `Use ${d}%`; $('saveReset').hidden = false;
  }
  if (state.strcOverride == null) {
    el.strcSave.value = ds;
    $('strcSaveText').textContent = ds ? `Default for ${st.name}.` : `${st.name} puts 0% of savings into STRC by default.`;
    $('strcReset').hidden = true;
  } else {
    el.strcSave.value = Math.round(state.strcOverride * 100);
    $('strcSaveText').textContent = `Custom STRC share (${st.name} default: ${ds}%).`;
    $('strcReset').textContent = `Use ${ds}%`; $('strcReset').hidden = false;
  }
}

const px = $('simPx'), btcIn = $('oBtc'), strcIn = $('oStrcNow'), basisIn = $('oBasis'), cgtIn = $('oCgt');
function showBtc() { btcIn.value = (+state.stack.toPrecision(6)).toLocaleString('en-US', { maximumFractionDigits: 8 }) + ' BTC'; fit(btcIn); }
function showStrcNow() {
  const local = Math.round(state.strcNow * fx());
  strcIn.value = local <= 0 ? sym() + '0' : sym() + local.toLocaleString('en-US');
  fit(strcIn);
}
function showPrice() {
  const local = state.price * fx();
  px.value = sym() + local.toLocaleString('en-US', { maximumFractionDigits: local < 100 ? 2 : 0 });
  fit(px);
}
function showBasis() { basisIn.value = sym() + Math.round(state.basis * fx()).toLocaleString('en-US'); fit(basisIn); }
function showCgt() { cgtIn.value = String(+(state.cgt * 100).toFixed(2)) + '%'; fit(cgtIn); }
function priceHint(bad) {
  const h = $('pxHint');
  const fxNote = state.cur !== 'USD' ? ` (${state.cur} @ ${fx().toFixed(3)}/USD)` : '';
  h.textContent = bad ? `Enter a price above ${sym()}0, e.g. 45000 or 45k.`
    : state.priceSource === 'live' ? `Live market price${fxNote}. Every branch starts here; edit anytime.`
      : state.priceSource === 'user' ? `Custom starting price across all branches${fxNote}.`
        : state.live === 'pending' ? 'Fetching live price… using fallback until connected.' : `Offline fallback price${fxNote}; type any price to override.`;
}
function caseSubLabel(k) {
  const c = state.asm.cases[k], cs = CASES[k], power = state.model === 'power';
  return k === 'broken' ? 'falls 90%' : k === 'flat' ? 'no growth' : power ? cs.pl : `${pct(c.arr)} → ${pct(c.floor)}`;
}
function syncCases() {
  press('#simModels', (b) => b.dataset.model === state.model);
  press('#simCases', (b) => b.dataset.case === state.caseKey);
  const gap = state.price / M.powerLaw(Y0), power = state.model === 'power';
  for (const k in CASES) $('c' + k).textContent = caseSubLabel(k);
  const c = currentCase(), name = CASES[state.caseKey].name;
  $('caseHint').textContent = state.caseKey === 'broken'
    ? `Broken: bitcoin drops 90% by ${Y0 + M.LOSING.broken.over} and stays there (unmitigated cryptographic signature failure).`
    : state.caseKey === 'flat' ? 'Flat: bitcoin stays at today\'s price while living costs inflate.'
      : power ? `Power-law trend (today is ${Math.round(gap * 100)}% of trend). ` + { bear: 'Bear: ratio halves by 2035.', base: 'Base: ratio holds steady.', bull: 'Bull: closes back to full trend by 2035.' }[state.caseKey]
        : `${name}: ${pct(M.arrFor(c, Y0 + 1))} growth in ${Y0 + 1}, stepping down ${num(c.red, 2)} pts/yr to a ${pct(c.floor)} floor through 2045.`;
  $('asmCase').textContent = name;
}
function syncPath() {
  press('#simPaths', (b) => b.dataset.path === state.path);
  for (const k in PATHS) $('panel-' + k).hidden = k !== state.path;
}
function syncCurrency() {
  press('#simCur', (b) => b.dataset.cur === state.cur);
  showPrice(); showStrcNow(); showBasis(); priceHint();
}
function syncPrivacy() {
  $('sim').classList.toggle('privacy-mode', state.privacy);
  const btn = $('btnPrivacy');
  btn.setAttribute('aria-pressed', String(state.privacy));
  btn.textContent = state.privacy ? 'Amounts hidden' : 'Hide amounts';
}

const ASM = [
  ['aArr', (a) => a.cases[state.caseKey]?.arr, (a, v) => { a.cases[state.caseKey].arr = v; }, 2],
  ['aRed', (a) => a.cases[state.caseKey]?.red, (a, v) => { a.cases[state.caseKey].red = v; }, 2],
  ['aFloor', (a) => a.cases[state.caseKey]?.floor, (a, v) => { a.cases[state.caseKey].floor = v; }, 2],
  ['mEq', (a) => a.mix.equity, (a, v) => { a.mix.equity = v; }, 2],
  ['mRe', (a) => a.mix.realEstate, (a, v) => { a.mix.realEstate = v; }, 2],
  ['mBd', (a) => a.mix.bonds, (a, v) => { a.mix.bonds = v; }, 2],
  ['mCu', (a) => a.mix.currency, (a, v) => { a.mix.currency = v; }, 2],
  ['rEq', (a) => a.returns.equity, (a, v) => { a.returns.equity = v; }, 'f2'],
  ['rEqVol', (a) => a.eqVol, (a, v) => { a.eqVol = v; }, 2],
  ['rRe', (a) => a.returns.realEstate, (a, v) => { a.returns.realEstate = v; }, 'f2'],
  ['rBd', (a) => a.returns.bonds, (a, v) => { a.returns.bonds = v; }, 'f2'],
  ['rCu', (a) => a.returns.currency, (a, v) => { a.returns.currency = v; }, 'f2'],
  ['aGain', (a) => a.eqGain, (a, v) => { a.eqGain = v; }, 2],
  ['aTax', (a) => a.incomeTax, (a, v) => { a.incomeTax = v; }, 2],
  ['aGrow', (a) => a.earningsGrowth, (a, v) => { a.earningsGrowth = v; }, 2],
  ['aMort', (a) => a.mortgageShare, (a, v) => { a.mortgageShare = v; }, 2],
  ['aRate', (a) => a.mortgageRate, (a, v) => { a.mortgageRate = v; }, 2],
  ['eAfter', (a) => a.ease.after, (a, v) => { a.ease.after = Math.round(v); }, 'raw'],
  ['eFloor', (a) => a.ease.floor, (a, v) => { a.ease.floor = v; }, 2],
  ['eHalf', (a) => a.ease.halfLife, (a, v) => { a.ease.halfLife = v; }, 'raw'],
];
function syncAssumptions() {
  for (const [id, get, , d] of ASM) {
    const inp = $(id); if (!inp) continue;
    const v = get(state.asm); inp.disabled = v == null;
    inp.value = v == null ? '' : d === 'raw' ? String(+v.toFixed(2)) : d === 'f2' ? (v * 100).toFixed(2) : num(v, d);
  }
  syncMixTotal();
}
function syncMixTotal() {
  const m = state.asm.mix, t = Math.round((m.equity + m.realEstate + m.bonds + m.currency) * 1e4) / 100, h = $('mixTotal');
  const ok = Math.abs(t - 100) < 0.01;
  h.textContent = ok ? 'Adds to 100%.' : t > 0 ? `Adds to ${t}%; scaled proportionally to 100%.` : 'Adds to 0%; held as cash.';
  h.classList.toggle('warn', !ok);
}

// ---------------- Quantum Scenario Timeline (all 5 parallel branches) ----------------
const QT_X0 = 58, QT_X1 = 768, QT_Y0 = 22, QT_Y1 = 262;
let lastQtData = null;

function renderQuantumTimeline(bundle) {
  const p = paramsFor(state.strat), T = YEND - Y0;
  const branches = {};
  let maxVal = 1e6, minVal = 5e4, freeCount = 0;

  for (const k of QT_ORDER) {
    const b = bundle[k], o = M.odds(p, b.paths, SMAX);
    if (o.nine != null) freeCount++;
    const stopAt = o.nine != null ? o.nine : !(p.earnings > 0) ? Y0 : Infinity;
    const fan = M.netFan(p, b.paths, stopAt, 120);
    branches[k] = { key: k, name: CASES[k].name, color: CASES[k].color, odds: o, fan, sub: caseSubLabel(k) };
    for (let j = 0; j <= T; j++) {
      if (fan.p50[j] > maxVal) maxVal = fan.p50[j];
      if (k === state.caseKey && fan.p90[j] > maxVal) maxVal = fan.p90[j];
      if (fan.p50[j] > 1e3 && fan.p50[j] < minVal) minVal = fan.p50[j];
    }
  }
  const logMin = Math.floor(Math.log10(Math.max(1e4, minVal * 0.65)));
  const logMax = Math.max(logMin + 2, Math.ceil(Math.log10(maxVal * 1.15)));
  const xOf = (i) => QT_X0 + (i / T) * (QT_X1 - QT_X0);
  const yOf = (v) => {
    if (!(v > 0)) return QT_Y1;
    const lv = Math.log10(Math.max(Math.pow(10, logMin), v));
    return QT_Y1 - Math.min(1, Math.max(0, (lv - logMin) / (logMax - logMin))) * (QT_Y1 - QT_Y0);
  };

  // Gridlines (log powers of 10 + 4-year cycle markers)
  let gridHtml = '';
  for (let e = logMin; e <= logMax; e++) {
    const y = yOf(Math.pow(10, e)).toFixed(1), lbl = money(Math.pow(10, e));
    gridHtml += `<line class="${e === logMin ? 'qt-grid-axis' : 'qt-grid-line'}" x1="${QT_X0}" x2="${QT_X1}" y1="${y}" y2="${y}"/>`
      + `<text class="qt-tick qt-ytick" x="${QT_X0 - 8}" y="${+y + 3.5}" text-anchor="end">${lbl}</text>`;
  }
  for (let yr = Y0; yr <= YEND; yr += 4) {
    const x = xOf(yr - Y0).toFixed(1);
    gridHtml += `<line class="qt-grid-line" x1="${x}" x2="${x}" y1="${QT_Y0}" y2="${QT_Y1}"/>`
      + `<text class="qt-tick" x="${x}" y="${QT_Y1 + 18}" text-anchor="middle">${yr}</text>`;
  }
  $('qtGrid').innerHTML = gridHtml;

  // Active scenario 10th-90th percentile probability wave cone
  const act = branches[state.caseKey];
  $('simQtime').style.setProperty('--qt-active', act.color);
  if (swing() > 0) {
    const topPts = [], botPts = [];
    for (let j = 0; j <= T; j++) {
      const x = xOf(j).toFixed(1);
      topPts.push(`${x},${yOf(act.fan.p90[j]).toFixed(1)}`);
      botPts.push(`${x},${yOf(act.fan.p10[j]).toFixed(1)}`);
    }
    $('qtCone').setAttribute('d', `M${topPts.join('L')}L${botPts.slice().reverse().join('L')}Z`);
    $('qtConeHi').setAttribute('d', `M${topPts.join('L')}`);
    $('qtConeLo').setAttribute('d', `M${botPts.join('L')}`);
  } else {
    $('qtCone').setAttribute('d', ''); $('qtConeHi').setAttribute('d', ''); $('qtConeLo').setAttribute('d', '');
  }

  // Right-edge label vertical collision relaxation
  const tags = QT_ORDER.map((k) => {
    const b = branches[k], endV = b.fan.p50[T];
    return { k, y: yOf(endV), color: b.color };
  }).sort((a, b) => a.y - b.y);
  for (let pass = 0; pass < 6; pass++) {
    for (let i = 1; i < tags.length; i++) {
      if (tags[i].y - tags[i - 1].y < 15) {
        const mid = (tags[i].y + tags[i - 1].y) * 0.5;
        tags[i - 1].y = Math.max(QT_Y0 + 4, mid - 7.5);
        tags[i].y = Math.min(QT_Y1 - 2, mid + 7.5);
      }
    }
  }
  const tagY = Object.fromEntries(tags.map((t) => [t.k, t.y]));

  // Draw the 5 worldlines + origin node + freedom beacons (inactive first, active on top)
  const drawOrder = [...QT_ORDER.filter((k) => k !== state.caseKey), state.caseKey];
  let branchHtml = '', nodeHtml = '';
  const ox = xOf(0).toFixed(1), oy = yOf(act.fan.p50[0]).toFixed(1);

  for (const k of drawOrder) {
    const b = branches[k], isAct = k === state.caseKey, pts = [];
    for (let j = 0; j <= T; j++) pts.push(`${xOf(j).toFixed(1)},${yOf(b.fan.p50[j]).toFixed(1)}`);
    const d = 'M' + pts.join('L');
    const op = isAct ? 1 : 0.56, sw = isAct ? 2.8 : 1.75;
    branchHtml += `<path class="qt-branch" data-qcase="${k}" d="${d}" stroke="${b.color}" stroke-width="${sw}" stroke-opacity="${op}"${isAct ? ' filter="url(#qtGlow)"' : ''}/>`
      + `<path class="qt-branch-hit" data-qcase="${k}" d="${d}"/>`
      + `<text class="qt-tag" data-qcase="${k}" x="${QT_X1 + 8}" y="${(tagY[k] + 3.5).toFixed(1)}" fill="${b.color}" fill-opacity="${isAct ? 1 : 0.78}">${b.name} · <tspan class="qt-priv">${big(b.fan.p50[T])}</tspan></text>`;

    // 50/50 median marker (if distinct from 9-in-10)
    if (b.odds.half != null && b.odds.half !== b.odds.nine) {
      const hi = b.odds.half - Y0, hx = xOf(hi).toFixed(1), hy = yOf(b.fan.p50[hi]).toFixed(1);
      nodeHtml += `<circle cx="${hx}" cy="${hy}" r="${isAct ? 3.6 : 2.6}" fill="#060504" stroke="${b.color}" stroke-width="1.5" stroke-opacity="${isAct ? 0.95 : 0.6}"/>`;
    }
    // 9-in-10 Sovereignty Beacon
    if (b.odds.nine != null) {
      const ni = b.odds.nine - Y0, nx = xOf(ni).toFixed(1), ny = yOf(b.fan.p50[ni]).toFixed(1);
      nodeHtml += `<circle cx="${nx}" cy="${ny}" r="${isAct ? 8 : 5.5}" fill="${b.color}" fill-opacity="${isAct ? 0.24 : 0.14}"/>`
        + `<circle cx="${nx}" cy="${ny}" r="${isAct ? 4.3 : 3.2}" fill="${b.color}" stroke="#060504" stroke-width="1.2"/>`;
      if (isAct || ni > 1) {
        nodeHtml += `<text class="qt-beacon-label" x="${nx}" y="${(+ny - (isAct ? 11 : 8)).toFixed(1)}" text-anchor="middle" fill="${b.color}" fill-opacity="${isAct ? 1 : 0.8}">${b.odds.nine === Y0 ? 'NOW' : b.odds.nine}</text>`;
      }
    }
  }
  // Unified 2026 Quantum Origin Node
  nodeHtml += `<circle cx="${ox}" cy="${oy}" r="7" fill="#f7931a" fill-opacity="0.22"/><circle cx="${ox}" cy="${oy}" r="3.8" fill="#efe8dc" stroke="#f7931a" stroke-width="1.6"/>`;
  $('qtBranches').innerHTML = branchHtml;
  $('qtNodes').innerHTML = nodeHtml;

  // 5-Scenario Scorecard Matrix
  const i45 = H45 - Y0;
  let cardsHtml = '';
  for (const k of QT_ORDER) {
    const b = branches[k], isAct = k === state.caseKey, reachPct = Math.round(b.odds.reach * 100);
    const yrStr = yearWord(b.odds.nine), halfStr = yearWord(b.odds.half);
    cardsHtml += `<button type="button" class="qt-card" data-qcase="${k}" aria-pressed="${isAct}" style="--c:${b.color}">`
      + `<span class="qt-c-top"><span class="qt-c-name"><i class="qt-dot"></i>${b.name}</span><span class="qt-c-sub">${b.sub}</span></span>`
      + `<span class="qt-c-yr${b.odds.nine == null ? ' none' : ''}">${yrStr}</span>`
      + `<span class="qt-c-meta"><span>50/50: ${halfStr}</span><span>${reachPct}% pass</span></span>`
      + `<span class="qt-c-meta"><span>2045 net</span><span class="qt-c-net">${big(b.fan.p50[i45])}</span></span>`
      + `<span class="qt-bar"><i style="width:${reachPct}%"></i></span>`
      + `</button>`;
  }
  $('qtCards').innerHTML = cardsHtml;

  lastQtData = { branches, xOf, yOf, freeCount, stratName: M.STRATEGIES[state.strat].name };
  updateQtCursor(state.hoverYear);
}

function updateQtCursor(yr) {
  if (!lastQtData) return;
  const { branches, xOf, yOf, freeCount, stratName } = lastQtData;
  const cur = $('qtCursor'), ro = $('qtReadout');
  if (yr == null || yr < Y0 || yr > YEND) {
    cur.setAttribute('hidden', '');
    ro.innerHTML = `<b>${stratName}</b> · ${PATHS[state.path]} — 9-in-10 freedom achieved in <b>${freeCount} of 5</b> branches`;
    return;
  }
  const idx = yr - Y0, x = xOf(idx).toFixed(1);
  cur.removeAttribute('hidden');
  $('qtCursorLine').setAttribute('x1', x); $('qtCursorLine').setAttribute('x2', x);
  let dots = '', parts = [];
  for (const k of QT_ORDER) {
    const b = branches[k], v = b.fan.p50[idx], y = yOf(v).toFixed(1);
    dots += `<circle cx="${x}" cy="${y}" r="3.6" fill="${b.color}" stroke="#060504" stroke-width="1.2"/>`;
    parts.push(`<span style="color:${b.color}">${b.name} <span class="qt-priv">${big(v)}</span></span>`);
  }
  $('qtCursorDots').innerHTML = dots;
  ro.innerHTML = `<b>${yr}</b> · ` + parts.join(' · ');
}

function selectCase(k) {
  if (!CASES[k] || state.caseKey === k) return;
  state.caseKey = k;
  syncCases(); syncAssumptions(); priceHint(); update();
}

// ---------------- Live Marginal Decision-Leverage Callouts ----------------
function setHtml(id, html) { const n = $(id); if (n && n.innerHTML !== html) n.innerHTML = html; }
function netEndBtc(rows) { const e = rows[rows.length - 1]; return Math.max(0, e.btc - (e.loan > 0 ? e.loan / e.price : 0)); }

function renderLeverage(p, pp, paths, q, r, s, o) {
  const endNow = netEndBtc(o), stopRef = s ?? Y0;

  // 1. Your bitcoin: marginal BTC addition leverage
  const dBtc = state.stack < 1 ? 0.25 : state.stack < 10 ? 1 : state.stack < 50 ? 2 : 5;
  const pBtc = { ...p, stack: state.stack + dBtc };
  const qBtc = M.odds(pBtc, paths, SMAX);
  const rBtc = M.simulate(pBtc, pp.price, stopRef);
  const extraBtcEnd = Math.max(0, netEndBtc(rBtc.rows) - endNow);
  let btcHtml;
  if (s === Y0) {
    btcHtml = `Already 9-in-10 free today — <b>+${dBtc} BTC</b> adds <b>+${btcFmt(extraBtcEnd)}</b> to your ${YEND} reserve.`;
  } else if (s == null && qBtc.nine != null) {
    btcHtml = `<b>+${dBtc} BTC</b> unlocks 9-in-10 freedom in <b>${yearWord(qBtc.nine)}</b>, or adds <b>+${btcFmt(extraBtcEnd)}</b> by ${YEND}.`;
  } else if (s != null && qBtc.nine != null && qBtc.nine < s) {
    const g = s - qBtc.nine;
    btcHtml = `<b>+${dBtc} BTC</b> moves 9-in-10 freedom up <b>${g} yr${g > 1 ? 's' : ''}</b> (${s} → <b>${yearWord(qBtc.nine)}</b>), or adds <b>+${btcFmt(extraBtcEnd)}</b> by ${YEND}.`;
  } else if (q.half == null && qBtc.half != null) {
    btcHtml = `<b>+${dBtc} BTC</b> unlocks median (50/50) freedom in <b>${yearWord(qBtc.half)}</b> (${Math.round(qBtc.reach * 100)}% pass by ${SMAX}).`;
  } else if (q.half != null && qBtc.half != null && qBtc.half < q.half) {
    const g = q.half - qBtc.half;
    btcHtml = `<b>+${dBtc} BTC</b> moves median freedom up <b>${g} yr${g > 1 ? 's' : ''}</b> (${q.half} → <b>${yearWord(qBtc.half)}</b>; ${Math.round(qBtc.reach * 100)}% pass).`;
  } else {
    btcHtml = `<b>+${dBtc} BTC</b> raises ${SMAX} pass odds from ${Math.round(q.reach * 100)}% to <b>${Math.round(qBtc.reach * 100)}%</b> (+${btcFmt(extraBtcEnd)} by ${YEND}).`;
  }
  setHtml('btcLeverage', btcHtml);

  // 2. Your STRC today: live dividend cashflow, burn coverage & freedom shift
  const f0 = M.strcFactor0(state.price, true), pays0 = state.price >= M.STRC_RULE.cover;
  const divStated = p.strc.rate, taxMult = p.strc.roc ? 1 : (1 - p.tax);
  const effYield = pays0 ? (divStated / f0) * taxMult : 0;
  const yldStr = String(+(effYield * 100).toFixed(2)) + '%';
  let strcHtml;
  if (!pays0) {
    strcHtml = `<b class="bad">STRC dividends paused below ${money(M.STRC_RULE.cover)} BTC</b> (Strategy preferred collateral coverage floor).`;
  } else if (state.strcNow > 0) {
    const annDiv = state.strcNow * effYield, moDiv = annDiv / 12;
    const sharesNow = Math.round((state.strcNow / f0) / 100);
    const coverRatio = p.spend > 0 ? annDiv / p.spend : 1, coverPct = Math.round(coverRatio * 100);
    const qZero = M.odds({ ...p, strcNow: 0 }, paths, SMAX);
    let shift = '';
    if (s != null && qZero.nine == null) shift = ` · unlocks 9-in-10 freedom in <b class="s">${yearWord(s)}</b>`;
    else if (s != null && qZero.nine != null && s < qZero.nine) {
      const d = qZero.nine - s;
      shift = ` · moves freedom up <b class="s">${d} yr${d > 1 ? 's' : ''}</b> (${qZero.nine} → <b class="s">${yearWord(s)}</b>)`;
    }
    const tail = coverRatio < 1 && effYield > 0
      ? ` (<span class="priv-v">${money(p.spend / effYield - state.strcNow)}</span> more covers 100% today)`
      : ' — <b class="ok">100%+ of today\'s costs covered from dividends alone</b>';
    strcHtml = `Pays <b class="s priv-v">${moneyMo(annDiv)}/yr</b> (<b class="s priv-v">${moneyMo(moDiv)}/mo</b> net at ${yldStr} yield · <span class="priv-v">${sharesNow.toLocaleString('en-US')} sh</span>), covering <b class="s">${coverPct}%</b> of living costs${shift}${tail}.`;
  } else {
    const fullCover = effYield > 0 ? p.spend / effYield : 0;
    const fullShares = Math.ceil((fullCover / f0) / 100);
    const shPx = sym() + Math.round(100 * f0 * fx()).toLocaleString('en-US');
    strcHtml = `At ${shPx}/sh (${pct(divStated)} on $100 par = <b class="s">${yldStr}</b> cash yield), <b class="s priv-v">${money(fullCover)}</b> in STRC (<span class="priv-v">${fullShares.toLocaleString('en-US')} sh</span>) pays <b class="s priv-v">${moneyMo(p.spend / 12)}/mo</b> — 100% of today's costs with 0 BTC sold. Type amount or <b class="s">2500 sh</b>.`;
  }
  setHtml('strcNowHint', strcHtml);

  // 3. How much you save: marginal +10% savings rate leverage
  let saveHtml = '';
  if (p.earnings > 0 && s !== Y0) {
    const dSave = p.save <= 0.70 ? 0.10 : 0.80 - p.save;
    if (dSave >= 0.03) {
      const pSave = { ...p, save: +(p.save + dSave).toFixed(4) };
      const qSave = M.odds(pSave, paths, SMAX);
      const extraMo = (p.earnings * dSave) / 12, pts = Math.round(dSave * 100);
      if (s == null && qSave.nine != null) {
        saveHtml = `Saving <b>+${pts}%</b> (<span class="priv-v">+${moneyMo(extraMo)}/mo</span>) unlocks 9-in-10 freedom in <b>${yearWord(qSave.nine)}</b>.`;
      } else if (s != null && qSave.nine != null && qSave.nine < s) {
        const d = s - qSave.nine;
        saveHtml = `Saving <b>+${pts}%</b> (<span class="priv-v">+${moneyMo(extraMo)}/mo</span>) moves 9-in-10 freedom up <b>${d} yr${d > 1 ? 's' : ''}</b> (${s} → <b>${yearWord(qSave.nine)}</b>).`;
      } else if (q.half != null && qSave.half != null && qSave.half < q.half) {
        const d = q.half - qSave.half;
        saveHtml = `Saving <b>+${pts}%</b> (<span class="priv-v">+${moneyMo(extraMo)}/mo</span>) moves median freedom up <b>${d} yr${d > 1 ? 's' : ''}</b> (${q.half} → <b>${yearWord(qSave.half)}</b>).`;
      } else {
        const rSave = M.simulate(pSave, pp.price, stopRef);
        const dB = Math.max(0, netEndBtc(rSave.rows) - endNow);
        saveHtml = `Saving <b>+${pts}%</b> (<span class="priv-v">+${moneyMo(extraMo)}/mo</span>) stacks <b>+${btcFmt(dB)}</b> more by ${YEND}.`;
      }
    }
  }
  setHtml('saveLeverage', saveHtml);

  // 4. What your life costs per year: live burn-cut leverage
  const localMo = (p.spend * fx()) / 12;
  const cutLocalMo = localMo >= 25000 ? 5000 : localMo >= 12000 ? 2000 : localMo >= 4500 ? 1000 : 500;
  const cutUsdYr = Math.min(p.spend * 0.4, (cutLocalMo * 12) / fx());
  const pCut = { ...p, spend: Math.max(6000, p.spend - cutUsdYr) };
  const qCut = M.odds(pCut, paths, SMAX);
  const rCut = M.simulate(pCut, pp.price, stopRef);
  const savedBtc = Math.max(0, netEndBtc(rCut.rows) - endNow);
  const cutLbl = sym() + cutLocalMo.toLocaleString('en-US') + '/mo';
  let spendHtml;
  if (s == null && qCut.nine != null) {
    spendHtml = `Cutting <b>${cutLbl}</b> unlocks 9-in-10 freedom in <b>${yearWord(qCut.nine)}</b>, or preserves <b>+${btcFmt(savedBtc)}</b> by ${YEND}.`;
  } else if (s != null && qCut.nine != null && qCut.nine < s) {
    const d = s - qCut.nine;
    spendHtml = `Cutting <b>${cutLbl}</b> moves your 9-in-10 freedom year up <b>${d} yr${d > 1 ? 's' : ''}</b> (${s} → <b>${yearWord(qCut.nine)}</b>), or preserves <b>+${btcFmt(savedBtc)}</b> by ${YEND}.`;
  } else if (s === Y0) {
    spendHtml = `Already 9-in-10 free today — cutting <b>${cutLbl}</b> preserves <b>+${btcFmt(savedBtc)}</b> more bitcoin through ${YEND}.`;
  } else if (q.half != null && qCut.half != null && qCut.half < q.half) {
    const d = q.half - qCut.half;
    spendHtml = `Cutting <b>${cutLbl}</b> moves median freedom up <b>${d} yr${d > 1 ? 's' : ''}</b> (${q.half} → <b>${yearWord(qCut.half)}</b>) and preserves <b>+${btcFmt(savedBtc)}</b> by ${YEND}.`;
  } else {
    spendHtml = `Cutting <b>${cutLbl}</b> lifts ${SMAX} pass odds from ${Math.round(q.reach * 100)}% to <b>${Math.round(qCut.reach * 100)}%</b> (+${btcFmt(savedBtc)} by ${YEND}).`;
  }
  setHtml('spendLeverage', spendHtml);

  // 5. One-time cash wall / debt payoff impact
  if (!p.cashWall) {
    say('wallSummary', 'None');
    setHtml('wallHint', 'Stress-test a balloon mortgage/VTB maturity, tax settlement or major purchase in a specific year.');
  } else {
    const { amount, year } = p.cashWall;
    say('wallSummary', `${money(amount)} in ${year}`);
    const pNo = { ...p, cashWall: null };
    const qNo = M.odds(pNo, paths, SMAX);
    const rNo = M.simulate(pNo, pp.price, stopRef);
    const costBtc = Math.max(0, netEndBtc(rNo.rows) - endNow);
    let wallHtml;
    if (qNo.nine != null && s == null) {
      wallHtml = `<b class="g priv-v">${money(amount)}</b> due in <b class="g">${year}</b> pushes 9-in-10 freedom past ${SMAX} (was <b class="g">${yearWord(qNo.nine)}</b> without it).`;
    } else if (qNo.nine != null && s != null && s > qNo.nine) {
      const d = s - qNo.nine;
      wallHtml = `<b class="g priv-v">${money(amount)}</b> due in <b class="g">${year}</b> delays 9-in-10 freedom by <b class="bad">${d} yr${d > 1 ? 's' : ''}</b> (${yearWord(qNo.nine)} → <b class="g">${s}</b>), or draws <b class="g">${btcFmt(costBtc)}</b> by ${YEND}.`;
    } else {
      wallHtml = `<b class="g priv-v">${money(amount)}</b> due in <b class="g">${year}</b> is absorbed without delaying your freedom year, drawing <b class="g">${btcFmt(costBtc)}</b> across the timeline.`;
    }
    setHtml('wallHint', wallHtml);
  }

  // 6. OG Mode -> Borrow: Ring-fenced cold-vault collateral readout
  if (state.path === 'borrow') {
    let plHtml;
    if (p.borrow.pledge >= 1) {
      plHtml = `<b>100% pledged</b> — maximum borrowing line, <b>0 BTC</b> ring-fenced. Slide below 100% to isolate unencumbered cold-vault BTC that survives even a total loan liquidation.`;
    } else {
      const plPct = Math.round(p.borrow.pledge * 100), vPct = 100 - plPct;
      const refIdx = s != null ? s - Y0 : 0;
      const vaultAt = o[refIdx].vaultBtc, vaultEnd = o[YEND - Y0].vaultBtc;
      plHtml = `<b>${plPct}% pledged</b> · <b class="ok">${vPct}% ring-fenced</b> (<span class="priv-v">${btcFmt(vaultAt)}</span> in unencumbered cold vault; <span class="priv-v">${btcFmt(vaultEnd)}</span> intact in ${YEND})`
        + (r.trancheLiqYear != null ? ` — <b class="g">pledged tranche stopped out in ${r.trancheLiqYear}, cold vault kept you solvent</b>.` : '.');
    }
    setHtml('pledgeHint', plHtml);
  }
}

// ---------------- BTC Stack Chart & Year-by-Year Table ----------------
function roundTop(v) {
  if (!(v > 0)) return 1;
  const e = Math.pow(10, Math.floor(Math.log10(v))), f = v / e;
  return [1, 1.2, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10].find((k) => k >= f - 1e-9) * e;
}
const tick = (v) => (v === 0 ? '0' : (+v.toPrecision(3)).toLocaleString('en-US'));

function chart(rows, s, runOut, liquidated) {
  const v = rows.map((q) => Math.max(0, q.btc - (q.loan > 0 ? q.loan / q.price : 0)));
  const max = Math.max(...v), top = roundTop(max), n = v.length - 1;
  const svg = $('chartLine').ownerSVGElement;
  if (svg.getAttribute('viewBox') !== `0 0 ${n} 100`) { svg.setAttribute('viewBox', `0 0 ${n} 100`); svg.querySelector('.c-grid').setAttribute('x2', n); }
  $('yTop').textContent = tick(top); $('yMid').textContent = tick(top / 2);
  const pts = v.map((x, i) => `${i},${(100 - (x / top) * 100).toFixed(2)}`).join('L');
  $('chartLine').setAttribute('d', 'M' + pts);
  $('chartArea').setAttribute('d', `M0,100L${pts}L${n},100Z`);
  const line = $('chartFree'), label = $('chartFreeLabel');
  const mark = s != null ? s : runOut;
  line.style.display = mark == null ? 'none' : '';
  label.hidden = mark == null;
  if (mark != null) {
    const x = mark - Y0, f = x / n;
    line.setAttribute('x1', x); line.setAttribute('x2', x);
    label.textContent = s == null ? `${liquidated ? 'Liquidated' : 'Runs out'} ${runOut}` : s === Y0 ? 'Free now' : `Free ${s}`;
    label.style.left = f * 100 + '%';
    label.style.transform = f < 0.12 ? 'translateX(4px)' : f > 0.88 ? 'translateX(calc(-100% - 4px))' : 'translateX(-50%)';
  }
  $('chartMax').textContent = 'Peak ' + btcFmt(max);
  if ($('simMath').open) mathTable(rows, s, runOut);
  $('chartBox').setAttribute('aria-label', `Bitcoin you own, net of any loan: ${btcFmt(v[0])} in ${Y0}, peak ${btcFmt(max)}, ${btcFmt(v[n])} in ${YEND}.`);
}

const coins = (b) => { const a = Math.abs(b); return a < 0.0005 ? '0' : a >= 100 ? b.toFixed(1) : a >= 1 ? b.toFixed(2) : b.toFixed(3); };
function mathTable(rows, s, runOut) {
  const held = rows.some((q) => q.strc > 0 || q.income > 0), early = s != null && rows.some((q) => (q.strc > 0 || q.income > 0) && q.y < s);
  let prevTax = 0, html = '';
  for (const q of rows) {
    const flow = q.bought - q.sold, tax = q.taxBtc - prevTax, left = Math.max(0, q.btc - (q.loan > 0 ? q.loan / q.price : 0));
    prevTax = q.taxBtc;
    const work = s != null && q.y < s, tag = q.y === s ? ' free' : q.y === runOut ? ' runs out' : work ? ' working' : '';
    const cls = q.y === s ? 'free' : q.y === runOut ? 'out' : work ? 'work' : '';
    html += `<tr${cls ? ` class="${cls}"` : ''}><td>${q.y}<small>${tag}</small></td><td>${big(q.price)}</td><td class="m-priv">${big(q.spend)}</td>`
      + `<td class="m-priv">${flow > 0 ? '+' : flow < 0 ? '−' : ''}${coins(Math.abs(flow))}</td><td class="m-priv">${coins(tax)}</td>`
      + (state.path === 'borrow' ? `<td class="m-priv">${q.loan > 0 ? big(q.loan) + ' · ' + Math.round(Math.min(q.ltv, 9.99) * 100) + '%' : '—'}</td>` : '')
      + (held ? `<td class="m-priv">${q.income > 0 ? big(q.income) : '—'}</td>` : '')
      + `<td class="m-priv">${coins(left)}</td></tr>`;
  }
  $('mathRows').innerHTML = html;
  $('thLoan').hidden = state.path !== 'borrow';
  $('thDiv').hidden = !held;
  const note = {
    sell: 'Bitcoin sold covers what shares, bonds and cash cannot, plus capital gains tax.',
    borrow: 'Bitcoin left is net of your loan (including any ring-fenced cold-vault reserve); sales occur only when the loan reaches your LTV cap.',
    strc: 'In your freedom year, bitcoin sold includes the share swapped into STRC.',
  }[state.path]
    + (early ? ' While working, STRC dividends cover any pay gap first and reinvest the surplus.' : '')
    + (held ? ' Once free, STRC dividends cover living costs first.' : '');
  const lead = s == null ? `Not free by ${SMAX}; table shows stopping work today.` : 'Grey rows are working years before your freedom year.';
  $('mathNote').textContent = `${lead} Nominal ${state.cur} of each year; costs and post-${state.asm.ease.after} growth ease toward ${pct(state.asm.ease.floor)}. ${note}`;
}

const RED = ['oLtv', 'oMargin', 'oLiq', 'oRate', 'oDiv', 'rA', 'rB'];
const soldFree = (o, s) => o.reduce((t, q) => t + (q.y >= (s ?? Y0) ? q.sold : 0), 0);

function warnings(p, pp, r, s, o) {
  const red = new Set(), why = [], start = o[0].btc, borrowing = state.path === 'borrow';
  if (borrowing) {
    const cap = p.borrow.maxLtv, mar = p.borrow.marginLtv, liq = p.borrow.liqLtv, room = 1 - cap / liq;
    if (cap >= liq) { red.add('oLtv'); red.add('oLiq'); why.push('Your borrowing cap is at or above the liquidation threshold.'); }
    else if (room < 0.77) { red.add('oLtv'); why.push(`At your cap, the pledged loan tranche survives up to a ${Math.floor(room * 100)}% price drop (2021–2022 fell 77%).`); }
    if (mar >= liq) { red.add('oMargin'); why.push(`Margin-call warning (${pct(mar)}) is set at or above liquidation (${pct(liq)}).`); }
    else if (cap >= mar) { red.add('oLtv'); red.add('oMargin'); why.push(`Your borrowing cap (${pct(cap)}) sits inside your ${pct(mar)} margin-call warning band.`); }
    else if (r.peakLtv >= mar && r.trancheLiqYear == null && r.failReason !== 'liquidated') {
      red.add('oMargin');
      why.push(`Peak pledged LTV (${pct(r.peakLtv)}) enters your ${pct(mar)} margin-call warning band.`);
    }
    if (r.peakLtv > 0 && r.crashMargin < 0.77) {
      red.add('rB');
      if (!red.has('oLtv')) why.push(`At peak leverage, the pledged loan survives a ${Math.floor(r.crashMargin * 100 + 1e-9)}% drop before liquidation.`);
    }
    if (r.trancheLiqYear != null) {
      why.push(`In ${r.trancheLiqYear}, drawdown liquidates the ${Math.round(p.borrow.pledge * 100)}% pledged tranche at ${pct(liq)} LTV — your ring-fenced cold vault survives and keeps you solvent.`);
    }
    const out = soldFree(o, s);
    if (out > 0.1 * start) { red.add('rA'); why.push(`Capping LTV still sells ${btcFmt(out)} of your bitcoin through ${YEND}.`); }
    for (let i = 1; i < o.length; i++) {
      const rate = M.toward(p.borrow.rate, p.borrow.rateEnd, p.borrow.rateYear, o[i].y, Y0);
      if (o[i].y > YEND - 3) break;
      if (o[i].loan > 0 && pp.trend[i] / pp.trend[i - 1] - 1 < rate) {
        red.add('oRate');
        why.push(`From ${o[i].y}, loan interest (${pct(rate)}) exceeds trend price growth, forcing gradual sales at your cap.`);
        break;
      }
    }
    if (s == null && r.failReason === 'liquidated') why.push(`In ${r.failYear}, drawdown pushes LTV past ${pct(liq)} and liquidates the loan.`);
  }
  const strcUsed = state.strcNow > 0 || state.path === 'strc' || p.strcSave > 0 || p.strategy.strc > 0;
  if (strcUsed && p.strc.rate > 0.12) { red.add('oDiv'); why.push('Dividend rate exceeds STRC\'s 12% peak rate through December 2026.'); }
  for (const id of RED) $(id).classList.toggle('warn', red.has(id));
  const list = $('simWarn'), html = why.map((t) => `<li>${t}</li>`).join('');
  if (list.innerHTML !== html) list.innerHTML = html;
}

let sunrise = null, rafId = 0;
function update() {
  labels();
  if (rafId) return;
  rafId = requestAnimationFrame(() => { rafId = 0; results(); });
}

function labels() {
  const p = paramsFor(state.strat);
  $('oAssets').textContent = p.assets ? money(p.assets) : 'Nothing';
  $('oEarn').textContent = p.earnings ? money(p.earnings) : 'Nothing';
  $('oSave').textContent = Math.round(p.save * 100) + '%';
  $('oStrcSave').textContent = el.strcSave.value + '%';
  const f1 = (x) => String(+(x * 100).toFixed(1)) + '%', ex = p.strategy.excess, toS = p.strcSave;
  const split = p.save > 0 ? `Of your pay: <b>${f1(p.save * (1 - toS) * ex)}</b>&nbsp;to&nbsp;bitcoin, <b class="s">${f1(p.save * toS)}</b>&nbsp;to&nbsp;STRC`
    + (ex < 1 ? `, ${f1(p.save * (1 - toS) * (1 - ex))}&nbsp;to&nbsp;shares, bonds and cash` : '') : '0% saved.';
  if ($('saveSplit').innerHTML !== split) $('saveSplit').innerHTML = split;
  $('oSpend').textContent = money(p.spend);
  $('oWallAmt').textContent = p.cashWall ? money(p.cashWall.amount) : 'None';
  $('oWallYear').textContent = el.wallYear.value;
  $('oInf').textContent = el.inf.value + '%';
  $('oPledge').textContent = el.pledge.value + '%';
  $('oRate').textContent = el.rate.value + '%';
  $('oLtv').textContent = el.ltv.value + '%';
  $('oMargin').textContent = el.margin.value + '%';
  $('oLiq').textContent = el.liq.value + '%';
  $('oShare').textContent = el.share.value + '%';
  $('oDiv').textContent = String(+(+el.div.value).toFixed(2)) + '%';
  $('oVol').textContent = +el.vol.value ? el.vol.value + '%' : 'None';
  [...Object.values(el), $('sBtc'), $('sStrcNow'), $('sBasis'), $('sCgt')].forEach(fill);

  $('sBtc').setAttribute('aria-valuetext', btcFmt(state.stack));
  $('sStrcNow').setAttribute('aria-valuetext', state.strcNow ? money(state.strcNow) : 'Nothing');
  for (const [input, out] of [[el.assets, 'oAssets'], [el.earn, 'oEarn'], [el.save, 'oSave'], [el.strcSave, 'oStrcSave'], [el.spend, 'oSpend'],
    [el.wallAmt, 'oWallAmt'], [el.wallYear, 'oWallYear'], [el.inf, 'oInf'], [el.pledge, 'oPledge'],
    [el.rate, 'oRate'], [el.ltv, 'oLtv'], [el.margin, 'oMargin'], [el.liq, 'oLiq'], [el.share, 'oShare'], [el.div, 'oDiv'], [el.vol, 'oVol']]) {
    input.setAttribute('aria-valuetext', $(out).textContent);
  }
  $('sBasis').setAttribute('aria-valuetext', money(state.basis));
  $('sCgt').setAttribute('aria-valuetext', String(+(state.cgt * 100).toFixed(2)) + '%');
  const E = state.asm.ease;
  $('infHint').textContent = `Annual rise in your real living costs through ${E.after}, easing toward ${pct(E.floor)} (${+E.halfLife.toFixed(1)}-yr half-life).`;
  $('ltvHint').textContent = 'Borrow up to this share of your pledged bitcoin\'s value; above it, sell pledged bitcoin to deleverage back to the cap.';
  $('pinPath').textContent = PATHS[state.path];
  $('advNow').textContent = PATHS[state.path];
  $('rateHint').textContent = `Converges linearly to the mortgage rate (${pct(state.asm.mortgageRate)}) by ${YEND} as bitcoin collateral markets mature.`;
  $('pathNote').textContent = swing() ? 'Stack chart and table trace the median path with 4-year cycle drawdowns.' : 'Stack chart and table trace the smooth deterministic path.';
  $('trendToday').textContent = money(M.powerLaw(Y0));
}

const say = (id, text) => { if ($(id).textContent !== text) $(id).textContent = text; };
const range = (id, mid, lo, hi) => { $(id).innerHTML = mid + (lo === hi ? '' : `<small>${lo} to ${hi} (10th–90th pct)</small>`); };

function results() {
  const bundle = getScenarioBundle(), cur = bundle[state.caseKey];
  const pp = cur.pp, paths = cur.paths;
  const oddsFor = (i, path = state.path) => M.odds(paramsFor(i, path), paths, SMAX);
  const p = paramsFor(state.strat), q = oddsFor(state.strat), s = q.nine, yrs = s == null ? null : s - Y0;
  const r = M.simulate(p, pp.price, s ?? Y0), o = r.rows, runOut = r.failYear;
  const noPay = !(p.earnings > 0), liquidated = r.failReason === 'liquidated';
  const far = M.lasts(paramsFor(state.strat, state.path, 2090), cur.farPaths, s ?? Y0);
  const until = (y) => (!isFinite(y) ? 'past 2090' : y <= Y0 ? 'this year' : String(y - 1));

  const verdict = !swing()
    ? (s === Y0 ? 'You could stop working today on the smooth trend.' : s != null ? `Free in ${s} on the smooth trend (${yrs} year${yrs > 1 ? 's' : ''} away).` : `Not free by ${SMAX} on this trend.`)
    : s === Y0 ? `You could stop working today in nine of ten paths, funded through ${YEND}.`
      : s != null ? `Free in ${s} across nine of ten paths (${yrs} year${yrs > 1 ? 's' : ''} from now).` + (q.half < s ? ` Median path: ${q.half === Y0 ? 'today' : q.half}.` : '')
        : noPay ? (far.middle <= Y0 ? 'Without active pay, current assets do not cover this year.' : `Living on assets from today: median runway reaches ${until(far.middle)}.`)
          : q.half != null ? `Not by ${SMAX} at 9-in-10 confidence. Median path reaches freedom in ${q.half}.`
            : `Not reached by ${SMAX} on the ${CASES[state.caseKey].name} branch.`;
  say('simVerdict', verdict);
  $('yNine').textContent = yearWord(s); $('yHalf').textContent = yearWord(q.half);
  $('yNine').classList.toggle('warn', s == null);
  $('lastsLabel').textContent = s == null ? 'If you stopped today, runway lasts until' : s === Y0 ? 'Stopping now, runway lasts until' : `Stopping in ${s}, runway lasts until`;
  $('yLasts').innerHTML = !swing() ? until(far.middle) : `${until(far.middle)}<small>median; ${until(far.bad)} in 1-in-10 downside</small>`;
  $('simYearBig').textContent = yearWord(s);
  $('pinYear').textContent = s == null ? `Not by ${SMAX} (9/10)` : `${s === Y0 ? 'Now' : s} (9/10)`;
  if (sunrise) sunrise.show(s, yrs);

  const end = o[YEND - Y0], at = s == null ? null : o[s - Y0], before = s != null && s > Y0 ? o[s - Y0 - 1] : null;
  const i45 = H45 - Y0;
  const net = M.netPercentilesAt(p, paths, s ?? Y0, i45);
  const pxs = paths.map((v) => v[i45]).sort((a, b) => a - b);
  const pxAt = (x) => pxs[Math.min(pxs.length - 1, Math.floor(x * pxs.length))];
  $('rToday').textContent = big(o[0].net);
  range('r2045', big(net.p50), big(net.p10), big(net.p90));
  range('rPx', big(pp.price2045), big(pxAt(0.1)), big(pxAt(0.9)));
  $('rShare').textContent = pct(pp.share2045);
  $('rTax').textContent = btcFmt(r.taxBtc);
  $('r2090').textContent = btcFmt(Math.max(0, end.btc - end.loan / end.price));
  let A, B;
  const hasStrcHold = state.strcNow > 0 || p.strcSave > 0 || p.strategy.strc > 0;
  if (state.path === 'borrow') {
    A = [`Bitcoin sold through ${YEND} at LTV cap`, btcFmt(soldFree(o, s))];
    const survTxt = r.peakLtv > 0
      ? Math.floor(r.crashMargin * 100 + 1e-9) + `% (${Math.floor(r.marginCallMargin * 100 + 1e-9)}% to call)`
      : 'No loan';
    B = ['Drawdown survival at peak LTV', survTxt];
  } else if (state.path === 'strc' || (state.strcNow > 0 && state.path === 'sell')) {
    const refRow = at || o[0];
    A = [at ? 'STRC position in freedom year' : 'STRC position today', refRow && refRow.strc > 0 ? big(refRow.strc) : '—'];
    const divYr = s ?? Y0;
    const divAt = M.toward(p.strc.rate, p.strc.rateEnd, p.strc.rateYear, divYr, Y0);
    B = [`STRC dividend in ${divYr} (${pct(divAt)} par, net)`, refRow && refRow.income > 0 ? big(refRow.income) : '—'];
  } else {
    A = ['Bitcoin sold in first free year', at ? btcFmt(at.sold) : '—'];
    B = [hasStrcHold && at && at.income > 0 ? 'First-year STRC dividend (net)' : 'Of that, sold for capital gains tax',
      hasStrcHold && at && at.income > 0 ? big(at.income) : (at ? btcFmt(at.taxBtc - (before ? before.taxBtc : 0)) : '—')];
  }
  $('rALabel').textContent = A[0]; $('rA').textContent = A[1];
  $('rBLabel').textContent = B[0]; $('rB').textContent = B[1];
  $('rB').classList.toggle('priv', state.path !== 'borrow');

  chart(o, s, runOut, liquidated);
  warnings(p, pp, r, s, o);
  thresholds(p, pp);
  renderLeverage(p, pp, paths, q, r, s, o);
  renderQuantumTimeline(bundle);

  document.querySelectorAll('#simStrats button').forEach((b) => {
    const i = +b.dataset.strat;
    b.querySelector('b').textContent = yearWord(i === state.strat ? s : oddsFor(i).nine);
  });
  if ($('simAdv').open) {
    document.querySelectorAll('#simPaths button').forEach((b) => {
      const k = b.dataset.path;
      b.querySelector('b').textContent = yearWord(k === state.path ? s : oddsFor(state.strat, k).nine);
    });
  } else {
    const activeBtn = document.querySelector(`#simPaths button[data-path="${state.path}"] b`);
    if (activeBtn) activeBtn.textContent = yearWord(s);
  }
}

const rate = (g) => (Math.abs(g) < 0.0005 ? '0%' : (g < 0 ? '−' : '') + String(+Math.abs(g * 100).toFixed(Math.abs(g) >= 0.1 ? 0 : 1)) + '%') + ' / yr';
function thresholds(p, pp) {
  const years = H45 - Y0, g = Math.pow(pp.price2045 / state.price, 1 / years) - 1;
  const now = Date.now(), past = M.PAST.map((h) => [h.year, Math.pow(state.price / h.price, 31557600000 / (now - Date.UTC(h.year, 11, 31))) - 1]);
  $('tPath').textContent = rate(g);
  $('tPathText').textContent = `implied bitcoin CAGR to 2045 on the ${CASES[state.caseKey].name} branch (historical: ${rate(past[0][1])} since ${past[0][0]}; ${rate(past[1][1])} since ${past[1][0]}).`;
  const need = M.growthToStop(p, state.price, SOON, swing(), PATHS_N / 4);
  $('tSoon').textContent = need == null ? '> 200% / yr' : rate(need);
  $('tSoonText').textContent = need === 0 ? `Reaches 9-in-10 freedom by ${SOON} with 0% bitcoin price growth.` : `bitcoin CAGR needed to reach 9-in-10 freedom in 10 years (${SOON}).`;
  const i = state.strat || 2, other = M.STRATEGIES[i], beat = M.growthToBeat(paramsFor(i), { ...paramsFor(0), strcSave: 0 }, state.price, H45), same = !(p.assets > 0) && !(p.save > 0);
  $('tBeatRow').hidden = beat == null || beat <= -0.3 || same;
  if (beat != null) {
    $('tBeat').textContent = rate(beat);
    $('tBeatText').textContent = `after-tax 2045 breakeven CAGR where ${other.name} outperforms holding fiat equities & bonds (Normie).`;
  }
}

function init() {
  Object.values(el).forEach((i) => i.addEventListener('input', () => {
    if (i === el.save) { state.saveOverride = +el.save.value / 100; syncStrategy(); }
    if (i === el.strcSave) { state.strcOverride = +el.strcSave.value / 100; syncStrategy(); }
    update();
  }));
  $('sRoc').addEventListener('change', update);
  $('simMath').addEventListener('toggle', () => { if ($('simMath').open) update(); });
  $('simAdv').addEventListener('toggle', () => { if ($('simAdv').open) update(); });
  $('sBtc').addEventListener('input', () => { state.stack = nice(btcFrom(+$('sBtc').value)); showBtc(); update(); });
  $('sStrcNow').addEventListener('input', () => { state.strcNow = nice(strcFrom(+$('sStrcNow').value)); showStrcNow(); update(); });
  $('sBasis').addEventListener('input', () => { state.basis = nice(basisFrom(+$('sBasis').value)); showBasis(); update(); });
  $('sCgt').addEventListener('input', () => { state.cgt = +$('sCgt').value / 100; showCgt(); update(); });

  const bad = (input, isBad) => { input.classList.toggle('bad', isBad); input.setAttribute('aria-invalid', String(isBad)); return isBad; };
  btcIn.addEventListener('input', () => {
    fit(btcIn);
    const v = parse(btcIn.value.replace(/btc/i, ''), false); if (bad(btcIn, !(v >= 0 && v <= 21e6))) return;
    state.stack = v; $('sBtc').value = btcTo(v); update();
  });
  btcIn.addEventListener('change', () => { bad(btcIn, false); showBtc(); });
  strcIn.addEventListener('input', () => {
    fit(strcIn);
    const v = parseStrcUsd(strcIn.value); if (bad(strcIn, !(v >= 0 && v <= 1e11))) return;
    state.strcNow = v; $('sStrcNow').value = strcTo(v); update();
  });
  strcIn.addEventListener('change', () => { bad(strcIn, false); showStrcNow(); });
  basisIn.addEventListener('input', () => {
    fit(basisIn);
    const v = parseMoneyUsd(basisIn.value); if (bad(basisIn, !(v >= 0))) return;
    state.basis = v; $('sBasis').value = basisTo(v); update();
  });
  basisIn.addEventListener('change', () => { bad(basisIn, false); showBasis(); });
  cgtIn.addEventListener('input', () => {
    fit(cgtIn);
    const v = parse(cgtIn.value, false); if (bad(cgtIn, !(v >= 0 && v <= 100))) return;
    state.cgt = v / 100; $('sCgt').value = Math.min(60, v); update();
  });
  cgtIn.addEventListener('change', () => { bad(cgtIn, false); showCgt(); });

  document.querySelectorAll('#simCur button').forEach((b) => b.addEventListener('click', () => {
    if (state.cur === b.dataset.cur) return;
    state.cur = b.dataset.cur;
    syncCurrency(); update();
  }));
  $('btnPrivacy').addEventListener('click', () => {
    state.privacy = !state.privacy;
    syncPrivacy();
  });

  document.querySelectorAll('#simStrats button').forEach((b) => b.addEventListener('click', () => { state.strat = +b.dataset.strat; syncStrategy(); update(); }));
  document.querySelectorAll('#simPaths button').forEach((b) => b.addEventListener('click', () => { state.path = b.dataset.path; syncPath(); update(); }));
  $('saveReset').addEventListener('click', () => { state.saveOverride = null; syncStrategy(); update(); el.save.focus(); });
  $('strcReset').addEventListener('click', () => { state.strcOverride = null; syncStrategy(); update(); el.strcSave.focus(); });
  document.querySelectorAll('#simModels button').forEach((b) => b.addEventListener('click', () => { state.model = b.dataset.model; syncCases(); priceHint(); update(); }));
  document.querySelectorAll('#simCases button').forEach((b) => b.addEventListener('click', () => selectCase(b.dataset.case)));

  // Quantum Scenario Timeline click & time-slice hover interactions
  $('simQtime').addEventListener('click', (e) => {
    const target = e.target.closest('[data-qcase]');
    if (target) selectCase(target.dataset.qcase);
  });
  const qtSvg = $('qtSvg');
  const scrubAt = (clientX) => {
    const rect = qtSvg.getBoundingClientRect();
    if (!(rect.width > 0)) return;
    const svgX = ((clientX - rect.left) / rect.width) * 880;
    const f = (svgX - QT_X0) / (QT_X1 - QT_X0);
    if (f < -0.02 || f > 1.04) { state.hoverYear = null; updateQtCursor(null); return; }
    const yr = Math.min(YEND, Math.max(Y0, Math.round(Y0 + f * (YEND - Y0))));
    if (state.hoverYear !== yr) { state.hoverYear = yr; updateQtCursor(yr); }
  };
  qtSvg.addEventListener('pointermove', (e) => scrubAt(e.clientX));
  qtSvg.addEventListener('pointerleave', () => { state.hoverYear = null; updateQtCursor(null); });

  px.addEventListener('input', () => {
    fit(px);
    const v = parseMoneyUsd(px.value);
    if (bad(px, !(v > 0))) { priceHint(true); return; }
    state.price = v; state.priceSource = 'user'; priceHint(); syncCases(); update();
  });
  px.addEventListener('change', () => { bad(px, false); showPrice(); priceHint(); });
  for (const [id, , set, d] of ASM) {
    const inp = $(id); if (!inp) continue;
    inp.addEventListener('input', () => {
      let v = parseFloat(inp.value); if (!isFinite(v)) return;
      v = Math.min(+inp.max, Math.max(+inp.min, v));
      set(state.asm, d === 'raw' ? v : v / 100); syncMixTotal();
      syncCases(); update();
    });
    inp.addEventListener('change', () => syncAssumptions());
  }
  $('asmReset').addEventListener('click', () => {
    state.asm = M.defaultAssumptions();
    syncAssumptions(); syncCases(); priceHint(); update();
  });

  const grid = document.querySelector('.sim-grid'), view = document.querySelector('.sim-view');
  const pin = () => grid.classList.toggle('pinned', window.innerWidth >= 960 && view.offsetHeight + 32 <= window.innerHeight);
  new ResizeObserver(pin).observe(view);
  window.addEventListener('resize', pin);

  $('xStart').textContent = Y0; $('xMid').textContent = Math.round((Y0 + YEND) / 2);
  showPrice(); showBtc(); showStrcNow(); showBasis(); showCgt();
  syncCurrency(); syncPrivacy(); syncStrategy(); syncCases(); syncPath(); syncAssumptions(); priceHint();
  results(); pin();
  fetchLive();
  startScene();
}

// Race both public price feeds in parallel + fetch live FX rates; never lock out the UI if offline or rate-limited.
const SOURCES = [
  ['https://mempool.space/api/v1/prices', (j) => +j.USD],
  ['https://api.coinbase.com/v2/prices/BTC-USD/spot', (j) => +j.data.amount],
];
async function fetchJson(url) {
  const ctl = window.AbortController ? new AbortController() : null, timer = setTimeout(() => ctl && ctl.abort(), 3500);
  try {
    const r = await fetch(url, ctl ? { signal: ctl.signal } : {});
    if (!r.ok) throw new Error('HTTP ' + r.status);
    return await r.json();
  } finally { clearTimeout(timer); }
}
async function fetchOne([url, read]) {
  const usd = read(await fetchJson(url));
  if (!(usd > 0)) throw new Error('Invalid USD');
  return Math.round(usd);
}
async function fetchFx() {
  try {
    const j = await fetchJson('https://api.coinbase.com/v2/exchange-rates?currency=USD');
    const cad = +j?.data?.rates?.CAD, eur = +j?.data?.rates?.EUR;
    if (cad > 0 && eur > 0) {
      state.fxRates = { USD: 1, CAD: cad, EUR: eur };
      try { sessionStorage.setItem('sim_fx_usd', JSON.stringify(state.fxRates)); } catch {}
      if (state.cur !== 'USD') { syncCurrency(); update(); }
    }
  } catch {}
}
async function fetchLive() {
  fetchFx();
  try {
    const usd = await Promise.any(SOURCES.map(fetchOne));
    state.live = 'ok';
    try { sessionStorage.setItem('sim_btc_usd', String(usd)); } catch {}
    if (state.priceSource !== 'user') {
      const changed = state.price !== usd;
      state.price = usd; state.priceSource = 'live'; showPrice(); syncCases();
      if (changed) update();
    }
  } catch {
    if (state.live !== 'ok') state.live = 'failed';
  }
  priceHint();
}

function startScene() {
  const box = $('simScene');
  const near = new IntersectionObserver((es) => {
    if (!es.some((e) => e.isIntersecting)) return;
    near.disconnect();
    buildScene(box);
  }, { rootMargin: '600px 0px' });
  near.observe(box);
}
async function buildScene(box) {
  try { sunrise = await createSunrise($('simCanvas')); } catch (e) { console.warn('Sunrise scene unavailable:', e); box.classList.add('no-3d'); return; }
  const size = () => sunrise.resize(box.clientWidth, box.clientHeight, Math.min(window.devicePixelRatio || 1, 1.5));
  size();
  window.addEventListener('resize', size);
  update();
  let visible = false;
  const run = () => (visible && !document.hidden ? sunrise.start() : sunrise.stop());
  new IntersectionObserver((es) => { visible = es[es.length - 1].isIntersecting; run(); }, { threshold: 0.02 }).observe(box);
  document.addEventListener('visibilitychange', run);
  box.classList.add('ready');
  if (new URLSearchParams(location.search).has('debug')) window.__sunrise = sunrise;
}

if (!new URLSearchParams(location.search).has('capture')) init();

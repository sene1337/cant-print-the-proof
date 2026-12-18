// Boot: load the song timing and the chain, build the stages, then either play live or serve frames to the renderer.
// The film's code is imported only where it runs (a phone never loads it: fewer files to fetch, parse, or fail).
import { Chain } from './chain.js';
import { fmtInt } from './util.js';

let drawHud = null, ready = false;
async function filmModules() {
  const [film, timing, tex, hud, story, look, gold, paper, proof] = await Promise.all([import('./film.js'), import('./timing.js'),
    import('./tex.js'), import('./hud.js'), import('./story.js'), import('./lookdev.js'), import('./stages/gold.js'),
    import('./stages/paper.js'), import('./stages/proof.js')]);
  drawHud = hud.drawHud;
  return { Film: film.Film, Timing: timing.Timing, preload: tex.preload, buildStory: story.buildStory, loadSections: story.loadSections,
    FAILED: story.FAILED, lookShots: look.lookShots, goldStage: gold.goldStage, paperStage: paper.paperStage, proofStage: proof.proofStage };
}

const params = new URLSearchParams(location.search);
const CAPTURE = params.has('capture');
const BASE = './';
// Phones and tablets play the rendered film instead of drawing it live: building every scene at load takes about
// 2 GB of canvas and texture memory, and iOS Safari closes a tab that size before it can play. ?live=1 overrides.
const PHONE = !CAPTURE && !params.has('live') && (navigator.maxTouchPoints > 1 || window.matchMedia('(pointer: coarse)').matches);
const PHONE_VIDEO = `${BASE}media/film-720p.mp4`;

async function boot() {
  if (CAPTURE) document.body.classList.add('capture');
  if (PHONE) {
    const chain = await Chain.load(`${BASE}data/chain.json`);
    phoneText();
    player(null, chain, null, document.getElementById('hud'), 0, 0);
    return;
  }
  const { Film, Timing, preload, buildStory, loadSections, FAILED, lookShots, goldStage, paperStage, proofStage } = await filmModules();
  const [timing, chain] = await Promise.all([Timing.load(`${BASE}data/timing.json`), Chain.load(`${BASE}data/chain.json`)]);
  const dbg = (m) => { if (params.has('debug')) console.log('[boot]', m, (performance.now() / 1000).toFixed(2)); };
  // Live: show how far loading has got on the Play button, and give the page a frame to paint it between steps.
  const label = document.getElementById('playLabel');
  let done = 0, steps = 14;
  const step = async () => {
    done++;
    if (CAPTURE || !label) return;
    label.textContent = `Loading the film · ${Math.min(99, Math.round((100 * done) / steps))}%`;
    await new Promise((r) => requestAnimationFrame(() => r()));
  };
  dbg('data');
  await preload(BASE);
  dbg('preload'); await step();

  const gl = document.getElementById('gl');
  const hud = document.getElementById('hud');
  const stageEl = document.getElementById('stage');
  // A page loaded with no room to draw (a hidden frame) starts at 1280x720 until it gets a size.
  const W = CAPTURE ? Number(params.get('w') || 1920) : stageEl.clientWidth || 1280;
  const H = CAPTURE ? Number(params.get('h') || 1080) : stageEl.clientHeight || 720;
  const quality = CAPTURE ? 'offline' : (params.get('q') || 'high');
  const pr = CAPTURE ? 1 : Math.min(window.devicePixelRatio || 1, 1.5);
  const film = new Film({ canvas: gl, timing, chain, width: W, height: H, quality, pixelRatio: pr });
  film.addStage('gold', await goldStage(film)); dbg('gold'); await step();
  film.addStage('paper', await paperStage(film)); dbg('paper'); await step();
  film.addStage('proof', await proofStage(film)); dbg('proof'); await step();
  const sections = await loadSections();
  steps = done + Object.keys(sections).length + 2;
  for (const [name, mod] of Object.entries(sections)) {
    try {
      for (const [id, build] of Object.entries(mod.stages || {})) {
        if (film.stages.has(id)) throw new Error(`stage id ${id} from ${name} is already taken`);
        film.addStage(id, await build(film));
      }
    } catch (e) {
      console.error(`section ${name} stages failed:`, e);
      FAILED[name] = String(e && e.stack || e);
      sections[name] = { stages: {}, shots: () => {} };
    }
    dbg(name); await step();
  }
  film.setShots(params.has('look') ? lookShots() : buildStory(timing, sections)); dbg('story');
  window.__failed = FAILED;

  const hg = hud.getContext('2d');
  const sizeHud = () => { hud.width = Math.round(W * (CAPTURE ? 1 : pr)); hud.height = Math.round(H * (CAPTURE ? 1 : pr)); };
  sizeHud();

  await step();
  // Warm every stage once so shaders compile before the first real frame.
  for (const s of film.shots.filter((s, i, a) => a.findIndex((x) => x.stage === s.stage) === i)) film.render(s.t + 0.01);

  dbg('warm');
  if (CAPTURE) {
    const out = document.createElement('canvas');
    out.width = W; out.height = H;
    const og = out.getContext('2d');
    window.__film = film;
    window.__frame = (t, q = 0.92, withHud = true) => {
      film.render(t, Math.round(t * 30));
      og.drawImage(gl, 0, 0, W, H);
      if (withHud) {
        const shot = film.shotAt(t);
        const a = shot.fx?.hud ?? 1;
        drawHud(hg, hud.width, hud.height, chain, t, { alpha: a });
        og.drawImage(hud, 0, 0, W, H);
      }
      return out.toDataURL('image/jpeg', q);
    };
    window.__ready = true;
    return;
  }
  window.__film = film;
  player(film, chain, hg, hud, W, H);
}

// On a phone the page says what it plays: the same film, rendered from this code.
function phoneText() {
  const fine = document.getElementById('fine');
  if (fine) fine.textContent = 'Rendered frame by frame from this page’s own code. Sound on.';
  const made = document.getElementById('madeText');
  if (made) made.textContent = 'On a computer, there is no video file on this page: the film is over fourteen thousand lines of JavaScript that draw each frame with three.js as the song plays, on your own graphics chip. The same code, run frame by frame, renders the video file, and that file is what plays on phones and tablets, because drawing the film live needs more memory than a phone browser gives a page. The blocks are the same either way, and you can verify them below. The coins are photographed museum pieces, all public domain. The song was generated with ElevenLabs Music.';
}

// film: the live film (a computer), or null: the rendered file plays in a <video> (a phone or tablet).
function player(film, chain, hg, hud, W, H) {
  const $ = (id) => document.getElementById(id);
  let audio;
  if (film) {
    audio = new Audio(`${BASE}media/song.mp3`);
    audio.preload = 'auto';
  } else {
    audio = $('vid');
    audio.src = PHONE_VIDEO;
    audio.preload = 'metadata';
    $('gl').hidden = true;
    hud.hidden = true;
  }
  const playBtn = $('play'), label = $('playLabel'), cover = $('cover'), poster = $('poster'), ui = $('ui');
  const pauseBtn = $('pause'), scrub = $('scrub'), fill = $('scrubFill'), clock = $('clock');
  const dur = film ? film.T.duration : chain.n / chain.fps;
  let running = false;
  let lastAudioT = 0, lastWall = performance.now();

  playBtn.disabled = false;
  label.textContent = 'Play';

  // Song time, smoothed between the audio element's coarse updates.
  const now = () => {
    if (audio.paused) return audio.currentTime;
    if (audio.currentTime !== lastAudioT) { lastAudioT = audio.currentTime; lastWall = performance.now(); }
    return Math.min(dur, lastAudioT + (performance.now() - lastWall) / 1000);
  };
  const fmt = (x) => `${Math.floor(x / 60)}:${String(Math.floor(x % 60)).padStart(2, '0')}`;

  // Adaptive quality: if frames are slow, drop resolution, then depth of field.
  let pr = Math.min(window.devicePixelRatio || 1, 1.5);
  let slow = 0, level = 0, lastFrame = 0;
  function adapt(dt) {
    if (!film) return;
    if (dt > 0 && dt < 250) slow = slow * 0.95 + (dt > 26 ? 1 : 0) * 0.05;
    if (slow > 0.6 && level < 3) {
      level++;
      slow = 0;
      if (level === 1) pr = Math.min(pr, 1);
      if (level === 2) film.bokeh.enabled = false, film.quality = 'low';
      if (level === 3) pr = 0.75;
      resize();
    }
  }
  function resize() {
    const el = $('stage');
    if (!film || !el.clientWidth || !el.clientHeight) return;
    film.setSize(el.clientWidth, el.clientHeight, pr);
    hud.width = Math.round(el.clientWidth * pr); hud.height = Math.round(el.clientHeight * pr);
  }
  window.addEventListener('resize', resize);
  resize();

  function draw() {
    const t = now();
    if (film) {
      film.render(t);
      const shot = film.shotAt(t);
      drawHud(hg, hud.width, hud.height, chain, t, { alpha: shot.fx?.hud ?? 1 });
    }
    fill.style.width = `${(t / dur) * 100}%`;
    scrub.setAttribute('aria-valuenow', Math.round(t));
    clock.textContent = fmt(t);
  }
  // While the player is scrolled out of view the song plays on, but the film is not drawn.
  let onScreen = true;
  new IntersectionObserver((es) => { onScreen = es[es.length - 1].isIntersecting; }).observe($('stage'));
  function loop(ts) {
    if (!running) return;
    if (onScreen) { adapt(ts - lastFrame); draw(); }
    lastFrame = ts;
    requestAnimationFrame(loop);
  }
  function start() {
    if (running) return;
    running = true;
    lastFrame = performance.now();
    requestAnimationFrame(loop);
  }

  async function play() {
    if (!film) audio.hidden = false;
    try { await audio.play(); } catch (e) { label.textContent = 'Tap to play'; return; }
    cover.classList.add('gone');
    poster.classList.add('gone');
    ui.hidden = false;
    pauseBtn.classList.remove('paused'); pauseBtn.setAttribute('aria-label', 'Pause');
    start();
  }
  function toggle() {
    if (audio.paused) play();
    else { audio.pause(); pauseBtn.classList.add('paused'); pauseBtn.setAttribute('aria-label', 'Play'); }
  }
  playBtn.addEventListener('click', play);
  pauseBtn.addEventListener('click', toggle);
  const seekTo = (x) => {
    audio.currentTime = Math.max(0, Math.min(dur - 0.05, x));
    lastAudioT = audio.currentTime; lastWall = performance.now();
    if (!running) { if (!film) audio.hidden = false; cover.classList.add('gone'); poster.classList.add('gone'); ui.hidden = false; start(); }
    if (audio.paused) draw();
  };
  const seekEvent = (e) => { const r = scrub.getBoundingClientRect(); seekTo(((e.clientX - r.left) / r.width) * dur); };
  scrub.addEventListener('pointerdown', (e) => { seekEvent(e); scrub.setPointerCapture(e.pointerId); });
  scrub.addEventListener('pointermove', (e) => { if (e.buttons) seekEvent(e); });
  scrub.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowRight') { seekTo(audio.currentTime + 5); e.preventDefault(); }
    if (e.key === 'ArrowLeft') { seekTo(audio.currentTime - 5); e.preventDefault(); }
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === ' ' && !['BUTTON', 'INPUT', 'A'].includes(document.activeElement?.tagName)) { e.preventDefault(); toggle(); }
  });
  audio.addEventListener('ended', () => {
    running = false;
    cover.classList.remove('gone');
    label.textContent = 'Play again';
    $('fine').textContent = 'Every frame you just watched is a mined block. Scroll down to verify them.';
  });
  // "0:44 in the film" links jump the film to the scene that shows the idea.
  ready = true;
  if (wanted != null) seekTo(wanted);
  document.querySelectorAll('[data-seek]').forEach((a) => a.addEventListener('click', (e) => {
    e.preventDefault();
    $('stage').scrollIntoView({ behavior: 'smooth', block: 'start' });
    seekTo(Number(a.dataset.seek));
    if (audio.paused) play();
  }));

  // Print or prove.
  let printed = 0;
  $('printBtn').addEventListener('click', () => {
    const t0 = performance.now();
    printed += 1e9;
    const ms = performance.now() - t0;
    $('printOut').textContent = `${fmtInt(printed)} notes`;
    $('printNote').textContent = `Took ${(ms / 1000).toFixed(3)} seconds and cost nothing. Each note you already had is now worth a little less.`;
  });
  let worker = null;
  $('proveBtn').addEventListener('click', () => {
    if (worker) return;
    const btn = $('proveBtn'), list = $('mined');
    btn.disabled = true;
    list.innerHTML = '';
    worker = new Worker(new URL('./miner.js', import.meta.url), { type: 'module' });
    const last = chain.hash(chain.n - 1);
    worker.postMessage({ prevHex: last, songHex: chain.song_sha256, index: chain.n, count: 21, fps: chain.fps, bits: chain.bits });
    worker.onmessage = async (e) => {
      const m = e.data;
      if (m.tries) $('proveOut').textContent = `${fmtInt(m.tries)} hashes`;
      if (m.block) {
        const li = document.createElement('li');
        const z = m.block.hash.match(/^0*/)[0];
        li.innerHTML = `<span>#${fmtInt(m.block.i)}</span><span class="h"><span class="z">${z}</span>${m.block.hash.slice(z.length, 40)}…</span>`;
        list.appendChild(li);
        list.scrollTop = list.scrollHeight;
      }
      if (m.done) {
        worker.terminate(); worker = null;
        btn.disabled = false; btn.textContent = 'Mine them again';
        const secs = m.ms / 1000, rate = m.tries / Math.max(secs, 1e-3);
        let text = `Your browser tried ${fmtInt(m.tries)} nonces in ${secs.toFixed(2)} s to add 21 blocks. Anyone who presses this button finds exactly these 21 blocks: proof has one answer.`;
        $('proveNote').textContent = text;
        try {
          const ctl = new AbortController();
          const timer = setTimeout(() => ctl.abort(), 4000);
          const r = await fetch('https://mempool.space/api/v1/mining/hashrate/3d', { signal: ctl.signal });
          clearTimeout(timer);
          const d = (await r.json()).currentDifficulty;
          if (d > 0) {
            const years = (d * 4294967296) / rate / 31557600;
            const words = years > 1e9 ? `${(years / 1e9).toFixed(1)} billion years` : years > 1e6 ? `${(years / 1e6).toFixed(1)} million years` : `${fmtInt(years)} years`;
            text += ` Bitcoin's own puzzle is far harder: at this speed, your browser alone would need about ${words} to find one Bitcoin block.`;
            $('proveNote').textContent = text;
          }
        } catch (err) { /* offline or blocked: skip the comparison */ }
      }
    };
  });

  $('nBlocks').textContent = fmtInt(chain.n);
  $('nHashes').textContent = fmtInt(chain.total_hashes);
  const vb = $('verifyBtn'), vo = $('verifyOut');
  vb.addEventListener('click', async () => {
    vb.disabled = true;
    vo.textContent = 'Hashing the song file…';
    const t0 = performance.now();
    const r = await chain.verifyAll(`${BASE}media/song.mp3`, (d, n) => { vo.textContent = `Checking block ${fmtInt(d)} of ${fmtInt(n)}…`; });
    const secs = ((performance.now() - t0) / 1000).toFixed(1);
    vo.innerHTML = '';
    const line = (txt, ok) => { const s = document.createElement('span'); if (ok) s.className = 'ok'; s.textContent = txt + '\n'; vo.appendChild(s); };
    line(`${r.songOk ? '✓' : '✗'} The song file's SHA-256 ${r.songOk ? 'matches' : 'does not match'} the commitment in every block: ${r.songHex.slice(0, 16)}…`, r.songOk);
    line(r.bad < 0 ? `✓ All ${fmtInt(r.n)} blocks hash below the target and link to the block before (${secs} s).` : `✗ Block ${r.bad} failed.`, r.bad < 0);
    line(`✓ The first block links to Bitcoin's genesis block ${chain.genesis.slice(0, 20)}…`, true);
    line(`Work behind this film: ${fmtInt(r.hashes)} SHA-256d attempts.`);
    vb.disabled = false;
  });
}

const VIDEO_URL = 'https://github.com/sene1337/cant-print-the-proof/releases/latest';

// The film sits below the simulator, so its scenes are built only when the visitor gets near it, or asks for a moment of it.
function start() {
  if (start.done) return;
  start.done = true;
  boot().catch(failed);
}
let wanted = null; // a "0:44 in the film" link pressed before the film was ready
if (CAPTURE) start();
else {
  new IntersectionObserver((es, io) => { if (es.some((e) => e.isIntersecting)) { io.disconnect(); start(); } }, { rootMargin: '900px 0px' }).observe(document.getElementById('stage'));
  document.querySelectorAll('[data-seek]').forEach((a) => a.addEventListener('click', () => { if (!ready) { wanted = Number(a.dataset.seek); start(); } }));
}

function failed(e) {
  console.error(e);
  window.__error = String(e && e.stack || e);
  if (CAPTURE) return;
  // No live film on this device (no WebGL2, or it failed): offer the video file instead.
  const label = document.getElementById('playLabel');
  const btn = document.getElementById('play');
  const fine = document.getElementById('fine');
  if (btn && label) {
    label.textContent = 'Watch the video file';
    btn.disabled = false;
    btn.addEventListener('click', () => { location.href = VIDEO_URL; });
  }
  if (fine) fine.textContent = 'This browser can’t draw the film live, so here is the rendered version.';
}

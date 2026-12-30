#!/usr/bin/env node
// GFX-00 · Banco gráfico reproducible. Abre el juego de desarrollo en el Chrome del sistema (perfil TEMPORAL: ninguna partida
// guardada) con la GPU real, y mide seis escenarios fijos andando con teclas reales. Nada de src/ lo importa ni cambia por él:
// engancha los eventos de Phaser, las llamadas WebGL y lifesim.perf() desde fuera. Azar con semilla, mismo día, hora y tiempo.
//
//   npm run bench:gfx                              los dos perfiles, tres pasadas de 10 s por escenario
//   npm run bench:gfx -- --profile=desktop         o mobile (390×844 a 3x, táctil, calidad media, CPU frenada 4×: NO es un móvil)
//   npm run bench:gfx -- --only=lluvia,metro --runs=1 --seconds=5
//   --quality=low|medium|high   --cpu=N (freno de CPU)   --software (SwiftShader: sólo para comprobar que arranca, no mide)
//   --ab                      además, quieto y tres segundos cada vez: el coste sin LightDepth, sin mapa de luz y sin lluvia
//   --out=archivo.json (por defecto .autodev/gfx/<fecha>.json)   --port=5206   --shots (una captura por escenario)
//
// Lo que no se puede medir sale null y «n/d», nunca un cero ni una estimación.
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { cpus, release, tmpdir, totalmem } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import { costStats, frameStats, meets, medianOf } from './gfx-stats.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const argv = process.argv.slice(2);
const opt = (k) => argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3);
const flag = (k) => argv.includes(`--${k}`);
const PORT = Number(opt('port') ?? 5206);
const RUNS = Number(opt('runs') ?? 3);
const SECONDS = Number(opt('seconds') ?? 10);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const DRY = { rain: 0, cloud: 0.1, celsius: 20, wet: 0 };

/** Día (1 = lunes), hora y tile de salida; `keys`, hacia dónde se anda, de ida y vuelta. */
export const SCENARIOS = [
  { id: 'mediodia', title: 'Vallesco al mediodía', loc: 'district', at: [41, 46], day: 3, hour: 12, minute: 0, weather: DRY, keys: ['D', 'A'] },
  { id: 'lluvia', title: 'Vallesco de noche con lluvia intensa', loc: 'district', at: [41, 46], day: 3, hour: 22, minute: 0, weather: { rain: 0.95, cloud: 1, celsius: 11, wet: 1 }, keys: ['D', 'A'] },
  { id: 'metro', title: 'Metro en hora punta', loc: 'vallesco-station', at: [14, 9], day: 3, hour: 8, minute: 15, weather: DRY, keys: ['D', 'A'] },
  { id: 'decathlon', title: 'Decathlon con alta ocupación', loc: 'decathlon-tienda', at: null, day: 6, hour: 18, minute: 0, weather: DRY, keys: ['W', 'S'] },
  { id: 'canal', title: 'Ribera Norte junto al canal', loc: 'ribera', at: [28, 23], day: 3, hour: 17, minute: 0, weather: DRY, keys: ['D', 'A'] },
  { id: 'anochecer', title: 'Calle del Carmen al anochecer', loc: 'district', at: [92, 50], day: 5, hour: 20, minute: 0, weather: DRY, keys: ['D', 'A'] },
];
const PROFILES = {
  desktop: { width: 1920, height: 1080, dpr: 1, mobile: false, cpu: 1, target: 60 },
  mobile: { width: 390, height: 844, dpr: 3, mobile: true, cpu: 4, target: 30 },
};

// ------------------------------------------------------------------ dentro de la página, antes que el juego
/** Azar con semilla y contadores en el prototipo de WebGL (el juego usa WebGL 1). Sólo cuenta: no cambia ninguna llamada. */
function inject() {
  let s = 0x9e3779b9;
  Math.random = () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const gl = (window.__gl = { draws: 0, targets: 0, uploads: 0, bytes: new Map(), bound: null, ctx: null });
  window.__reseed = (n) => { s = n | 0; };
  for (const proto of [window.WebGLRenderingContext, window.WebGL2RenderingContext].filter(Boolean).map((c) => c.prototype)) {
    const wrap = (name, before) => { const f = proto[name]; if (f) proto[name] = function (...a) { before(this, a); return f.apply(this, a); }; };
    for (const n of ['drawArrays', 'drawElements']) wrap(n, (c) => { gl.draws++; gl.ctx = c; });
    wrap('bindFramebuffer', () => { gl.targets++; });
    wrap('bindTexture', (_c, a) => { gl.bound = a[1]; });
    // Tamaño de cada textura viva, RGBA de 8 bits: lo que reserva el juego, no lo que diga el controlador.
    wrap('texImage2D', (_c, a) => { gl.uploads++; const src = a[5]; const [w, h] = a.length >= 9 ? [a[3], a[4]] : [src?.width ?? 0, src?.height ?? 0]; if (gl.bound) gl.bytes.set(gl.bound, w * h * 4); });
    wrap('deleteTexture', (_c, a) => { gl.bytes.delete(a[0]); });
  }
}

/** Con el juego ya montado: los relojes de cada fotograma y de cada sistema de la escena. */
async function hook() {
  const B = (window.__bench = { on: false, frames: [], update: [], render: [], draws: [], targets: [], uploads: [], gpu: [], parts: {}, gpuOk: false });
  const E = lifesim.game.events;
  const gl = window.__gl;
  const timed = (owner, name, label) => {
    const f = owner[name];
    if (typeof f !== 'function' || f.__bench) return;
    const g = function (...a) { if (window.__skip === label) return undefined; if (!B.on) return f.apply(this, a); const t = performance.now(); try { return f.apply(this, a); } finally { const p = (B.parts[label] ??= { ms: 0, max: 0, n: 0 }); const d = performance.now() - t; p.ms += d; p.max = Math.max(p.max, d); p.n++; } };
    g.__bench = true;
    owner[name] = g;
  };
  // Las que se crean una vez por módulo, en su clase; las de la escena, al entrar en cada sitio (__wrapScene).
  const { LightDepth } = await import('/src/world/LightDepth.ts');
  const { HdCache } = await import('/src/world/HdCache.ts');
  timed(LightDepth.prototype, 'compose', 'LightDepth.compose');
  timed(HdCache.prototype, 'pump', 'HdCache.pump');
  window.__wrapScene = () => {
    const W = lifesim.game.scene.getScene('World');
    for (const k of ['metro', 'crowd', 'street', 'traffic', 'bikes', 'weatherView', 'lighting', 'water', 'atmosphere', 'ambience', 'wildlife', 'signals', 'trafficView', 'cyclistView', 'litterView', 'popUps']) {
      const o = W[k];
      if (!o) continue;
      for (const m of ['update', 'sync', 'tick', 'relight', 'paintLightmap']) if (typeof o[m] === 'function') timed(o, m, `${k}.${m}`);
    }
    for (const v of W.crowdViews) timed(v, 'sync', 'crowdViews.sync');
    timed(W, 'placeCharacters', 'placeCharacters');
  };
  const ctx = lifesim.game.renderer.gl;
  const ext = ctx?.getExtension('EXT_disjoint_timer_query') ?? null;
  B.gpuOk = !!ext;
  const waiting = [];
  let query = null, last = 0, t0 = 0, t1 = 0, d0 = 0, f0 = 0, u0 = 0;
  E.on('prestep', () => {
    const now = performance.now();
    if (B.on && last) B.frames.push(now - last);
    last = B.on ? now : 0;
    t0 = now; d0 = gl.draws; f0 = gl.targets; u0 = gl.uploads;
  });
  E.on('poststep', () => {
    t1 = performance.now();
    if (B.on && ext && waiting.length < 8) { query = ext.createQueryEXT(); ext.beginQueryEXT(ext.TIME_ELAPSED_EXT, query); }
  });
  E.on('postrender', () => {
    const t2 = performance.now();
    if (query) { ext.endQueryEXT(ext.TIME_ELAPSED_EXT); waiting.push(query); query = null; }
    while (waiting.length && ext.getQueryObjectEXT(waiting[0], ext.QUERY_RESULT_AVAILABLE_EXT)) {
      const q = waiting.shift();
      const ns = ext.getQueryObjectEXT(q, ext.QUERY_RESULT_EXT);
      if (B.on && !ctx.getParameter(ext.GPU_DISJOINT_EXT)) B.gpu.push(ns / 1e6);
      ext.deleteQueryEXT(q);
    }
    if (!B.on || !t0) return;
    B.update.push(t1 - t0); B.render.push(t2 - t1); B.draws.push(gl.draws - d0); B.targets.push(gl.targets - f0); B.uploads.push(gl.uploads - u0);
  });
  const dbg = ctx?.getExtension('WEBGL_debug_renderer_info');
  return { gpu: dbg ? ctx.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : null, gpuTimer: B.gpuOk, canvas: `${lifesim.game.scale.width}×${lifesim.game.scale.height}`, quality: lifesim.quality().level, agent: navigator.userAgent.match(/Chrome\/[\d.]+/)?.[0] ?? null };
}

/** Va al sitio y cronometra la carga: hasta `create`, hasta el primer fotograma pintado y hasta tener a la gente con su acabado. */
async function enter(sc) {
  const S = lifesim.services, W = lifesim.game.scene.getScene('World');
  const { forceWeather } = await import('/src/systems/Weather.ts');
  const { getLocation, getSpawn } = await import('/src/systems/LocationSystem.ts');
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  forceWeather(sc.weather);
  window.__reseed(sc.day * 1000 + sc.hour);
  S.state.setClock(sc.day, sc.hour, sc.minute);
  let tile = sc.at && { tx: sc.at[0], ty: sc.at[1] };
  if (!tile) { const p = getSpawn(getLocation(sc.loc), 'entry'); tile = { tx: p.tx, ty: p.ty }; }
  const t = { create: 0, first: 0, settled: null, worst: 0 };
  const t0 = performance.now();
  let last = t0;
  const frame = () => { const now = performance.now(); if (!t.first && t.create) t.first = now - t0; t.worst = Math.max(t.worst, now - last); last = now; };
  W.events.once('create', () => { t.create = performance.now() - t0; });
  lifesim.game.events.on('postrender', frame);
  W.teleport(sc.loc, tile, 'down');
  for (let i = 0; i < 400 && !t.first; i++) await wait(25);
  window.__wrapScene();
  for (let i = 0; i < 400; i++) { if (lifesim.hd.pending === 0) { t.settled = performance.now() - t0; break; } await wait(25); }
  lifesim.game.events.off('postrender', frame);
  return t;
}
async function quiet() {
  const S = lifesim.services;
  if (S.state.agenda.tour === 'new' && S.dialogue.isOpen) S.dialogue.choose(1);
  for (let i = 0; i < 20 && S.dialogue.isOpen; i++) { S.dialogue.close(); await new Promise((r) => setTimeout(r, 60)); }
  S.clock.release?.(); S.clock.setPaused(false);
}
/** Una capa apagada (o ninguna) para comparar; devuelve si existe en este sitio. */
async function layer(name) {
  const W = lifesim.game.scene.getScene('World');
  const { LightDepth } = await import('/src/world/LightDepth.ts');
  const { layers } = LightDepth.of(W), map = W.lighting?.lightmap ?? null;
  window.__skip = name === 'luces' ? 'LightDepth.compose' : null;
  if (name === 'luces') { layers?.add.setVisible(false); layers?.normal.setVisible(false); }
  map?.setVisible(name !== 'mapa');
  for (const d of W.weatherView?.drops ?? []) d.img.setAlpha(1);
  window.__skipRain = name === 'lluvia';
  if (W.weatherView && !W.weatherView.__ab) { const f = W.weatherView.update; W.weatherView.__ab = true; W.weatherView.update = function (...a) { if (window.__skipRain) { for (const d of this.drops) d.img.setVisible(false); for (const b of this.bursts) b.img.setVisible(false); return; } return f.apply(this, a); }; }
  return name === 'todo' || (name === 'luces' ? !!layers : name === 'mapa' ? !!map : (W.weatherView?.drops.length ?? 0) > 0);
}
function begin() {
  Object.assign(window.__bench, { frames: [], update: [], render: [], draws: [], targets: [], uploads: [], gpu: [], parts: {} });
  const p = lifesim.game.scene.getScene('World').player;
  window.__from = [p.x, p.y]; window.__far = 0;
  window.__track = setInterval(() => { window.__far = Math.max(window.__far, Math.hypot(p.x - window.__from[0], p.y - window.__from[1])); if (lifesim.services.dialogue.isOpen) { window.__talks = (window.__talks ?? 0) + 1; lifesim.services.dialogue.close(); } }, 200);
  window.__talks = 0;
  window.__bench.on = true;
}
function end() {
  const B = window.__bench;
  B.on = false;
  clearInterval(window.__track);
  const W = lifesim.game.scene.getScene('World'), cam = W.cameras.main, v = cam.worldView;
  let drawn = 0, outside = 0, hidden = 0;
  for (const o of W.children.list) {
    if (!o.willRender?.(cam)) { hidden++; continue; }
    // Graphics y lo que no sabe su tamaño cubre el mapa: cuenta como dentro.
    const b = o.getBounds && o.type !== 'Graphics' ? o.getBounds() : null;
    if (b && (b.right < v.x || b.x > v.right || b.bottom < v.y || b.y > v.bottom)) outside++; else drawn++;
  }
  const rain = W.weatherView;
  const { bytes } = window.__gl;
  return {
    ...B, on: undefined,
    counts: {
      visible: drawn, offCamera: outside, hidden, objects: W.children.length,
      textures: W.textures.getTextureKeys().length, glTextures: bytes.size, glTextureMB: Math.round([...bytes.values()].reduce((a, b) => a + b, 0) / 1048576 * 10) / 10,
      ambientParticles: W.atmosphere?.live ?? 0, rainDrops: rain ? rain.drops.filter((d) => d.img.visible).length : 0, splashes: rain ? rain.bursts.filter((b) => b.left > 0).length : 0,
    },
    perf: lifesim.perf(), zoom: cam.zoom, view: `${Math.round(v.width)}×${Math.round(v.height)}`, walkedPx: Math.round(window.__far), talks: window.__talks,
    clock: `${lifesim.services.state.hour}:${String(lifesim.services.state.minute).padStart(2, '0')}`,
  };
}

// ------------------------------------------------------------------ Chrome
const chromePath = [process.env.CHROME, 'C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe', '/usr/bin/google-chrome', '/usr/bin/chromium', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'].find((p) => p && existsSync(p));

async function open(p, cdpPort) {
  const profile = mkdtempSync(join(tmpdir(), 'lifesim-gfx-'));
  const chrome = spawn(chromePath, ['--headless=new', `--remote-debugging-port=${cdpPort}`, `--user-data-dir=${profile}`, '--no-first-run', '--mute-audio', '--no-default-browser-check', '--enable-precise-memory-info',
    '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows', '--enable-privileged-webgl-extension',
    ...(flag('software') ? ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] : ['--ignore-gpu-blocklist', '--enable-gpu-rasterization', ...(process.platform === 'win32' ? ['--use-angle=d3d11'] : [])]),
    `--window-size=${p.width},${p.height}`, 'about:blank'], { stdio: 'ignore', windowsHide: true });
  let target = null;
  for (let i = 0; i < 60 && !target; i++) {
    await sleep(200);
    target = await fetch(`http://127.0.0.1:${cdpPort}/json/new?about:blank`, { method: 'PUT' }).then((r) => r.json()).catch(() => null);
  }
  if (!target) { chrome.kill(); throw new Error('Chrome no abre el puerto de depuración'); }
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((ok, ko) => { ws.onopen = ok; ws.onerror = ko; });
  let id = 0;
  const pending = new Map();
  ws.onmessage = (e) => { const m = JSON.parse(e.data); pending.get(m.id)?.(m); pending.delete(m.id); };
  const send = (method, params = {}) => new Promise((ok, ko) => { const n = ++id; const t = setTimeout(() => ko(new Error(`${method}: tiempo agotado`)), 120_000); pending.set(n, (m) => { clearTimeout(t); m.error ? ko(new Error(`${method}: ${m.error.message}`)) : ok(m.result); }); ws.send(JSON.stringify({ id: n, method, params })); });
  const page = async (fn, ...a) => {
    const r = await send('Runtime.evaluate', { expression: `(${fn})(...${JSON.stringify(a)})`, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
    return r.result.value;
  };
  const until = async (fn, what, ms = 90_000) => { for (const t = Date.now(); Date.now() - t < ms; await sleep(150)) if (await page(fn).catch(() => null)) return; throw new Error(`esperando ${what}`); };
  const close = async () => { ws.close(); chrome.kill(); await sleep(500); try { rmSync(profile, { recursive: true, force: true }); } catch { /* temporal: Chrome lo suelta tarde */ } };
  await send('Page.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: p.width, height: p.height, deviceScaleFactor: p.dpr, mobile: p.mobile });
  if (p.mobile) await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  await send('Page.addScriptToEvaluateOnNewDocument', { source: `(${inject})()` });
  return { send, page, until, close };
}

const VK = { W: 87, A: 65, S: 83, D: 68 };
const key = (h, type, k) => h.send('Input.dispatchKeyEvent', { type, key: k.toLowerCase(), code: `Key${k}`, windowsVirtualKeyCode: VK[k], nativeVirtualKeyCode: VK[k] });

async function newGame(h) {
  // Recién arrancado, Vite puede estar preparando dependencias y dejar la primera página a medias: se carga otra vez.
  for (let i = 1; ; i++) {
    await h.send('Page.navigate', { url: `http://localhost:${PORT}/${opt('quality') ? `?quality=${opt('quality')}` : ''}` });
    if (await h.until(() => !!document.querySelector('[data-action="new"]'), 'la portada', 40_000).then(() => true, () => false)) break;
    if (i === 3) throw new Error(`la portada no carga: ${await h.page(() => `${location.href} · ${document.readyState} · ${document.body?.innerText.slice(0, 200)}`)}`);
  }
  await h.page(() => { document.querySelector('[data-action="new"]').click(); });
  for (const text of ['Continuar', 'Empezar']) {
    // Se pulsa cuando está, no a un tiempo fijo: con la página recién compilada puede tardar.
    await sleep(700);
    for (let i = 0; !(await h.page((t) => { const b = [...document.querySelectorAll('button')].find((x) => x.offsetParent && !x.disabled && x.textContent.includes(t)); b?.click(); return !!b; }, text)); i++) {
      if (i > 100) throw new Error(`no aparece el botón «${text}»`);
      await sleep(200);
    }
  }
  await h.until(() => !!window.lifesim?.game?.scene?.getScene('World')?.player, 'el jugador');
  await sleep(3_000);
  await h.page(quiet);
}

async function profileRun(name, scenarios, cdpPort) {
  const p = { ...PROFILES[name], ...(opt('cpu') ? { cpu: Number(opt('cpu')) } : {}) };
  const h = await open(p, cdpPort);
  const out = { profile: name, ...p, env: null, scenarios: [] };
  try {
    const boot = Date.now();
    await newGame(h);
    out.env = { ...(await h.page(hook)), bootMs: Date.now() - boot };
    // Se frena al final del arranque: lo que se mide es jugar, no compilar los módulos de desarrollo.
    if (p.cpu > 1) await h.send('Emulation.setCPUThrottlingRate', { rate: p.cpu });
    const home = { ...SCENARIOS[0], loc: 'home', at: [6, 3], hour: 9 };
    const runs = new Map(scenarios.map((s) => [s.id, []]));
    for (let r = 0; r < RUNS; r++) for (const sc of scenarios) {
      await h.page(enter, home);
      await sleep(400);
      const load = await h.page(enter, sc);
      await h.page(quiet);
      await sleep(3_000);
      await h.page(quiet);
      await h.page(begin);
      const t = Date.now();
      for (let i = 0; Date.now() - t < SECONDS * 1000; i++) {
        const k = sc.keys[i % sc.keys.length];
        await key(h, 'keyDown', k);
        await sleep(Math.min(2_500, SECONDS * 1000 - (Date.now() - t)));
        await key(h, 'keyUp', k);
      }
      const raw = await h.page(end);
      if (flag('shots') && r === 0) { const { data } = await h.send('Page.captureScreenshot', { format: 'png' }); mkdirSync(join(root, '.autodev/gfx'), { recursive: true }); writeFileSync(join(root, `.autodev/gfx/${name}-${sc.id}.png`), Buffer.from(data, 'base64')); }
      await h.send('HeapProfiler.collectGarbage').catch(() => {});
      const heapMB = await h.page(() => (performance.memory ? Math.round(performance.memory.usedJSHeapSize / 104857.6) / 10 : null));
      let ab = null;
      if (flag('ab')) {
        ab = {};
        for (const what of ['todo', 'luces', 'mapa', 'lluvia']) {
          if (!(await h.page(layer, what))) continue;
          await sleep(500);
          await h.page(begin);
          await sleep(3_000);
          const x = await h.page(end);
          ab[what === 'todo' ? 'todo' : `sin ${what}`] = { gpu: costStats(x.gpu)?.avg ?? null, render: costStats(x.render)?.avg ?? null, update: costStats(x.update)?.avg ?? null, draws: costStats(x.draws)?.avg ?? null };
        }
        await h.page(layer, 'todo');
        console.log(`  ${sc.id} por capas: ${JSON.stringify(ab)}`);
      }
      const n = raw.frames.length;
      const frame = frameStats(raw.frames);
      const run = {
        first: r === 0, load, ...(ab ? { ab } : {}), frame, stable: meets(p.target, frame),
        update: costStats(raw.update), render: costStats(raw.render), gpu: costStats(raw.gpu),
        draws: costStats(raw.draws), targets: costStats(raw.targets), uploads: costStats(raw.uploads),
        parts: Object.fromEntries(Object.entries(raw.parts).map(([k, v]) => [k, { msPerFrame: Math.round((v.ms / n) * 1000) / 1000, max: Math.round(v.max * 10) / 10, calls: v.n }]).sort((a, b) => b[1].msPerFrame - a[1].msPerFrame)),
        counts: raw.counts, agents: raw.perf.counts.agents, vehicles: raw.perf.counts.vehicles, crowdBudget: raw.perf.budgetScale, over: raw.perf.over, heapMB, zoom: raw.zoom, view: raw.view, walkedPx: raw.walkedPx, talks: raw.talks, clock: raw.clock,
      };
      runs.get(sc.id).push(run);
      console.log(`${name} ${sc.id} ${r + 1}/${RUNS}: ${frame.fps} fps · 1% ${frame.low1} · p95 ${frame.p95} · p99 ${frame.p99} · máx ${frame.max} · update ${run.update.avg} · render ${run.render.avg} · GPU ${run.gpu?.avg ?? 'n/d'} · ${run.draws.avg} draws · carga ${Math.round(load.first)} ms · anda ${run.walkedPx} px`);
    }
    for (const sc of scenarios) { const list = runs.get(sc.id); out.scenarios.push({ id: sc.id, title: sc.title, stableRuns: list.filter((x) => x.stable).length, runs: list, median: medianOf(list) }); }
  } finally {
    await h.close();
  }
  return out;
}

// ------------------------------------------------------------------ informe
const n = (x, d = 1) => (x === null || x === undefined ? 'n/d' : x.toFixed(d).replace('.', ','));
export function tables(res) {
  const lines = [];
  for (const p of res.profiles) {
    lines.push(`### ${p.profile} · ${p.env.canvas} px, calidad ${p.env.quality}, CPU ×${p.cpu}, objetivo ${p.target} FPS`, '', '| Escenario | FPS | 1 % low | p50 | p95 | p99 | Máx. | Update | Render | GPU | Draws | Estable |', '|---|--:|--:|--:|--:|--:|--:|--:|--:|--:|--:|:-:|');
    for (const s of p.scenarios) { const m = s.median; lines.push(`| ${s.title} | ${n(m.frame.fps)} | ${n(m.frame.low1)} | ${n(m.frame.p50)} | ${n(m.frame.p95)} | ${n(m.frame.p99)} | ${n(m.frame.max)} | ${n(m.update.avg)} / ${n(m.update.p99)} | ${n(m.render.avg)} / ${n(m.render.p99)} | ${n(m.gpu?.avg)} | ${n(m.draws.avg, 0)} | ${s.stableRuns}/${s.runs.length} |`); }
    lines.push('', '| Escenario | Dentro / fuera de cámara / ocultos | Texturas (GL, MB) | Partículas (ambiente + gotas + salpicaduras) | Gente / vehículos | Heap MB | Carga 1ª / siguientes (ms) | Parón al entrar (ms) |', '|---|--:|--:|--:|--:|--:|--:|--:|');
    for (const s of p.scenarios) { const m = s.median, c = m.counts, later = medianOf(s.runs.slice(1).map((r) => r.load.first)); lines.push(`| ${s.title} | ${n(c.visible, 0)} / ${n(c.offCamera, 0)} / ${n(c.hidden, 0)} | ${n(c.textures, 0)} (${n(c.glTextures, 0)}, ${n(c.glTextureMB, 0)}) | ${n(c.ambientParticles, 0)} + ${n(c.rainDrops, 0)} + ${n(c.splashes, 0)} | ${n(m.agents, 0)} / ${n(m.vehicles, 0)} | ${n(m.heapMB, 0)} | ${n(s.runs[0].load.first, 0)} / ${n(later, 0)} | ${n(m.load.worst, 0)} |`); }
    lines.push('');
  }
  return lines.join('\n');
}

if (!chromePath) { console.error('No encuentro Chrome: pásalo con CHROME=/ruta/a/chrome. No se mide nada.'); process.exit(2); }
const only = opt('only')?.split(',');
const scenarios = SCENARIOS.filter((s) => !only || only.includes(s.id));
const names = opt('profile') && opt('profile') !== 'both' ? [opt('profile')] : ['desktop', 'mobile'];
if (!scenarios.length || names.some((x) => !PROFILES[x])) { console.error(`Escenarios: ${SCENARIOS.map((s) => s.id).join(', ')} · perfiles: ${Object.keys(PROFILES).join(', ')}`); process.exit(2); }
const server = await createServer({ root, logLevel: 'error', server: { port: PORT, strictPort: true, hmr: false } });
let code = 0;
try {
  await server.listen();
  const res = { date: new Date().toISOString(), machine: { cpu: cpus()[0].model.trim(), threads: cpus().length, ramGB: Math.round(totalmem() / 2 ** 30), os: `${process.platform} ${release()}` }, runs: RUNS, seconds: SECONDS, profiles: [] };
  for (const [i, name] of names.entries()) res.profiles.push(await profileRun(name, scenarios, PORT + 4000 + i));
  const file = resolve(root, opt('out') ?? `.autodev/gfx/${res.date.replace(/[:.]/g, '-')}.json`);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, `${JSON.stringify(res, null, 1)}\n`);
  console.log(`\nGPU: ${res.profiles[0].env.gpu} · temporizador de GPU: ${res.profiles[0].env.gpuTimer ? 'sí' : 'no'}\n\n${tables(res)}\n${file}`);
} catch (e) {
  console.error(`gfx-bench: ${e.stack ?? e}`);
  code = 1;
} finally {
  await server.close();
}
process.exit(code);

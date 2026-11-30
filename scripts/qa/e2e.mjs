#!/usr/bin/env node
// E2E jugable de LIFE//SIM (AGENT-V2-05). Herramienta de desarrollo: nada de src/ lo importa. Sin dependencias nuevas:
// reutiliza el arnés de scripts/qa (Vite + Chrome headless por CDP con perfil TEMPORAL, nunca la partida personal) y las
// entradas reales de pilot.mjs (Input.dispatchKeyEvent / dispatchTouchEvent / dispatchMouseEvent). La API `window.lifesim`
// solo existe con `npm run dev` (src/main.ts, import.meta.env.DEV): se usa para preparar el fixture y para LEER el estado;
// la acción que se prueba entra siempre como input del jugador.
//
//   npm run test:e2e                      todos los casos (salida 0 = todo PASS, 1 = algún FAIL, 2 = algún BLOCKED o fallo de arnés)
//   npm run test:e2e -- --only=metro,save casos concretos (ECO/BALANCED: los afectados)
//   npm run test:e2e -- --list            requisito, entrada, esperado, negativo y regresión de cada caso
//   npm run test:e2e -- --negative        control negativo: un caso con la expectativa mal a propósito; debe salir 1
//   --port=5196 (o E2E_PORT)  --keep (no borra el perfil temporal)  --probe=<archivo.js> (evalúa un script tras partida nueva)
//   --gpu                     Chrome con GPU real (ANGLE d3d11) en vez de SwiftShader; el renderer WebGL sale en cada caso
// Artefactos (capturas, consola, traza de pasos) en .autodev/e2e/<ejecución>/ (ignorado por git).
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const argv = process.argv.slice(2);
const opt = (k) => argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3);
const flag = (k) => argv.includes(`--${k}`);
const VITE_PORT = Number(opt('port') ?? process.env.E2E_PORT ?? 5196);
const CDP_PORT = VITE_PORT + 4000;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ------------------------------------------------------------------ casos (documentación antes que código)
// status 'blocked' = la mecánica no existe o falta su vía de entrada: no se ejecuta, se informa con su ticket.
export const CASES = [
  {
    id: 'boot-move', title: 'Inicio y movimiento en escritorio',
    requirement: 'Partida nueva desde la portada; el jugador se mueve con el teclado.',
    input: 'Clic en Nueva partida → Continuar → Empezar; tecla D mantenida 700 ms (CDP keyDown/keyUp).',
    expected: 'El jugador avanza > 8 px hacia la derecha y sigue en el mismo sitio.',
    negative: 'Sin tecla, durante el mismo tiempo, no se mueve (< 1 px): el desplazamiento lo causa la entrada.',
    regression: 'MOV-01..03 (movimiento), QA.md «Arranca en Vallesco, se mueve con teclado».',
  },
  {
    id: 'collision', title: 'Colisión con una pared',
    requirement: 'El jugador no atraviesa paredes.',
    input: 'Fixture: andén de Vallesco (11,12). Tecla A mantenida hasta topar y 800 ms más.',
    expected: 'Primero avanza; después la x deja de cambiar (< 1 px) y no sale del mapa.',
    negative: 'Si la pared no frenara, la x seguiría bajando durante los 800 ms extra.',
    regression: 'QA.md «choca con paredes y postes».',
  },
  {
    id: 'metro', title: 'Calle → estación → tren → llegada → salida',
    requirement: 'Tarjeta en la máquina, subir al tren, viajar a Ribera Norte: €2 y 15 min por parada (CLAUDE.md).',
    input: 'Fixture: delante de la boca del metro (portal leído de los datos de la calle), 09:00 → E. Fixture: andén (11,6) → E sin tarjeta; máquina (14,12) → E y clic en «Tarjeta de transporte». Con el tren en BOARDING: W hasta el borde y E. En Ribera, delante del portal exit (de los datos) → E.',
    expected: 'Entra en la estación; sin tarjeta no sube; la tarjeta cuesta 12,50 € y da 10 €; el viaje descuenta exactamente 2 € y el reloj salta exactamente 15 min al llegar; la salida lleva a la calle de Ribera.',
    negative: 'Sin tarjeta, subir al tren se bloquea y no cambia de sitio.',
    regression: 'check-metro*, check-economy (tarifa), METRO-LV07.md.',
  },
  {
    id: 'npc-tracks', title: 'NPC dentro de zonas transitables (sin vía ni fondo negro)',
    requirement: 'Ningún pasajero ni vigilante pisa la vía (QA-03/QA-04).',
    input: 'Fixture: andén de Vallesco. Reutiliza scripts/qa/qa03-metro-tracks.js con 3 ciclos de tren.',
    expected: 'pass: true (ni un pie en la vía; contadores a cero; las invasiones provocadas se corrigen al fotograma siguiente).',
    negative: 'El propio escenario provoca invasiones y exige que la guarda salte.',
    regression: 'R-01 del registro (docs/AGENT-HARNESS.md); run-qa03.mjs.',
  },
  {
    id: 'save', title: 'Guardar, recargar y restaurar',
    requirement: 'Tras recargar la página, Continuar devuelve el mismo sitio, día, hora y dinero.',
    input: 'Partida nueva, movimiento con teclado, autoguardado; F5 real (Page.reload) y clic en Continuar.',
    expected: 'locationId, día, hora:minuto (±1 min) y dinero iguales; la posición dentro de 1 tile.',
    negative: 'La ranura queda en el perfil TEMPORAL: el perfil real del usuario no se toca.',
    regression: 'check-save-torture, check-save-slots, check-persistence (sin navegador).',
  },
  {
    id: 'works-detour', title: 'Obras en Calle Tintoreros: rodear la valla por los dos lados (URB-01 A3, A4, A15)',
    requirement: 'Con la obra activa, las vallas se ven y chocan en los mismos tiles; se rodea por la columna libre (x22) sin pisar la huella.',
    input: 'Fixture: primer día con obra (systems/Works.planDay), activeAt+5, district (22,22). S/D/W/A mantenidas (CDP keyDown/keyUp) norte→sur y luego sur→norte, sin teleport durante el recorrido.',
    expected: 'worksStatus(): closed, view.bodies = vallas, view.tiles = tiles. El jugador llega al otro lado (fila ≥ 29 / ≤ 24) y ninguna muestra de su cuerpo solapa un tile de la huella.',
    negative: 'Desde (23,24), S contra la valla: tras topar, 800 ms más no avanza (< 1 px).',
    regression: 'check-works, check-navigation, check-prop-bodies, check-recovery; collision.',
  },
  {
    id: 'works-save-load', title: 'Obras: guardar, F5, Continuar y volver a entrar sin duplicar (URB-01 A8, A9, A13)',
    requirement: 'Con la obra activa, recargar la partida o salir y volver al barrio devuelve la misma fase y los mismos tiles, con un cuerpo por valla.',
    input: 'Fixture como works-detour; espera al autoguardado; F5 real y Continuar. Después, fixture teleport a restaurant y de vuelta a district (no por la puerta: ver la evidencia).',
    expected: 'Misma fase y tiles antes y después; view.bodies = vallas (sin duplicado) tras recargar y tras volver.',
    negative: 'La ranura queda en el perfil TEMPORAL; el perfil real no se toca.',
    regression: 'save, check-works (guardar y cargar), check-persistence, check-save-torture.',
  },
  {
    id: 'mobile', title: 'Móvil 390×844 con entrada táctil',
    requirement: 'En móvil, joystick y botón de acción visibles y alcanzables; el HUD no los tapa.',
    input: 'Emulación 390×844 táctil; dedo real mantenido sobre el joystick 700 ms.',
    expected: 'El jugador se mueve; elementFromPoint en el centro del joystick y del botón E es el propio control; ningún rectángulo del HUD los cruza.',
    negative: 'Sin dedo no se mueve.',
    regression: 'CV-08/CV-09, MobileControls.ts.',
  },
  {
    id: 'witness-approach', title: 'Robo: avisar a la víctima con acercamiento automático (teclado) (CRIME-01)',
    requirement: 'Tras «Avisar a la víctima», el jugador va solo hasta ella por un camino transitable y el aviso cuenta al llegar; una dirección del jugador lo corta y le devuelve el control al momento.',
    input: 'Fixture: district 18:40, robo forzado a un NPC (dev API), jugador a 3 tiles de la víctima (sin reiniciar la escena). E real → 1. Sin tocar nada hasta que llega. Segundo robo: E → 1 y una tecla de dirección (CDP) alejándose 300 ms.',
    expected: 'Llega a ≤ 1,5 tiles sin teclas pulsadas, +2 de reputación una vez (witness:<denuncia>); después D mueve al jugador con normalidad. Con la tecla: termina «manual», el jugador va en la dirección pulsada y el acercamiento no se reanuda.',
    negative: 'Cortado a mano sin llegar: sin reputación; parado tras soltar (< 1 px): nada sigue empujando.',
    regression: 'boot-move, check-navigation (PathApproach: sin camino, sin objetivo, tiempo), check-pickpocket §9.',
  },
  {
    id: 'witness-approach-mobile', title: 'Robo: avisar con acercamiento automático en móvil 390×844 (CRIME-01)',
    requirement: 'Lo mismo con los controles táctiles: botón de acción «Intervenir», opción tocada, y el joystick corta el acercamiento.',
    input: 'Emulación 390×844 táctil. Fixture como witness-approach. Dedo en el botón de acción → toque en «Avisar a la víctima»; segundo robo: dedo en el joystick alejándose 300 ms.',
    expected: 'Llega sin dedo en pantalla y cuenta +2 una vez; el joystick lo corta («manual») y mueve al jugador.',
    negative: 'Sin dedo tras cortarlo, el jugador no se mueve (< 1 px).',
    regression: 'mobile, witness-approach.',
  },
  {
    id: 'street-fight', title: 'Pelea clandestina: apuntarse, pelear con F/Espacio, recargar a mitad y retirarse (FIGHT-01)',
    requirement: 'El organizador ofrece las 4 opciones en el corro; apuntarse reserva el siguiente asalto; al empezar, el jugador entra andando y pelea con F y Espacio; F5 a mitad sigue el mismo combate; Esc es retirada (−10, sin premio) una sola vez.',
    input: 'Fixture: district, la primera noche del calendario con pelea y sin aviso (StreetEvent.night) y el reloj con el corro ya formado, energía 90, jugador bajo la libreta. E real → 2. Al empezar: F lejos, D, F×4, Espacio mantenido, F5 + Continuar, F, Esc. F5 otra vez.',
    expected: 'Menú exacto de 4 opciones; inscripción del asalto 1; aguante que baja por golpes; con guardia, 3 por golpe; tras F5 el mismo aguante y tiradas; retirada: energía −10 una vez, dinero igual; segunda inscripción rechazada.',
    negative: 'F lejos del rival no hace daño; tras retirarse, F5 no repite liquidación.',
    regression: 'check-street-fight, check-street-events, boot-move.',
  },
  {
    id: 'street-fight-mobile', title: 'Pelea clandestina en móvil 390×844: botón de acción, opción tocada, Golpear/Defender/Retirarse (FIGHT-01)',
    requirement: 'Lo mismo con los controles táctiles: el botón de acción abre al organizador, se toca la opción y los botones del panel pelean.',
    input: 'Emulación 390×844 táctil. Fixture como street-fight. Dedo en el botón de acción → toque en «Apuntarme a la siguiente pelea». Al empezar: Golpear lejos, Adelante, Golpear×4, Defender mantenido, Retirarse.',
    expected: 'Inscripción; combate con daño; con Defender, 3 por golpe; retirada −10 una vez; el joystick mueve después.',
    negative: 'Golpear lejos no hace daño.',
    regression: 'mobile, street-fight.',
  },
  {
    id: 'doors', title: 'Puertas de locales: 40 ciclos de entrar y salir (Cafetería Pausa y Súper Rosales)',
    requirement: 'UXN-02: entrar y salir con E es una sola transición, al spawn y orientación de los datos, sin cobro ni minutos de más, sin reentrada y con controles de vuelta.',
    input: 'Fixture: spawn de fuera de cada local (leído de data/: portal de district al interior y su spawn de vuelta), 11:00. 20 ciclos por local: tecla hacia la puerta 300 ms y E (CDP); dentro, tecla hacia la salida y E. Extras: E mantenida 1500 ms; doble E a 60 ms; F5 + Continuar dentro y fuera; F5 90 ms tras la E; súper a las 23:00.',
    expected: 'Cada E da exactamente 1 cambio de sitio; llega al tile y facing del spawn, con el cuerpo en tiles transitables; dinero igual y salto de reloj = minutes del portal (+1 de tic); control (leaving=false y readyAt pasado) en < 5 s, p95 ≤ 1000 ms; NPC con nombre, escenas e hijos estables. Cerrado: ni sitio, ni posición, ni dinero cambian y sale el aviso. Recargas: sitio y tile coherentes, nunca negro fijo. Métricas en metrics.json.',
    negative: 'E mantenida, doble E y el aviso de cerrado no producen ninguna transición extra; tras llegar, 600 ms sin entrada no hay reentrada.',
    regression: 'metro, save, mobile, boot-move, collision; check-venues, check-navigation, check-persistence.',
  },
  {
    id: 'doors-mobile', title: 'Puertas de locales en móvil 390×844 con el botón de acción táctil',
    requirement: 'UXN-02 en táctil: la etiqueta del botón coincide con la acción y un toque es una transición.',
    input: 'Emulación 390×844 táctil; 5 ciclos por local (20 transiciones; los 40 ciclos completos van en doors): joystick hacia la puerta 300 ms y toque real en .touch__action. Doble toque a 60 ms.',
    expected: 'La etiqueta dice «Entrar» fuera y «Salir» dentro antes de tocar; mismas comprobaciones de spawn, facing, dinero, reloj y control que doors; el doble toque da una sola transición.',
    negative: 'El segundo toque no provoca una segunda transición.',
    regression: 'mobile (CV-08/CV-09), MobileControls.ts.',
  },
  {
    id: 'visual', title: 'Capturas: zoom cercano y lejano, nearest-neighbor',
    requirement: 'Pixel art nítido (pixelArt sin suavizado); capturas para revisión humana de sprites, ojos y HUD.',
    input: 'Partida nueva; capturas con zoom máximo y mínimo (teclas + y −) en escritorio.',
    expected: 'game.config.pixelArt === true y antialias === false; capturas guardadas. La comparación estética es MANUAL: no hay baseline aprobada.',
    negative: 'Ninguna captura se aprueba como referencia automáticamente.',
    regression: 'R-02 del registro; check-eye-frame (ojos sobre un frame quieto).',
  },
  {
    id: 'bike', title: 'Bici: compra, recogida en casa, montar/desmontar, colisión y persistencia',
    status: 'blocked', ticket: 'V2-05-BIKE', critical: false,
    justification: 'No obligatorio: no está en la lista manual de CLAUDE.md «Antes de dar algo por terminado»; lo cubre check-bici sin navegador. Queda NO VERIFICADO en navegador hasta V2-05-BIKE.',
    requirement: 'La mecánica existe (LifeProjects buy-bike en ca-taller, ensurePlayerBike en la puerta de casa, mount/dismount con E).',
    input: '—', expected: '—', negative: '—',
    regression: 'H-001/R-03 del registro; check-bici.',
    why: 'Escenario de entrada real aún no escrito (compra en Campo Alto + trayecto a casa). No se inventa resultado.',
  },
  {
    id: 'shift', title: 'Turno de Decathlon y salario exactamente una vez',
    status: 'blocked', ticket: 'V2-05-SHIFT', critical: false,
    justification: 'No obligatorio: no está en la lista manual de CLAUDE.md; lo cubren check-decathlon, check-jobs y check-attendance sin navegador. Queda NO VERIFICADO en navegador hasta V2-05-SHIFT.',
    requirement: 'La mecánica existe (data/jobs.ts decathlon; Menus.clockIn cobra una vez por día: shifts[day]).',
    input: '—', expected: '—', negative: '—',
    regression: 'check-decathlon, check-jobs, check-attendance (sin navegador).',
    why: 'Escenario de entrada real aún no escrito (contrato + fichaje en el terminal). No se inventa resultado.',
  },
];

// ------------------------------------------------------------------ arnés
const chromePath = [process.env.CHROME, 'C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe', '/usr/bin/google-chrome', '/usr/bin/chromium'].find((p) => p && existsSync(p));

async function harness(artifacts, mobile) {
  const profile = mkdtempSync(join(tmpdir(), 'lifesim-e2e-'));
  const size = mobile ? '390,844' : '1280,800';
  const chrome = spawn(chromePath, ['--headless=new', `--remote-debugging-port=${CDP_PORT}`, `--user-data-dir=${profile}`, '--no-first-run', '--no-default-browser-check',
    '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows',
    ...(flag('gpu') ? ['--use-angle=d3d11', '--ignore-gpu-blocklist', '--enable-gpu-rasterization'] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader']), `--window-size=${size}`, 'about:blank'], { stdio: 'ignore', windowsHide: true });
  let target = null;
  for (let i = 0; i < 60 && !target; i++) {
    await sleep(200);
    target = await fetch(`http://127.0.0.1:${CDP_PORT}/json/new?${encodeURIComponent(`http://localhost:${VITE_PORT}/`)}`, { method: 'PUT' }).then((r) => r.json()).catch(() => null);
  }
  if (!target) { chrome.kill(); throw new Error('Chrome no abre el puerto de depuración'); }
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((ok, ko) => { ws.onopen = ok; ws.onerror = ko; });
  let id = 0;
  const pending = new Map(), consoleLog = [], trace = [];
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (m.method === 'Runtime.exceptionThrown') consoleLog.push({ type: 'exception', text: m.params.exceptionDetails?.exception?.description ?? m.params.exceptionDetails?.text });
    if (m.method === 'Runtime.consoleAPICalled' && ['error', 'warning'].includes(m.params.type)) consoleLog.push({ type: m.params.type, text: m.params.args.map((a) => a.value ?? a.description).join(' ').slice(0, 400) });
    pending.get(m.id)?.(m);
  };
  const send = (method, params = {}, timeout = 60_000) => new Promise((ok, ko) => {
    const n = ++id;
    const timer = setTimeout(() => { pending.delete(n); ko(new Error(`${method}: tiempo agotado`)); }, timeout);
    pending.set(n, (m) => { clearTimeout(timer); pending.delete(n); m.error ? ko(new Error(`${method}: ${JSON.stringify(m.error)}`)) : ok(m.result); });
    ws.send(JSON.stringify({ id: n, method, params }));
  });
  await send('Runtime.enable');
  if (mobile) {
    await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
    await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  }
  const evaluate = async (expression, timeout = 120_000) => {
    const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }, timeout);
    if (r.exceptionDetails) throw new Error(`en la página: ${(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text).slice(0, 500)}`);
    return r.result.value;
  };
  /** Evalúa una función del navegador con argumentos JSON. */
  const page = (fn, ...args) => evaluate(`(${fn})(...${JSON.stringify(args)})`);
  const step = (what, data) => trace.push({ t: Date.now(), what, ...(data === undefined ? {} : { data }) });
  const waitFor = async (fn, what, timeout = 20_000, ...args) => {
    const end = Date.now() + timeout;
    for (;;) {
      const v = await page(fn, ...args).catch(() => null);
      if (v) return v;
      if (Date.now() > end) throw new Error(`esperando ${what}: tiempo agotado`);
      await sleep(150);
    }
  };
  const KEYS = { W: ['w', 'KeyW', 87], A: ['a', 'KeyA', 65], S: ['s', 'KeyS', 83], D: ['d', 'KeyD', 68], E: ['e', 'KeyE', 69], Escape: ['Escape', 'Escape', 27], '+': ['+', 'Equal', 187], '-': ['-', 'Minus', 189], Enter: ['Enter', 'Enter', 13], 1: ['1', 'Digit1', 49], 2: ['2', 'Digit2', 50], F: ['f', 'KeyF', 70], Space: [' ', 'Space', 32] };
  const key = (type, name) => { const [k, code, kc] = KEYS[name]; return send('Input.dispatchKeyEvent', { type, key: k, code, windowsVirtualKeyCode: kc, nativeVirtualKeyCode: kc, text: type === 'keyDown' && k.length === 1 ? k : undefined }); };
  const holdKeys = async (names, ms) => { step(`teclas ${names.join('+')} ${ms} ms`); for (const n of names) await key('keyDown', n); await sleep(ms); for (const n of names) await key('keyUp', n); };
  // 180 ms: una pulsación humana. Con swiftshader el juego va a pocos fps y una de 90 ms puede caer entre dos fotogramas.
  const press = (name) => holdKeys([name], 180);
  const click = async (x, y) => { step(`clic ${Math.round(x)},${Math.round(y)}`); for (const type of ['mousePressed', 'mouseReleased']) await send('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 }); };
  const touchHold = async (from, to, ms) => {
    step(`dedo ${from} → ${to} ${ms} ms`);
    const pt = ([x, y]) => [{ x, y, id: 1 }];
    await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: pt(from) });
    for (let k = 1; k <= 4; k++) await send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: pt([from[0] + (to[0] - from[0]) * k / 4, from[1] + (to[1] - from[1]) * k / 4]) });
    await sleep(ms);
    await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  };
  /** Clic real en el centro del primer botón visible cuyo texto contiene `text` (o casa con un selector). */
  const clickText = async (text) => {
    // Una pantalla de menú recién abierta ignora elecciones durante PICK_LOCK_MS (src/config/constants.ts); el jugador real
    // tampoco elige antes. Se espera a que pase, leyendo el bloqueo del propio juego.
    await waitFor(async () => {
      const m = window.lifesim?.services?.menu;
      if (!m?.isOpen) return true;
      const { PICK_LOCK_MS } = await import('/src/config/constants.ts');
      return performance.now() - m.shownAt > PICK_LOCK_MS;
    }, 'el bloqueo de elección del menú', 5_000);
    const at = await waitFor((t) => {
      const els = [...document.querySelectorAll('button, [role="button"], li, [data-action]')].filter((b) => b.offsetParent && !b.disabled && b.getAttribute('aria-disabled') !== 'true');
      const b = els.find((x) => x.textContent.replace(/\s+/g, ' ').includes(t));
      if (!b) return null;
      b.scrollIntoView({ block: 'center' }); // como haría el jugador: el botón tiene que estar en pantalla para pulsarlo
      const r = b.getBoundingClientRect();
      return [r.x + r.width / 2, r.y + r.height / 2];
    }, `botón «${text}»`, 15_000, text);
    await click(at[0], at[1]);
  };
  const shot = async (name) => { const { data } = await send('Page.captureScreenshot', { format: 'png' }); const f = join(artifacts, `${name}.png`); writeFileSync(f, Buffer.from(data, 'base64')); return f.replace(/\\/g, '/').slice(root.length + 1); };
  const reload = async () => { step('F5 (Page.reload)'); await send('Page.reload', { ignoreCache: false }); await sleep(300); };
  const close = async () => { ws.close(); chrome.kill(); await sleep(400); if (!flag('keep')) try { rmSync(profile, { recursive: true, force: true }); } catch { /* Chrome suelta el perfil tarde: es temporal */ } };
  return { send, evaluate, page, waitFor, holdKeys, press, click, clickText, touchHold, shot, reload, step, trace, consoleLog, close, profile, artifacts };
}

// --- piezas comunes del lado del juego
async function newGame(h) {
  await h.waitFor(() => location.href.startsWith('http') && document.readyState === 'complete' && !!document.querySelector('[data-action="new"]'), 'la portada', 60_000);
  const at = await h.page(() => { const b = document.querySelector('[data-action="new"]'); const q = b.getBoundingClientRect(); return [q.x + q.width / 2, q.y + q.height / 2]; });
  await h.click(at[0], at[1]);
  await h.clickText('Continuar');
  await h.clickText('Empezar');
  await h.waitFor(() => !!window.lifesim?.game?.scene?.getScene('World')?.player, 'el jugador', 60_000);
  // VID-12: la guía abre su pregunta TRANSITION_MS + 500 ms tras create(). Se elige antes de closeTalk: cerrarla sin
  // elegir deja agenda.tour en 'new' y vuelve a salir (y para el reloj) en cada entrada a un sitio.
  await dismissGuide(h, 4_000);
  await closeTalk(h);
  h.step('partida nueva');
}
/**
 * VID-12: la guía de los primeros días es una pregunta (dialogue.ask) que para el reloj. Si está abierta (o se abre en
 * `ms`), se elige «Explorar libremente» con su tecla real (2), como el jugador, y se espera a que la partida lo apunte.
 */
async function dismissGuide(h, ms = 2_000) {
  if (await h.page(() => lifesim.services.state.agenda.tour !== 'new')) return false; // ya elegida: no vuelve
  if (!(await h.waitFor(() => lifesim.services.dialogue.choices.includes('Explorar libremente'), 'la guía', ms).catch(() => false))) return false;
  await h.press('2');
  await h.waitFor(() => lifesim.services.state.agenda.tour !== 'new' && !lifesim.services.dialogue.isOpen, 'la guía elegida (Explorar libremente)', 3_000);
  h.step('guía: Explorar libremente (tecla 2)');
  return true;
}
const closeTalk = (h) => h.page(async () => { const w = (ms) => new Promise((r) => setTimeout(r, ms)); const S = lifesim.services; for (let i = 0; i < 20; i++) { while (S.dialogue.isOpen) S.dialogue.close(); await w(100); } S.clock.release?.(); S.clock.setPaused(false); return true; });
const read = (h) => h.page(() => { const S = lifesim.services, W = lifesim.game.scene.getScene('World'), st = S.state; return { loc: st.locationId, day: st.day, hour: st.hour, minute: st.minute, money: st.money, card: st.wallet?.cards?.transport ?? null, x: W.player.x, y: W.player.y, menu: S.menu.isOpen, dialogue: S.dialogue.isOpen }; });
/** Fixture: sitio, tile y hora (API de desarrollo). La acción que se prueba no pasa por aquí. */
async function place(h, loc, tx, ty, facing = 'up', hour = 9, minute = 0) {
  await h.page(async (loc, tx, ty, facing, hour, minute) => {
    const w = (ms) => new Promise((r) => setTimeout(r, ms));
    const S = lifesim.services;
    S.state.setClock(S.state.day, hour, minute);
    lifesim.game.scene.getScene('World').teleport(loc, { tx, ty }, facing);
    for (let i = 0; i < 60 && (S.state.locationId !== loc || !lifesim.game.scene.getScene('World').player); i++) await w(100);
    await w(600);
    return true;
  }, loc, tx, ty, facing, hour, minute);
  await dismissGuide(h);
  await closeTalk(h);
  h.step(`fixture: ${loc} (${tx},${ty}) ${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`);
}
// --- URB-01 · obras. El día y la hora salen de systems/Works.planDay (los mismos datos que el juego); el estado se lee de
// WorldScene.worksStatus(). La acción que se prueba entra siempre como tecla real.
/**
 * Fixture: primer día con obra desde hoy, `afterActive` minutos tras empezar la obra, en district (tx,ty). Con `minHour`,
 * el primer día cuya obra sigue activa a esa hora con 20 min de margen, y el reloj en max(activeAt + afterActive, minHour).
 */
async function worksPlace(h, tx, ty, facing = 'down', afterActive = 5, minHour = null) {
  const at = await h.page(async (tx, ty, facing, afterActive, minHour) => {
    const w = (ms) => new Promise((r) => setTimeout(r, ms));
    const { WORKS } = await import('/src/data/works.ts');
    const { planDay } = await import('/src/systems/Works.ts');
    const S = lifesim.services, def = WORKS[0];
    const floor = (d) => (minHour === null ? -Infinity : d * 1440 + minHour * 60);
    const fits = (p, d) => p.happens && p.teardownAt - 20 > floor(d);
    const from = S.state.day;
    let d = from, why = '';
    // Un salto de reloj dentro de la ventana con la huella ocupada cancela la obra ('occupied', política de Works): ese
    // día no sirve de fixture y se prueba el siguiente que cumpla, hasta 4 veces. Las comprobaciones de después no cambian.
    for (let tries = 1; tries <= 4; tries++, d++) {
      for (let n = 0; n < 60 && !fits(planDay(def, d), d); n++) d++;
      if (!fits(planDay(def, d), d)) return { error: `sin día con obra${minHour === null ? '' : ` activa a las ${minHour}:00`} en 60 días desde el ${from}` };
      const p = planDay(def, d), t = Math.max(p.activeAt + afterActive, floor(d));
      S.state.setClock(d, Math.floor((t % 1440) / 60), t % 60);
      lifesim.game.scene.getScene('World').teleport(def.location, { tx, ty }, facing);
      for (let i = 0; i < 60 && (S.state.locationId !== def.location || !lifesim.game.scene.getScene('World').player); i++) await w(100);
      await w(600);
      const s = lifesim.game.scene.getScene('World').worksStatus?.(), x = s?.works?.[0];
      if (x?.closed !== true && (x?.phase === 'done' || !s?.view?.bodies)) { why += `día ${d}: ${x?.phase ?? 'sin estado'}, ${s?.view?.bodies ?? 0} vallas; `; continue; }
      return { day: d, start: p.start, activeAt: p.activeAt, teardownAt: p.teardownAt, n: def.barriers.length, t, tries };
    }
    return { error: `la obra no se monta en 4 intentos (${why})` };
  }, tx, ty, facing, afterActive, minHour);
  ok(!at.error, `fixture obras: ${at.error}`);
  await dismissGuide(h);
  await closeTalk(h);
  h.step(`fixture obras: día ${at.day}, activa ${at.activeAt % 1440}–${at.teardownAt % 1440} min, district (${tx},${ty}), intento ${at.tries}`);
  return at;
}
/** Estado de la obra, el cuerpo del jugador (px) y la gente de la calle. */
const worksRead = (h) => h.page(() => {
  const W = lifesim.game.scene.getScene('World'), b = W.player.body, st = lifesim.services.state;
  return { status: W.worksStatus?.() ?? null, body: { x: b.x, y: b.y, w: b.width, h: b.height }, x: W.player.x, y: W.player.y, loc: st.locationId, day: st.day, people: W.streetSystem?.agents.length ?? 0 };
});
/** Solapa el cuerpo (px) algún tile de `tiles` ('tx,ty')? */
const bodyInTiles = (b, tiles) => tiles.some((k) => { const [tx, ty] = k.split(',').map(Number); return b.x < (tx + 1) * 16 && b.x + b.w > tx * 16 && b.y < (ty + 1) * 16 && b.y + b.h > ty * 16; });
const WORKS_KEYS = { W: ['w', 'KeyW', 87], A: ['a', 'KeyA', 65], S: ['s', 'KeyS', 83], D: ['d', 'KeyD', 68] };
const worksKey = (h, type, name) => { const [k, code, kc] = WORKS_KEYS[name]; return h.send('Input.dispatchKeyEvent', { type, key: k, code, windowsVirtualKeyCode: kc, nativeVirtualKeyCode: kc, text: type === 'keyDown' ? k : undefined }); };
/**
 * Pulsos cortos de `name` (keyDown `pulse` ms, keyUp) releyendo el cuerpo entre pulsos, hasta `done(cuerpo en px)` o
 * `ms`. Así para por coordenada sin pasarse (a 76 px/s un pulso de 50 ms mueve unos 4 px). Cada lectura se compara con
 * la huella. Devuelve el tile de los pies, la posición y el cuerpo.
 */
async function worksLeg(h, name, done, tiles, ms, samples, pulse = 50) {
  h.step(`tecla ${name} a pulsos de ${pulse} ms (obras)`);
  const end = Date.now() + ms;
  let r = await worksRead(h);
  for (;;) {
    samples.push(r.body);
    if (bodyInTiles(r.body, tiles)) throw new Error(`el cuerpo pisa la huella en (${r.body.x.toFixed(1)},${r.body.y.toFixed(1)})`);
    if (done(r.body) || Date.now() > end) break;
    await worksKey(h, 'keyDown', name);
    await sleep(pulse);
    await worksKey(h, 'keyUp', name);
    await sleep(30);
    r = await worksRead(h);
  }
  return { tx: Math.floor(r.x / 16), ty: Math.floor((r.y - 1) / 16), x: r.x, y: r.y, body: r.body, done: done(r.body) };
}
const legText = (t) => `pies (${t.tx},${t.ty}) en ${t.x.toFixed(1)},${t.y.toFixed(1)} px, cuerpo ${t.body.x.toFixed(1)},${t.body.y.toFixed(1)} ${t.body.w}×${t.body.h}`;
/** Espera a que la obra esté cerrada y lo visible sea lo sólido. */
const worksClosed = (h, n) => h.waitFor((n) => { const s = lifesim.game.scene.getScene('World').worksStatus?.(); const x = s?.works?.[0]; return x?.closed && s.view.bodies === n && JSON.stringify(s.view.tiles) === JSON.stringify(x.tiles) ? s : null; }, 'la obra cerrada con sus vallas', 20_000, n);
const menuText = (h) => h.page(() => { const S = lifesim.services; return S.menu.isOpen ? [...document.querySelectorAll('.menu__item')].filter((l) => l.offsetParent).map((l) => `${l.classList.contains('is-disabled') ? '×' : '·'}${l.textContent.replace(/\s+/g, ' ').trim()}`).join(' | ') : S.dialogue.isOpen ? `diálogo: ${document.body.innerText.slice(0, 0)}abierto` : 'cerrado'; });
const ok = (cond, msg) => { if (!cond) throw new Error(msg); };
const pause = (ms) => sleep(ms);
/** Renderizador WebGL real del navegador de la prueba (UNMASKED_RENDERER_WEBGL en un canvas nuevo). */
const readRenderer = (h) => h.page(() => { const gl = document.createElement('canvas').getContext('webgl'); const x = gl?.getExtension('WEBGL_debug_renderer_info'); return gl ? (x ? gl.getParameter(x.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER)) : 'sin WebGL'; }).catch((e) => `desconocido (${e.message})`);

// --- UXN-02 · puertas de locales. Portal y spawns salen de los datos; la acción entra como tecla o toque real.
/** Portal de district al interior, salida del interior y los spawns a los que llevan (contrato de WorldScene.passThrough). */
const doorData = (h, interior) => h.page(async (interior) => {
  const { getLocation } = await import('/src/systems/LocationSystem.ts');
  const d = getLocation('district'), i = getLocation(interior);
  const inP = d.portals.find((p) => p.to.location === interior), outP = i.portals.find((p) => p.to.location === 'district');
  if (!inP || !outP) return { error: `sin portal district↔${interior}` };
  // Al salir, passThrough vuelve por la puerta por la que se entró (spawn = id del portal de entrada) si existe ese spawn.
  const backId = d.spawns[inP.id] ? inP.id : outP.to.spawn;
  const outside = d.spawns[backId], inside = i.spawns[inP.to.spawn];
  if (!outside || !inside) return { error: `sin spawn ${backId} en district o ${inP.to.spawn} en ${interior}` };
  const P = (p) => ({ id: p.id, tx: p.tx, ty: p.ty, label: p.label, minutes: p.minutes ?? 0 });
  return { interior, inP: P(inP), outP: P(outP), outside: { ...outside }, inside: { ...inside } };
}, interior);
/** Estado del lado del juego tras una transición: tile y cuerpo del jugador, control, dinero, reloj y recursos de la escena. */
const probe = (h) => h.page(async () => {
  const { getLocation, isWalkable } = await import('/src/systems/LocationSystem.ts');
  const { TILE } = await import('/src/config/constants.ts');
  if (!TILE) throw new Error('TILE no exportado por src/config/constants.ts');
  const S = lifesim.services, st = S.state, G = lifesim.game, W = G.scene.getScene('World'), P = W.player, b = P.body;
  const loc = getLocation(st.locationId);
  const blocked = [];
  for (let ty = Math.floor(b.y / TILE); ty <= Math.floor((b.bottom - 0.01) / TILE); ty++) for (let tx = Math.floor(b.x / TILE); tx <= Math.floor((b.right - 0.01) / TILE); tx++) if (!isWalkable(loc, tx, ty)) blocked.push(`${tx},${ty}`);
  const fx = W.cameras.main.fadeEffect;
  return {
    loc: st.locationId, tx: Math.floor(P.x / TILE), ty: Math.floor((P.y - 1) / TILE), x: P.x, y: P.y, tile: TILE, facing: P.facing,
    leaving: !!W.leaving, ready: W.time.now >= W.readyAt, black: fx.alpha >= 0.99, fadeAlpha: fx.alpha, fadeDir: fx.direction, fadeRunning: fx.isRunning, money: st.money, abs: st.day * 1440 + st.hour * 60 + st.minute,
    blocked, children: W.children.list.length, kinds: W.children.list.reduce((o, c) => { const k = `${c.type}:${c.texture?.key ?? '-'}`; o[k] = (o[k] ?? 0) + 1; return o; }, {}), chars: W.characters?.length ?? -1, crowd: W.crowd?.agents?.length ?? 0,
    scenes: G.scene.scenes.length, worlds: G.scene.getScenes(true).filter((s) => s.scene.key === 'World').length, dialogue: S.dialogue.isOpen, menu: S.menu.isOpen,
  };
});
/** Observador de solo lectura (cada 20 ms): cambios de sitio con su salto de reloj, delta de fotograma máx. y el instante del control. */
const installSampler = (h) => h.page(async () => {
  clearInterval(window.__e2eDoorTimer);
  // ARRIVAL_LOCK_MS no se exporta: se lee del fuente que sirve Vite, como hace scripts/check-cross-system.ts.
  const lockMs = Number((await import('/src/scenes/WorldScene.ts?raw')).default.match(/const ARRIVAL_LOCK_MS = (\d+)/)?.[1]);
  if (!(lockMs > 0)) throw new Error('installSampler: no se encuentra ARRIVAL_LOCK_MS en WorldScene.ts');
  const st = lifesim.services.state, abs = () => st.day * 1440 + st.hour * 60 + st.minute;
  const s = (window.__e2eDoor = { loc: st.locationId, abs: abs(), hops: [], maxDelta: 0, maxAlpha: 0, hooked: false, fadeOutDone: false, fadeOutSamples: 0, t0: 0, tReady: 0, want: null });
  Object.assign(s, { ticks: 0, lastTickAt: performance.now(), lastError: null, lastCheck: null, maxLoopDelta: 0, maxTickGap: 0, fps: 0 });
  window.__e2eDoorTimer = setInterval(() => { try {
    const W = lifesim.game.scene.getScene('World'), a = abs();
    const tickAt = performance.now(); s.maxTickGap = Math.max(s.maxTickGap, tickAt - s.lastTickAt); // hilo principal bloqueado = hueco entre tics
    s.ticks++; s.lastTickAt = tickAt;
    s.maxLoopDelta = Math.max(s.maxLoopDelta, lifesim.game.loop.delta || 0); s.fps = lifesim.game.loop.actualFps;
    if (W?.leaving === false && st.locationId === s.want && !s.tReady) s.lastCheck = { player: !!W?.player, leaving: W?.leaving, now: W?.time?.now, readyAt: W?.readyAt };
    s.maxDelta = Math.max(s.maxDelta, lifesim.game.loop.delta || 0);
    // Fundido de salida de go(): mientras leaving. go() escribe locationId antes del fadeOut, así que el cambio de sitio no
    // vale de corte. El fin del fadeOut se engancha por evento: no depende del jitter de 20 ms con TRANSITION_MS=180.
    if (W?.leaving) {
      s.fadeOutSamples++;
      s.maxAlpha = Math.max(s.maxAlpha, W.cameras?.main?.fadeEffect?.alpha ?? 0);
      if (!s.hooked) { s.hooked = true; W.cameras.main.once('camerafadeoutcomplete', () => { s.maxAlpha = Math.max(s.maxAlpha, 1); s.fadeOutDone = true; }); }
    }
    if (st.locationId !== s.loc) { s.hops.push({ from: s.loc, to: st.locationId, jump: a - s.abs }); s.loc = st.locationId; }
    s.abs = a;
    if (s.want && !s.tReady && st.locationId === s.want && W?.player && !W.leaving && W.arrivedAt != null) { s.tReady = performance.now(); s.lockedAtControl = W.arrivedAt != null && W.readyAt >= W.arrivedAt + lockMs; } // control = poder moverse (sólo `leaving` lo para). UXN-03: con el reloj del juego, no con el de este tic tardío: el bloqueo cubre ARRIVAL_LOCK_MS enteros desde el primer update() tras create() (arrivedAt)
  } catch (err) { s.lastError = String(err?.message ?? err); } }, 20); // diagnóstico: un tic que lanza no debe parar el observador en silencio
  return true;
});
const arm = (h, want) => h.page((want) => { const s = window.__e2eDoor; Object.assign(s, { want, tReady: 0, lockedAtControl: null, hops: [], maxDelta: 0, maxLoopDelta: 0, maxTickGap: 0, lastCheck: null, lastError: null, maxAlpha: 0, hooked: false, fadeOutDone: false, fadeOutSamples: 0, t0: performance.now() }); return true; }, want);
const sampled = (h) => h.page(() => { const s = window.__e2eDoor; return { hops: s.hops, maxDelta: s.maxDelta, maxAlpha: s.maxAlpha, fadeOutDone: s.fadeOutDone, fadeOutSamples: s.fadeOutSamples, maxTickGap: s.maxTickGap, lockedAtControl: s.lockedAtControl, ms: s.tReady ? s.tReady - s.t0 : null }; });
const waitArrive = (h, to) => h.waitFor((to) => !!window.__e2eDoor.tReady && lifesim.services.state.locationId === to, `control en ${to}`, 5_000, to).catch(async (e) => {
  const why = await h.page(() => { const S = lifesim.services, W = lifesim.game.scene.getScene('World'), fx = W?.cameras?.main?.fadeEffect, s = window.__e2eDoor; return { loc: S.state.locationId, leaving: !!W?.leaving, now: W?.time?.now, readyAt: W?.readyAt, paused: W?.sys?.isPaused(), active: W?.scene?.isActive(), fade: fx && { alpha: fx.alpha, direction: fx.direction, isRunning: fx.isRunning, isComplete: fx.isComplete }, menu: S.menu.isOpen, dialogue: S.dialogue.isOpen, clockPaused: S.clock.isPaused, sampler: s && { want: s.want, loc: s.loc, tReady: s.tReady, ticks: s.ticks, sinceLastTick: performance.now() - s.lastTickAt, lastError: s.lastError, lastCheck: s.lastCheck, fps: s.fps, maxLoopDelta: s.maxLoopDelta, maxTickGap: s.maxTickGap } }; }).catch((x) => `sin diagnóstico: ${x.message}`);
  throw new Error(`${e.message} · ${JSON.stringify(why)}`);
});
/** Una historia o un saludo puede abrir un diálogo entre ciclos: se cierra (fixture) y se cuenta. */
const settle = async (h, m) => { if (await dismissGuide(h, 0)) m.interrupts++; if (await h.page(() => { const S = lifesim.services; const was = S.dialogue.isOpen || S.menu.isOpen; while (S.dialogue.isOpen) S.dialogue.close(); if (S.menu.isOpen) S.menu.close(); if (was) { S.clock.release?.(); S.clock.setPaused(false); } return was; })) m.interrupts++; };
const dirTo = (from, p) => { const dx = p.tx - from.tx, dy = p.ty - from.ty; return Math.abs(dy) >= Math.abs(dx) ? (dy > 0 ? 'S' : 'W') : (dx > 0 ? 'D' : 'A'); };
const labelFor = (p) => (p.label?.startsWith('Salir') ? 'Salir' : 'Entrar'); // WorldScene.actionLabel para un portal sin tren
const keyboardDriver = (h) => ({ face: (k) => h.holdKeys([k], 300), act: () => h.press('E'), touch: false });
async function touchDriver(h) {
  const g = await h.page(() => { const r = (s) => { const e = document.querySelector(s); if (!e?.offsetParent) return null; const q = e.getBoundingClientRect(); return { x: q.x + q.width / 2, y: q.y + q.height / 2, w: q.width }; }; return { stick: r('.touch__stick'), act: r('.touch__action') }; });
  ok(g.stick && g.act, 'falta el joystick o el botón de acción táctil');
  const V = { W: [0, -1], S: [0, 1], A: [-1, 0], D: [1, 0] };
  return { face: (k) => h.touchHold([g.stick.x, g.stick.y], [g.stick.x + V[k][0] * g.stick.w / 2, g.stick.y + V[k][1] * g.stick.w / 2], 300), act: () => h.touchHold([g.act.x, g.act.y], [g.act.x, g.act.y], 180), touch: true };
}
const near = (p, s) => Math.abs(p.tx - s.tx) <= 1 && Math.abs(p.ty - s.ty) <= 1;
/** Un cruce con la acción real: comprueba A2–A5, A8, A11 y anota las métricas. `twice` = segunda acción a 60 ms. */
async function cross(h, m, d, into, drv, { twice = false, hold = 0 } = {}) {
  const portal = into ? d.inP : d.outP, to = into ? d.interior : 'district', spawn = into ? d.inside : d.outside, from = into ? d.outside : d.inside;
  await settle(h, m);
  await h.waitFor(() => !lifesim.services.dialogue.isOpen && !lifesim.services.menu.isOpen, 'sin diálogo ni menú antes de la acción', 1_000);
  await drv.face(dirTo(from, portal));
  const a = await probe(h);
  if (drv.touch) {
    const want = labelFor(portal);
    // La etiqueta y, si no llega, el estado que la explica. Un saludo o una historia abierta tapa la etiqueta: se cierra
    // (fixture, cuenta en interrupts), se anota y se espera UNA vez más con el mismo plazo; la aserción no cambia.
    const label = () => h.waitFor((w) => { const t = document.querySelector('.touch__label')?.textContent; return t === w ? t : null; }, `etiqueta táctil «${want}»`, 3_000, want)
      .catch(async () => h.page(() => { const S = lifesim.services, W = lifesim.game.scene.getScene('World'), p = W?.player; return { label: document.querySelector('.touch__label')?.textContent ?? '(sin etiqueta)', dialogue: S.dialogue.isOpen, menu: S.menu.isOpen, now: W?.time?.now, readyAt: W?.readyAt, arrivedAt: W?.arrivedAt, leaving: W?.leaving, tile: p ? [Math.floor(p.x / 16), Math.floor((p.y - 1) / 16)] : null }; }));
    let seen = await label();
    if (typeof seen !== 'string' && (seen.dialogue || seen.menu)) {
      await settle(h, m);
      (m.extras.reintentos ??= []).push(`A1 ${d.interior}`);
      seen = await label();
    }
    ok(seen === want, `A1: la etiqueta táctil dice «${typeof seen === 'string' ? seen : seen.label}» y la acción es «${want}» (${a.loc} → ${to})${typeof seen === 'string' ? '' : ` · ${JSON.stringify(seen)}`}`);
  }
  await arm(h, to);
  if (hold) await h.holdKeys(['E'], hold); else await drv.act();
  if (twice) { await sleep(60); await drv.act(); }
  // Un diálogo de historia puede quedarse con la E: si se abrió diálogo o menú sin leaving ni cambio de sitio, se cierra
  // (fixture, cuenta en interrupts), se anota y se repite la acción UNA vez. Las aserciones de abajo no cambian.
  const took = await h.waitFor((from) => { const S = lifesim.services, W = lifesim.game.scene.getScene('World'); return W?.leaving || S.state.locationId !== from ? 'go' : S.dialogue.isOpen || S.menu.isOpen ? 'talk' : null; }, 'reacción a la acción', 2_000, a.loc).catch(() => null);
  if (took === 'talk') {
    await settle(h, m);
    (m.extras.reintentos ??= []).push(`${d.interior} ${into ? 'entrar' : 'salir'} #${m.transitions.length + 1}`);
    await arm(h, to); await drv.act();
  }
  // Un diálogo que se abre después de esos 2 s también se queda con la E: si sigue en el sitio de partida, sin ningún
  // cambio de sitio y con diálogo o menú abierto, se cierra, se anota y se repite UNA vez (como mucho una por cruce). Si
  // no es esa firma, o vuelve a fallar, se relanza el error original.
  try {
    await waitArrive(h, to);
  } catch (e) {
    const sig = await h.page((from) => { const S = lifesim.services; return { loc: S.state.locationId, from, hops: window.__e2eDoor.hops.length, hopList: window.__e2eDoor.hops, dialogue: S.dialogue.isOpen, menu: S.menu.isOpen, choices: S.dialogue.choices }; }, a.loc).catch((x) => ({ error: x.message }));
    const stuck = sig.loc === sig.from && !sig.hops && (sig.dialogue || sig.menu);
    // ya se reintentó arriba: un solo reintento por cruce. La firma va en el error para ver por qué no se reintentó.
    if (!stuck || took === 'talk') throw new Error(`${e.message} · sin reintento: took ${took}, firma ${JSON.stringify(sig)}`);
    await settle(h, m);
    (m.extras.reintentos ??= []).push(`${d.interior} ${into ? 'entrar' : 'salir'} #${m.transitions.length + 1} (sin control)`);
    await arm(h, to); await drv.act();
    await waitArrive(h, to).catch(() => { throw e; });
  }
  await sleep(600); // ventana de observación deliberada: más que ARRIVAL_LOCK_MS (450); una reentrada saldría aquí
  const b = await probe(h), s = await sampled(h);
  const tag = `${d.interior} ${into ? 'entrar' : 'salir'} #${m.transitions.length + 1}`;
  ok(s.hops.length === 1 && s.hops[0].to === to, `A4/A5 ${tag}: ${s.hops.length} cambios de sitio (${JSON.stringify(s.hops)})`);
  ok(s.lockedAtControl === true, `A4 ${tag}: la acción no estaba bloqueada al recuperar el movimiento`);
  ok(b.loc === to, `A2 ${tag}: está en ${b.loc}, no en ${to}`);
  ok(b.tx === spawn.tx && b.ty === spawn.ty, `A3 ${tag}: tile (${b.tx},${b.ty}) ≠ spawn (${spawn.tx},${spawn.ty})`);
  ok(b.facing === spawn.facing, `A3 ${tag}: mira ${b.facing}, el spawn ${spawn.facing}`);
  ok(!b.blocked.length, `A3 ${tag}: el cuerpo pisa tiles no transitables ${b.blocked.join(' ')}`);
  ok(b.money === a.money, `A11 ${tag}: dinero ${a.money} → ${b.money}`);
  const jump = s.hops[0].jump;
  ok(jump >= portal.minutes && jump <= portal.minutes + 1, `A11 ${tag}: el reloj salta ${jump} min al cruzar (portal: ${portal.minutes})`);
  ok(!b.leaving && b.ready && !b.black, `A8 ${tag}: sin control o a negro (leaving ${b.leaving}, ready ${b.ready}, negro ${b.black}, fadeAlpha ${b.fadeAlpha}, fadeDir ${b.fadeDir}, fadeRunning ${b.fadeRunning})`);
  ok(s.maxAlpha >= 0.99, `A8 ${tag}: el fundido de salida no llegó a negro (maxAlpha ${s.maxAlpha})`);
  // VID-12: si la guía de los primeros días aparece tras cruzar, se anota (settle la cierra y la cuenta en el ciclo siguiente).
  if (await h.page(() => lifesim.services.menu.isOpen && document.body.textContent.includes('Explorar libremente'))) (m.extras.guia ??= []).push(tag);
  ok(b.worlds === 1, `A12 ${tag}: ${b.worlds} escenas World activas`);
  m.transitions.push({ tag, key: `${d.interior}:${into ? 'in' : 'out'}`, ms: s.ms, maxDelta: s.maxDelta, maxAlpha: s.maxAlpha, fadeOutDone: s.fadeOutDone, fadeOutSamples: s.fadeOutSamples, maxTickGap: s.maxTickGap, lockedAtControl: s.lockedAtControl, children: b.children, kinds: b.kinds, chars: b.chars, crowd: b.crowd, scenes: b.scenes });
  return b;
}
/** F5 real y Continuar en la portada; espera a tener el control. */
async function resume(h) {
  await h.reload();
  await h.waitFor(() => document.readyState === 'complete' && [...document.querySelectorAll('button')].some((b) => b.offsetParent && /Continuar/.test(b.textContent)), 'Continuar en la portada', 60_000);
  await h.clickText('Continuar');
  await h.waitFor(() => { const W = window.lifesim?.game?.scene?.getScene('World'); return !!W?.player && !W.leaving; }, 'el control tras recargar', 60_000);
  await closeTalk(h);
  await installSampler(h);
}
/** A12 (solo diagnóstico): hijos por tipo:textura que cambian entre el primer y el último cruce ({ clave: [antes, después] }). */
const kindsDiff = (a = {}, b = {}) => Object.fromEntries([...new Set([...Object.keys(a), ...Object.keys(b)])].filter((k) => (a[k] ?? 0) !== (b[k] ?? 0)).map((k) => [k, [a[k] ?? 0, b[k] ?? 0]]));
function doorSummary(m) {
  const ms = m.transitions.map((t) => t.ms).filter((x) => x !== null).sort((a, b) => a - b);
  const q = (p) => (ms.length ? Math.round(ms[Math.min(ms.length - 1, Math.ceil(p * ms.length) - 1)]) : null);
  const groups = {};
  for (const t of m.transitions) (groups[t.key] ??= []).push(t);
  const stable = Object.fromEntries(Object.entries(groups).map(([k, g]) => [k, { hijos: [g[0].children, g.at(-1).children], npc: [g[0].chars, g.at(-1).chars], multitud: [g[0].crowd, g.at(-1).crowd], escenas: [g[0].scenes, g.at(-1).scenes], difTipos: kindsDiff(g[0].kinds, g.at(-1).kinds) }]));
  return { transiciones: m.transitions.length, fallos: m.failures.length, msControl: { p50: q(0.5), p95: q(0.95), max: ms.length ? Math.round(ms.at(-1)) : null }, frameDeltaMax: Math.round(Math.max(0, ...m.transitions.map((t) => t.maxDelta))), estabilidad: stable, interrupciones: m.interrupts, extras: m.extras, errores: m.failures };
}
/** Criterio de regresión fijado antes de medir (UXN-02.md): p95 ≤ 1000 ms, ninguna > 5000 ms, recursos finales = iniciales. */
function doorVerdict(sum) {
  ok(sum.msControl.p95 !== null && sum.msControl.p95 <= 1000, `A13: p95 hasta el control ${sum.msControl.p95} ms > 1000 ms`);
  ok(sum.msControl.max <= 5000, `A13: una transición tarda ${sum.msControl.max} ms > 5000 ms`);
  for (const [k, s] of Object.entries(sum.estabilidad)) for (const f of ['hijos', 'npc', 'escenas']) ok(s[f][0] === s[f][1], `A12 ${k}: ${f} ${s[f][0]} → ${s[f][1]} (multitud ${s.multitud.join(' → ')}; por tipo:textura ${JSON.stringify(s.difTipos)})`);
}
async function doorRun(h, ev, { cycles, mobile }) {
  const m = { transitions: [], failures: [], interrupts: 0, extras: {} };
  try {
    await newGame(h);
    const drv = mobile ? await touchDriver(h) : keyboardDriver(h);
    const locals = [];
    for (const interior of ['cafe', 'supermarket']) { const d = await doorData(h, interior); ok(!d.error, `A2: ${d.error}`); locals.push(d); }
    ev.push(`datos: ${locals.map((d) => `${d.interior} fuera (${d.outside.tx},${d.outside.ty}) ${d.outside.facing} → portal (${d.inP.tx},${d.inP.ty}) → dentro (${d.inside.tx},${d.inside.ty}) ${d.inside.facing}; salida (${d.outP.tx},${d.outP.ty})`).join(' · ')}`);
    for (const d of locals) {
      await place(h, 'district', d.outside.tx, d.outside.ty, d.outside.facing, 11, 0);
      await installSampler(h);
      for (let i = 0; i < cycles; i++) { await cross(h, m, d, true, drv); await cross(h, m, d, false, drv); }
    }
    const [cafe, sup] = locals;
    await place(h, 'district', cafe.outside.tx, cafe.outside.ty, cafe.outside.facing, 11, 0);
    await installSampler(h);
    // A4 · doble acción a 60 ms, a los dos lados: una sola transición cada vez.
    await cross(h, m, cafe, true, drv, { twice: true }); await cross(h, m, cafe, false, drv, { twice: true });
    m.extras.doble = 'una transición por lado';
    if (!mobile) {
      // A4/A5 · E mantenida 1500 ms: entra una vez y no vuelve a salir.
      await cross(h, m, cafe, true, drv, { hold: 1500 }); await cross(h, m, cafe, false, drv);
      m.extras.mantenida = 'una transición';
      // A9 · guardar/cargar a ambos lados.
      await cross(h, m, cafe, true, drv); await resume(h);
      let r = await probe(h);
      ok(r.loc === cafe.interior && near(r, cafe.inside), `A9: tras recargar dentro: ${r.loc} (${r.tx},${r.ty}), se esperaba ${cafe.interior} (${cafe.inside.tx},${cafe.inside.ty})`);
      await cross(h, m, cafe, false, drv); await resume(h);
      r = await probe(h);
      ok(r.loc === 'district' && near(r, cafe.outside), `A9: tras recargar fuera: ${r.loc} (${r.tx},${r.ty}), se esperaba district (${cafe.outside.tx},${cafe.outside.ty})`);
      m.extras.recargaAmbosLados = 'coherente';
      // A10 · F5 90 ms después de la E: el destino o el origen, enteros; sin doble cobro ni negro fijo.
      await settle(h, m); await h.holdKeys([dirTo(cafe.outside, cafe.inP)], 300);
      const a = await probe(h);
      await h.press('E'); await sleep(90); await resume(h);
      r = await probe(h);
      const coherent = (r.loc === cafe.interior && near(r, cafe.inside)) || (r.loc === 'district' && near(r, a));
      ok(coherent, `A10: tras F5 en el cambio: ${r.loc} (${r.tx},${r.ty}) mezcla sitio y coordenadas`);
      ok(r.money === a.money && !r.black && !r.leaving, `A10: dinero ${a.money} → ${r.money}, negro ${r.black}, control ${!r.leaving}`);
      m.extras.recargaEnCambio = r.loc;
      // A7 · súper cerrado: aviso, nada cambia y los controles siguen.
      await place(h, 'district', sup.outside.tx, sup.outside.ty, sup.outside.facing, 23, 0);
      await installSampler(h); await settle(h, m);
      await h.holdKeys([dirTo(sup.outside, sup.inP)], 300);
      const c0 = await probe(h);
      await arm(h, null); await h.press('E');
      const warned = await h.waitFor(() => lifesim.services.dialogue.isOpen, 'el aviso de cerrado', 3_000).then(() => true, () => false);
      const c1 = await probe(h), cs = await sampled(h);
      ok(warned, 'A7: E en el súper cerrado no da aviso');
      ok(!cs.hops.length && c1.loc === 'district' && Math.hypot(c1.x - c0.x, c1.y - c0.y) < 1 && c1.money === c0.money && c1.abs - c0.abs <= 1, `A7: cerrado cambia el estado (${JSON.stringify({ hops: cs.hops, loc: c1.loc, d: Math.hypot(c1.x - c0.x, c1.y - c0.y), money: [c0.money, c1.money], min: c1.abs - c0.abs })})`);
      await closeTalk(h);
      await h.holdKeys([({ up: 'W', down: 'S', left: 'A', right: 'D' })[sup.outside.facing] ?? 'W'], 500);
      const c2 = await probe(h);
      ok(Math.hypot(c2.x - c1.x, c2.y - c1.y) > 4, 'A7/A8: tras el aviso de cerrado el jugador no se mueve');
      m.extras.cerrado = 'aviso, estado intacto, controles activos';
    }
    doorVerdict(doorSummary(m));
  } catch (e) {
    m.failures.push(e.message);
    throw e;
  } finally {
    const sum = doorSummary(m);
    writeFileSync(join(h.artifacts, 'metrics.json'), JSON.stringify({ renderer: await readRenderer(h), gpu: flag('gpu'), ...sum, detalle: m.transitions }, null, 2));
    const line = `resumen: ${sum.transiciones} transiciones · ${sum.fallos} fallos · ms a control p50 ${sum.msControl.p50} / p95 ${sum.msControl.p95} / máx ${sum.msControl.max} · frame Δ máx ${sum.frameDeltaMax} ms · estabilidad ${JSON.stringify(sum.estabilidad)} · interrupciones ${sum.interrupciones}`;
    ev.push(line, `métricas: ${join(h.artifacts, 'metrics.json').replace(/\\/g, '/').slice(root.length + 1)}`);
  }
}

// ------------------------------------------------------------------ escenarios
// ------------------------------------------------------------------ CRIME-01: acercamiento automático a la víctima
/**
 * Fixture: un robo forzado a un NPC (API de desarrollo, con sus reglas de gente y zona) y el jugador a `gap` tiles de la
 * víctima, en un tile que se anda, sin reiniciar la escena (setPosition). La víctima queda en window.__victim.
 */
async function robberyAt(h, gap) {
  return h.waitFor(async (gap) => {
    const W = lifesim.game.scene.getScene('World'), S = lifesim.services, P = W.streetSystem?.pickpocket;
    if (!P) return null;
    // Lo que dejó abierto el intento anterior («Ya no hay nada que hacer…») se cierra: fixture, no parte de la prueba.
    while (S.dialogue.isOpen) S.dialogue.close();
    if (S.menu.isOpen) S.menu.close();
    const { isWalkable, getLocation } = await import('/src/systems/LocationSystem.ts');
    const loc = getLocation(S.state.locationId);
    const put = (tx, ty) => { W.player.setPosition(tx * 16 + 8, ty * 16 + 8); W.player.body.reset(W.player.x, W.player.y); };
    let v = W.street.agents.find((a) => a.incident === 'victim');
    if (!v) {
      if (P.active) P.cancel();
      // Hora punta otra vez (el reloj corre entre intentos y la calle se vacía) y lejos del grupo: que no sea al jugador.
      if (S.state.hour !== 18) S.state.setClock(S.state.day, 18, 40);
      put(10, 17);
      P.resetCooldown();
      lifesim.crime.forcePickpocket();
      v = W.street.agents.find((a) => a.incident === 'victim');
      if (!v) return null;
    }
    const vx = Math.round(v.x), vy = Math.round(v.y);
    for (const [dx, dy] of [[gap, 0], [-gap, 0], [0, gap], [0, -gap]]) {
      // Con sitio para alejarse: los dos tiles siguientes en la misma dirección también se andan.
      const sx = Math.sign(dx), sy = Math.sign(dy);
      if (![0, 1, 2].every((k) => isWalkable(loc, vx + dx + sx * k, vy + dy + sy * k))) continue;
      put(vx + dx, vy + dy);
      if (!W.street.witnessOffer({ tx: vx + dx, ty: vy + dy })) continue;
      window.__victim = v;
      return { victim: [vx, vy], player: [vx + dx, vy + dy] };
    }
    P.cancel();
    return null;
  }, `un robo a un NPC con el jugador a ${gap} tiles`, 90_000, gap);
}
/** Lo que se mira del acercamiento: su estado, la reputación del barrio, el jugador y su distancia a la víctima (tiles). */
const witnessRead = (h) => h.page(() => {
  const W = lifesim.game.scene.getScene('World'), S = lifesim.services, p = W.playerTile(), v = window.__victim;
  const rep = S.state.reputation.vallesco;
  const b = W.player.body;
  return { ap: W.approachState, rep: rep?.value ?? 0, reasons: (rep?.reasons ?? []).map((r) => r.id).filter((id) => id.startsWith('witness')), x: W.player.x, y: W.player.y, dir: W.player.dir, speed: Math.hypot(b.velocity.x, b.velocity.y), anim: W.player.anims.currentAnim?.key ?? '', dist: v && W.street.agents.includes(v) ? Math.hypot(v.x - p.tx, v.y - p.ty) : null };
});
/** Cómo acabó el acercamiento; 'none' si no llegó a empezar en 2 s (contacto inmediato o robo ya caducado al elegir). */
const approachEnd = async (h) => {
  return h.waitFor((since) => {
    const a = lifesim.game.scene.getScene('World').approachState;
    if (!a.active && a.end) return a.end;
    return !a.active && performance.now() - since > 2_000 ? 'none' : null;
  }, 'el final del acercamiento', 12_000, await h.page(() => performance.now())).catch(async (e) => {
    const why = await h.page(() => { const W = lifesim.game.scene.getScene('World'), S = lifesim.services; return { ap: W.approachState, dlg: S.dialogue.isOpen, lines: S.dialogue.lines, choices: S.dialogue.choices, menu: S.menu.isOpen, loc: S.state.locationId, pending: !!W.street?.pickpocket.decidedVictim('warn') }; });
    throw new Error(`${e.message}: ${JSON.stringify(why)}`);
  });
};
/** Fixture: olvida cómo acabó el anterior, para leer sólo el de este intento. */
const approachReset = (h) => h.page(() => { lifesim.game.scene.getScene('World').approachEnded = null; return true; });
/** Teclado: E, 1 y una tecla de dirección. Táctil: el botón de acción, tocar la opción y el joystick. */
const witnessKeys = (h) => ({
  open: () => h.press('E'), pick: () => h.press('1'), hold: (k, ms) => h.holdKeys([k], ms),
  // La dirección ya pulsada al elegir «1»: el primer fotograma del acercamiento la ve (desde 3 tiles llega en < 1 s, más
  // rápido que una tecla enviada después por CDP). Con el diálogo abierto la tecla no mueve a nadie.
  pickHolding: async (k, ms) => { await worksKey(h, 'keyDown', k); await h.press('1'); await pause(ms); await worksKey(h, 'keyUp', k); },
});
async function witnessTouch(h) {
  const g = await h.page(() => { const r = (s) => { const e = document.querySelector(s); if (!e?.offsetParent) return null; const q = e.getBoundingClientRect(); return { x: q.x + q.width / 2, y: q.y + q.height / 2, w: q.width }; }; return { stick: r('.touch__stick'), act: r('.touch__action') }; });
  ok(g.stick && g.act, 'falta el joystick o el botón de acción táctil');
  const V = { W: [0, -1], S: [0, 1], A: [-1, 0], D: [1, 0] };
  return {
    open: () => h.touchHold([g.act.x, g.act.y], [g.act.x, g.act.y], 180),
    pick: async () => {
      const at = await h.waitFor(() => { const li = [...document.querySelectorAll('.dialogue__choices li')].find((e) => /Avisar a la víctima/.test(e.textContent)); if (!li) return null; const q = li.getBoundingClientRect(); return [q.x + q.width / 2, q.y + q.height / 2]; }, 'la opción «Avisar a la víctima»', 3_000);
      await h.touchHold(at, at, 120);
    },
    hold: (k, ms) => h.touchHold([g.stick.x, g.stick.y], [g.stick.x + V[k][0] * g.stick.w / 2, g.stick.y + V[k][1] * g.stick.w / 2], ms),
  };
}
async function witnessApproach(h, ev, touch) {
  await newGame(h);
  await place(h, 'district', 10, 17, 'up', 18, 40);
  await pause(3_000); // que se llene la calle a la hora punta
  const drv = touch ? await witnessTouch(h) : witnessKeys(h);
  const MENU = 'Avisar a la víctima|Llamar a la policía|No involucrarme';
  // Un robo dura segundos: si se acaba entre colocar al jugador y la acción, la E va a otra cosa. Eso no es un fallo del
  // acercamiento: se cierra lo que se abriera (fixture) y se intenta con otro robo; false.
  const openAndWarn = async (cut) => {
    await drv.open();
    const menu = await h.waitFor((m) => lifesim.services.dialogue.choices.join('|') === m, 'el menú del robo con sus 3 opciones', 3_000, MENU).catch(() => false);
    if (!menu) {
      await h.page(() => { const S = lifesim.services; while (S.dialogue.isOpen) S.dialogue.close(); if (S.menu.isOpen) S.menu.close(); S.clock.setPaused(false); return lifesim.services.state.locationId; });
      return false;
    }
    if (cut && drv.pickHolding) await drv.pickHolding(cut, 300);
    else await drv.pick();
    return true;
  };
  // 1 · Llega sola: sin teclas ni dedo, hasta ≤ 1,5 tiles; el aviso cuenta +2 una vez. Si la víctima se va antes, otro robo.
  let done = false;
  for (let t = 1; t <= 4 && !done; t++) {
    const fx = await robberyAt(h, 3);
    await approachReset(h);
    const a = await witnessRead(h);
    if (!(await openAndWarn())) {
      ev.push(`llegar ${t}: el robo acabó antes de la acción; otro`);
      continue;
    }
    const end = await approachEnd(h);
    const b = await witnessRead(h);
    ev.push(`llegar ${t}: víctima ${fx.victim} · jugador ${fx.player} → ${end}; recorre ${Math.hypot(b.x - a.x, b.y - a.y).toFixed(1)} px; queda a ${b.dist?.toFixed(2) ?? '—'} tiles; reputación ${a.rep} → ${b.rep}`);
    if (end !== 'arrived') {
      ok(end === 'gone' || end === 'timeout' || end === 'none', `acercamiento cortado sin causa: ${end}`);
      ok(end === 'none' || b.rep === a.rep, 'reputación sin llegar a la víctima'); // 'none': contacto al elegir, cuenta sin acercamiento
      continue;
    }
    ok(Math.hypot(b.x - a.x, b.y - a.y) > 8, 'dice que llegó sin moverse');
    ok(b.dist === null || b.dist <= 1.5, `llegó lejos de la víctima (${b.dist} tiles)`);
    ok(b.rep - a.rep === 2 && b.reasons.length === a.reasons.length + 1, `el aviso no cuenta +2 una vez (${a.rep} → ${b.rep})`);
    await pause(1_500);
    const c = await witnessRead(h);
    ok(c.rep === b.rep && !c.ap.active, 'tras llegar, la reputación o el acercamiento siguen cambiando');
    ok(Math.hypot(c.x - b.x, c.y - b.y) < 1, 'tras llegar, algo sigue empujando al jugador');
    // Sin bloqueos: el control manual de siempre, justo después, alejándose de la víctima (hacia ella choca con su cuerpo).
    // Hay farolas, bancos y gente alrededor: vale cualquier dirección libre; lo que no vale es que ninguna mueva.
    const back = fx.player[0] > fx.victim[0] ? 'D' : fx.player[0] < fx.victim[0] ? 'A' : fx.player[1] > fx.victim[1] ? 'S' : 'W';
    let d = c;
    for (const k of [back, 'S', 'W', 'A', 'D']) {
      const before = await witnessRead(h);
      await drv.hold(k, 500);
      d = await witnessRead(h);
      ev.push(`después, ${k} 500 ms: (${before.x.toFixed(1)},${before.y.toFixed(1)}) → (${d.x.toFixed(1)},${d.y.toFixed(1)})`);
      if (Math.hypot(d.x - before.x, d.y - before.y) > 6) break;
    }
    if (Math.hypot(d.x - c.x, d.y - c.y) <= 6) {
      const why = await h.page(() => { const W = lifesim.game.scene.getScene('World'), S = lifesim.services; return { dlg: S.dialogue.isOpen, lines: S.dialogue.lines, menu: S.menu.isOpen, ap: W.approachState, seat: W.player.isSeating, ready: W.time.now - W.readyAt, paused: S.clock.paused, scene: lifesim.game.scene.getScenes(true).map((s) => s.scene.key) }; });
      ok(false, `tras el acercamiento, el control manual no mueve al jugador: ${JSON.stringify(why)}`);
    }
    done = true;
  }
  ok(done, 'en 4 robos el acercamiento no llegó nunca a la víctima');
  ev.push(`captura: ${await h.shot(touch ? 'witness-mobile' : 'witness')}`);
  // 2 · Cortarlo a mano: una dirección (alejándose) lo termina en «manual», manda la del jugador y no vuelve a empujar.
  done = false;
  for (let t = 1; t <= 8 && !done; t++) {
    await h.page(() => lifesim.game.scene.getScene('World').streetSystem.pickpocket.resetCooldown());
    // Llegar desde 3 tiles cuesta menos de un segundo. Teclado: la dirección ya pulsada al elegir. Táctil: con el diálogo
    // abierto el joystick no cuenta (MobileControls), así que el dedo va justo después, desde 4 tiles (el máximo).
    const fx = await robberyAt(h, drv.pickHolding ? 3 : 4);
    const away = fx.player[0] > fx.victim[0] ? 'D' : fx.player[0] < fx.victim[0] ? 'A' : fx.player[1] > fx.victim[1] ? 'S' : 'W';
    await approachReset(h);
    const a = await witnessRead(h);
    // Teclado: la dirección ya pulsada al elegir. Táctil: el joystick justo después de tocar la opción.
    if (!(await openAndWarn(drv.pickHolding ? away : undefined))) {
      ev.push(`cortar ${t}: el robo acabó antes de la acción; otro`);
      continue;
    }
    const pre = a;
    if (!drv.pickHolding) await drv.hold(away, 300);
    const end = await approachEnd(h);
    await pause(300); // a 30 fps de swiftshader, el último fotograma con el dedo o la tecla
    const b = await witnessRead(h);
    await pause(600);
    const c = await witnessRead(h);
    ev.push(`cortar ${t}: ${away} 300 ms → ${end}; jugador mira ${b.dir}; (${pre.x.toFixed(1)},${pre.y.toFixed(1)}) → (${b.x.toFixed(1)},${b.y.toFixed(1)}); 600 ms después velocidad ${c.speed.toFixed(1)} px/s, ${c.anim}; reputación ${a.rep} → ${c.rep}`);
    // Se fue la víctima, o llegó antes de que la dirección entrara (menos de un segundo desde 3 tiles): otro robo.
    if (end === 'gone' || end === 'arrived' || end === 'none') continue;
    ok(end === 'manual', `la dirección no lo corta: ${end}`);
    ok(c.rep === a.rep, 'reputación con el acercamiento cortado sin llegar');
    ok(!c.ap.active, 'tras cortarlo, el acercamiento vuelve a empezar');
    // Manda la dirección del jugador: mira hacia donde pulsó (aunque la gente de la plaza le corte el paso, el cuerpo
    // empuja hacia allí). Y al soltar, nada sigue empujando: parado y en reposo (un roce con la gente puede desplazarlo
    // unos píxeles sin velocidad propia; eso no es el acercamiento).
    ok(b.dir === { W: 'up', S: 'down', A: 'left', D: 'right' }[away], `tras cortarlo no manda la dirección del jugador (mira ${b.dir}, pulsó ${away})`);
    ok(c.speed < 1 && c.anim.includes('idle'), `tras soltar, algo sigue empujando al jugador (${c.speed.toFixed(1)} px/s, ${c.anim})`);
    done = true;
  }
  ok(done, 'en 8 robos no se pudo cortar el acercamiento con una dirección');
}

// ------------------------------------------------------------------ FIGHT-01: pelear en el patio
/** Lo que se mira: inscripción, combate en curso (aguante, tiradas), energía, dinero, fase de la pelea NPC y diálogo. */
const fightRead = (h) => h.page(() => {
  const W = lifesim.game.scene.getScene('World'), S = lifesim.services, st = S.state, e = st.streetFight, v = W.streetEvents?.[0];
  const b = W.fight?.bout;
  return { entry: e ? { day: e.day, round: e.round, status: e.status, settled: e.settled } : null, fight: !!W.fight, ready: !!W.fight?.ready,
    bout: b ? { p: b.p, o: b.o, t: Math.round(b.t), rolls: b.rolls, px: b.px, ox: b.ox } : null,
    energy: st.energy, money: st.money, phase: v?.phaseNow ?? null, dlg: S.dialogue.isOpen, lines: S.dialogue.lines, choices: S.dialogue.choices, panel: S.fightPanel.isOpen, loc: st.locationId };
});
/**
 * Fixture: la primera noche del calendario con pelea y sin aviso del vigía (la del juego, StreetEvent.night: sobrevive a F5,
 * a diferencia de una forzada), con el corro ya formado (≈15 s antes del primer asalto); energía 90; jugador bajo la libreta.
 */
async function fightPlace(h) {
  await place(h, 'district', 74, 2, 'up', 20, 0);
  return h.page(async () => {
    const W = lifesim.game.scene.getScene('World'), S = lifesim.services, st = S.state, ev = W.streetEvents[0].event;
    let n = null;
    for (let d = st.day; d < st.day + 90 && !n; d++) { const c = ev.night(d); if (c.happens && c.raidAt === null) n = c; }
    if (!n) throw new Error('sin noche con pelea y sin aviso en 90 días');
    // La libreta llega a su sitio en start + 8; el primer asalto, en start + 40.
    const at = n.start + 10;
    st.setClock(Math.floor(at / 1440), Math.floor((at % 1440) / 60), Math.floor(at % 60));
    st.energy = 90;
    for (let i = 0; i < 40 && !W.streetEvents[0].crowd.people.some((c) => c.visible && W.streetEvents[0].isBookmaker(c)); i++) await new Promise((r) => setTimeout(r, 100));
    return { start: n.start, fightAt: n.fightAt, rounds: n.rounds.length, book: W.streetEvents[0].crowd.people.some((c) => c.visible && W.streetEvents[0].isBookmaker(c)) };
  });
}
async function streetFight(h, ev, touch) {
  await newGame(h);
  const fx = await fightPlace(h);
  ev.push(`fixture: noche del calendario start ${fx.start} · primer asalto ${fx.fightAt} · ${fx.rounds} asaltos · libreta ${fx.book}`);
  const MENU = 'Ver la pelea|Apuntarme a la siguiente pelea|Preguntar por las reglas|Marcharme';
  const tap = (p, ms = 150) => h.touchHold([p.x, p.y], [p.x, p.y], ms);
  const rect = (sel) => h.page((s) => { const e = document.querySelector(s); if (!e?.offsetParent) return null; const q = e.getBoundingClientRect(); return { x: q.x + q.width / 2, y: q.y + q.height / 2, w: q.width }; }, sel);
  // 1 · el organizador: E (o el botón de acción) y el menú exacto.
  // Teclas mantenidas 400 ms: con SwiftShader (≈12 fps) una de 180 ms puede soltarse en el mismo fotograma en que se
  // pulsa y Phaser la pierde (Key.onUp borra _justDown). Es tiempo de la prueba; las aserciones no cambian.
  const key = (k) => h.holdKeys([k], 400);
  const pickText = async (re) => {
    const at = await h.waitFor((src) => { const li = [...document.querySelectorAll('.dialogue__choices li')].find((e) => new RegExp(src).test(e.textContent)); if (!li) return null; const q = li.getBoundingClientRect(); return { x: q.x + q.width / 2, y: q.y + q.height / 2 }; }, `la opción ${re}`, 3_000, re);
    await tap(at, 120);
  };
  if (touch) { const act = await rect('.touch__action'); ok(act, 'falta el botón de acción táctil'); await tap(act); } else await key('E');
  // Según dónde quede el jugador, la E puede ofrecer el patio (Mirar | Hablar con alguien | Irse): como haría el
  // jugador, «Hablar con alguien» con la persona de la libreta lleva al mismo menú.
  if (await h.waitFor(() => lifesim.services.dialogue.choices.join('|') === 'Mirar|Hablar con alguien|Irse', 'el patio', 2_000).catch(() => false)) {
    ev.push('E ofrece el patio: «Hablar con alguien»');
    if (touch) await pickText('Hablar con alguien'); else await key('2');
  }
  const menu = await h.waitFor((m) => lifesim.services.dialogue.choices.join('|') === m, 'el menú del organizador', 4_000, MENU).catch(async () => JSON.stringify({ ...(await fightRead(h)), fps: await h.page(() => lifesim.game.loop.actualFps), why: await h.page(() => { const W = lifesim.game.scene.getScene('World'), t = W.nearestInteractable(); return { tile: W.playerTile(), facing: W.player.facing, target: t && (t.kind + ':' + (t.def?.name ?? t.view?.def?.name ?? '')), lock: W.readyAt - W.time.now, busy: W.player.isBusyTraining, approach: !!W.approach, story: W.storyQueue?.length }; }) }));
  ok(menu === true, `sin el menú del organizador: ${menu}`);
  ev.push(`menú: ${MENU}`);
  if (touch) {
    const at = await h.waitFor(() => { const li = [...document.querySelectorAll('.dialogue__choices li')].find((e) => /Apuntarme/.test(e.textContent)); if (!li) return null; const q = li.getBoundingClientRect(); return { x: q.x + q.width / 2, y: q.y + q.height / 2 }; }, 'la opción Apuntarme', 3_000);
    await tap(at, 120);
  } else await key('2');
  const signed = await h.waitFor(() => !!lifesim.services.state.streetFight, 'la inscripción', 8_000).catch(async () => JSON.stringify({ ...(await fightRead(h)), fps: await h.page(() => lifesim.game.loop.actualFps) }));
  ok(signed === true, `sin inscripción tras elegir: ${signed}`);
  const b = await fightRead(h);
  ev.push(`inscripción: ${JSON.stringify(b.entry)} · fase ${b.phase} · «${b.lines.join(' ')}»`);
  ok(b.entry.status === 'signed' && b.entry.round === 0 && !b.entry.settled, 'no queda apuntado al primer asalto');
  await closeTalk(h);
  // 2 · empieza su asalto: entra andando y se abre el panel.
  await h.waitFor(() => lifesim.game.scene.getScene('World').fight?.ready, 'el combate del jugador', 40_000);
  const c = await fightRead(h);
  ev.push(`combate: aguante ${c.bout.p}/${c.bout.o} · distancia ${(c.bout.ox - c.bout.px).toFixed(2)} · panel ${c.panel} · estado ${c.entry.status}`);
  ok(c.panel && c.entry.status === 'fighting' && c.bout.p === 100 && c.bout.o === 100, 'el combate no empieza bien');
  const P = {};
  if (touch) for (const k of ['fightHit', 'fightGuard', 'fightQuit', 'kickFore']) P[k] = await rect(`#fight-panel [data-key="${k}"]`);
  const hit = () => (touch ? tap(P.fightHit) : key('F'));
  // Lejos (2 tiles): golpear no hace daño.
  await hit();
  const far = await fightRead(h);
  ok(far.bout.o === 100, `golpear lejos del rival hace daño (${far.bout.o})`);
  // Acercarse (el rival también viene) y golpear, con la espera de 0,8 s entre golpes.
  if (touch) await tap(P.kickFore, 400); else await h.holdKeys(['D'], 400);
  for (let i = 0; i < 4; i++) { await hit(); await pause(900); }
  const d = await fightRead(h);
  ev.push(`tras 4 golpes: aguante ${d.bout.p}/${d.bout.o} · tiradas ${d.bout.rolls} · t ${d.bout.t} ms · distancia ${(d.bout.ox - d.bout.px).toFixed(2)}`);
  ok(d.bout.o < 100 && (100 - d.bout.o) % 3 === 0 && d.bout.rolls >= 1, `los golpes no quitan aguante en 12 o 3 (${d.bout.o})`);
  ok(d.bout.p < 100 && (100 - d.bout.p) % 3 === 0, `el rival no golpea en 12 o 3 (${d.bout.p})`);
  ev.push(`captura combate: ${await h.shot(touch ? 'fight-mobile-combate' : 'fight-combate')}`);
  // Defensa mantenida: lo que llega quita 3 por golpe (en 1,5 s, uno o dos golpes del rival).
  const g0 = await fightRead(h);
  // El combate corre en tiempo activo (pasos de 50 ms como mucho, como el de academia): con SwiftShader va más lento que
  // el reloj real. Se mira el tiempo del propio combate: con ≥ 1,25 s de guardia llega al menos un golpe, y cada uno quita 3.
  // Se mide entre que el juego ve la guardia arriba y antes de soltarla: lo que llega en el fotograma de entrada no cuenta.
  const holding = touch ? h.touchHold([P.fightGuard.x, P.fightGuard.y], [P.fightGuard.x, P.fightGuard.y], 3500) : h.holdKeys(['Space'], 3500);
  await h.waitFor(() => lifesim.game.scene.getScene('World').fight?.bout.guard, 'la guardia arriba', 2_000);
  Object.assign(g0, await fightRead(h));
  await pause(2500);
  const g1 = await fightRead(h);
  await holding;
  const guardMs = g1.bout.t - g0.bout.t, taken = g0.bout.p - g1.bout.p;
  ev.push(`guardia 3 s reales (${guardMs} ms de combate): aguante ${g0.bout.p} → ${g1.bout.p}`);
  ok(taken % 3 === 0 && taken <= 3 * Math.ceil(guardMs / 1200), `con guardia encaja más de 3 por golpe (${g0.bout.p} → ${g1.bout.p} en ${guardMs} ms)`);
  ok(guardMs < 1250 || taken >= 3, `con ${guardMs} ms de guardia no llega ningún golpe`);
  if (!touch) {
    // 3 · F5 a mitad: el mismo combate, con sus tiradas.
    await h.page(() => { lifesim.game.scene.getScene('World').persist(); return true; });
    const saved = await fightRead(h);
    await resume(h);
    await h.waitFor(() => lifesim.game.scene.getScene('World').fight?.ready, 'el combate tras recargar', 20_000);
    const r = await fightRead(h);
    ev.push(`F5: ${saved.bout.p}/${saved.bout.o} tiradas ${saved.bout.rolls} → ${r.bout.p}/${r.bout.o} tiradas ${r.bout.rolls} · estado ${r.entry.status}`);
    // Tras Continuar, el combate sigue en cuanto el jugador vuelve al corro; mientras el arnés devuelve el control
    // (closeTalk, ~2 s) el rival puede golpear (12 cada uno, sin guardia). Lo que no puede: otra tirada, otro aguante del
    // rival o un combate que empieza de cero.
    const lost = saved.bout.p - r.bout.p;
    ok(r.entry.status === 'fighting' && r.bout.o === saved.bout.o && r.bout.rolls === saved.bout.rolls && lost >= 0 && lost % 12 === 0 && r.bout.t >= saved.bout.t, `tras recargar no sigue el mismo combate (${JSON.stringify({ saved: saved.bout, r: r.bout })})`);
    await hit();
  }
  // 4 · retirada: −10 una vez, sin premio, y el jugador libre.
  const e0 = await fightRead(h);
  if (touch) await tap(P.fightQuit); else await key('Escape');
  await h.waitFor(() => !lifesim.game.scene.getScene('World').fight, 'el fin del combate', 10_000);
  const e1 = await fightRead(h);
  ev.push(`retirada: energía ${e0.energy} → ${e1.energy} · dinero ${e0.money} → ${e1.money} · ${JSON.stringify(e1.entry)} · «${e1.lines.join(' ')}» · fase NPC ${e1.phase}`);
  ok(e1.entry.status === 'retired' && e1.entry.settled && e0.energy - e1.energy === 10 && e1.money === e0.money, 'la retirada no liquida −10 sin premio');
  ev.push(`captura: ${await h.shot(touch ? 'fight-mobile' : 'fight')}`);
  await closeTalk(h);
  if (!touch) {
    // 5 · F5 después: nada se repite; y no se vuelve a apuntar esa noche.
    await h.page(() => { lifesim.game.scene.getScene('World').persist(); return true; });
    await resume(h);
    await pause(800);
    const f = await fightRead(h);
    ok(f.entry.status === 'retired' && f.energy === e1.energy && f.money === e1.money && !f.fight, `tras F5 cambia la liquidación (${JSON.stringify(f)})`);
    const again = await h.page(async () => { const { signUp } = await import('/src/systems/StreetFight.ts'); const W = lifesim.game.scene.getScene('World'), S = lifesim.services, t = S.state.day * 1440 + S.clock.minuteOfDay; return signUp({ night: W.streetEvents[0].event.nightAt(t), t, energy: 90, busy: null, entry: S.state.streetFight }); });
    ev.push(`otra inscripción esa noche: ${JSON.stringify(again)}`);
    ok(!again.ok, 'deja apuntarse dos veces la misma noche');
  }
  // 6 · el jugador se mueve con normalidad.
  const pos = () => h.page(() => { const p = lifesim.game.scene.getScene('World').player; return [p.x, p.y]; });
  const p0 = await pos();
  if (touch) { const st = await rect('.touch__stick'); ok(st, 'sin joystick'); await h.touchHold([st.x, st.y], [st.x, st.y + st.w / 2], 500); } else await h.holdKeys(['S'], 500);
  const p1 = await pos();
  ev.push(`después: ${p0.map(Math.round)} → ${p1.map(Math.round)}`);
  ok(Math.hypot(p1[0] - p0[0], p1[1] - p0[1]) > 4, 'tras el combate el jugador no se mueve');
}

const RUN = {
  async 'street-fight'(h, ev) {
    await streetFight(h, ev, false);
  },
  async 'street-fight-mobile'(h, ev) {
    await streetFight(h, ev, true);
  },
  async 'witness-approach'(h, ev) {
    await witnessApproach(h, ev, false);
  },
  async 'witness-approach-mobile'(h, ev) {
    await witnessApproach(h, ev, true);
  },
  async 'boot-move'(h, ev) {
    await newGame(h);
    const a = await read(h); await pause(700); const b = await read(h);
    ev.push(`sin entrada 700 ms: Δx=${(b.x - a.x).toFixed(2)} Δy=${(b.y - a.y).toFixed(2)}`);
    ok(Math.hypot(b.x - a.x, b.y - a.y) < 1, 'el jugador se mueve sin entrada');
    await h.holdKeys(['D'], 700);
    const c = await read(h);
    ev.push(`D 700 ms: x ${b.x.toFixed(1)} → ${c.x.toFixed(1)} en ${c.loc}`);
    ok(c.x - b.x > 8, `D no mueve al jugador (Δx=${(c.x - b.x).toFixed(2)})`);
    ok(c.loc === b.loc, 'cambió de sitio al andar');
  },
  async collision(h, ev) {
    await newGame(h);
    await place(h, 'vallesco-station', 11, 12, 'left');
    const a = await read(h);
    await h.holdKeys(['A'], 3500); const b = await read(h);
    await h.holdKeys(['A'], 800); const c = await read(h);
    ev.push(`A 3500 ms: x ${a.x.toFixed(1)} → ${b.x.toFixed(1)}; A 800 ms más: → ${c.x.toFixed(1)}`);
    ok(a.x - b.x > 8, 'no llegó a moverse hacia la pared');
    ok(Math.abs(c.x - b.x) < 1, `atraviesa o sigue moviéndose contra la pared (Δx=${(c.x - b.x).toFixed(2)})`);
    ok(c.x > 0 && c.loc === 'vallesco-station', 'salió del mapa o del sitio');
  },
  async 'npc-tracks'(h, ev) {
    await newGame(h);
    await place(h, 'vallesco-station', 11, 12, 'up', 8, 15);
    const test = readFileSync(join(root, 'scripts/qa/qa03-metro-tracks.js'), 'utf8');
    const r = await h.evaluate(`(window.__qa03Cycles = 3, (${test})())`, 900_000);
    ev.push(`qa03-metro-tracks (3 ciclos): ${JSON.stringify(r).slice(0, 600)}`);
    ok(r?.pass === true, `qa03 no pasa: ${JSON.stringify(r?.failures ?? r).slice(0, 300)}`);
  },
  async save(h, ev) {
    await newGame(h);
    await h.holdKeys(['D'], 500);
    await pause(1500);
    const a = await read(h);
    const saved = await h.page(() => Object.keys(localStorage).filter((k) => k.startsWith('lifesim')).length);
    ok(saved > 0, 'no hay ninguna clave de guardado en el perfil temporal');
    await h.reload();
    await h.waitFor(() => document.readyState === 'complete' && [...document.querySelectorAll('button')].some((b) => b.offsetParent && /Continuar/.test(b.textContent)), 'Continuar en la portada', 60_000);
    await h.clickText('Continuar');
    await h.waitFor(() => !!window.lifesim?.game?.scene?.getScene('World')?.player, 'el jugador tras recargar', 60_000);
    await closeTalk(h);
    const b = await read(h);
    const mins = (s) => s.day * 1440 + s.hour * 60 + s.minute;
    ev.push(`antes: ${a.loc} d${a.day} ${a.hour}:${a.minute} €${a.money} (${a.x.toFixed(0)},${a.y.toFixed(0)}) · después: ${b.loc} d${b.day} ${b.hour}:${b.minute} €${b.money} (${b.x.toFixed(0)},${b.y.toFixed(0)})`);
    ok(b.loc === a.loc, `otro sitio tras recargar: ${a.loc} → ${b.loc}`);
    ok(b.money === a.money, `dinero distinto: ${a.money} → ${b.money}`);
    ok(Math.abs(mins(b) - mins(a)) <= 1, `hora distinta: ${mins(a)} → ${mins(b)}`);
    ok(Math.hypot(b.x - a.x, b.y - a.y) <= 16, 'posición a más de 1 tile');
  },
  async 'works-detour'(h, ev) {
    await newGame(h);
    const at = await worksPlace(h, 22, 22, 'down');
    const s0 = await worksClosed(h, at.n);
    const tiles = s0.works[0].tiles;
    ev.push(`día ${at.day}: ${s0.works[0].phase}, tiles ${tiles.join(' ')}, cuerpos ${s0.view.bodies}, rutas rehechas ${s0.reroutes}`);
    const samples = [];
    // Recorrido 1, norte → sur. Baja por x22 hasta tener el cuerpo entero en la fila 27 (y de 432 a 447): ni toca la
    // valla de la 26 ni el bolardo de (22,28) (Dressing alleyMouths). Pasa a x23 (centro del hueco entre bolardos,
    // x ≥ 23,5 tiles) y sólo entonces baja hasta tener el cuerpo en la fila 29.
    const row27 = (b) => b.y >= 27 * 16 && b.y + b.h <= 28 * 16;
    let t = await worksLeg(h, 'S', (b) => b.y >= 27 * 16 + 1, tiles, 12_000, samples);
    ev.push(`norte→sur 1 (S por x22): ${legText(t)}`);
    ok(row27(t.body), `norte→sur: el cuerpo no queda en la fila 27 (${legText(t)})`);
    t = await worksLeg(h, 'D', (b) => b.x + b.w / 2 >= 23.5 * 16, tiles, 6_000, samples);
    ev.push(`norte→sur 2 (D a x23): ${legText(t)}`);
    ok(t.done, `norte→sur: no llega al centro de x23 (${legText(t)})`);
    t = await worksLeg(h, 'S', (b) => b.y >= 29 * 16, tiles, 6_000, samples);
    ev.push(`norte→sur 3 (S a la fila 29): ${legText(t)}; ${samples.length} muestras sin pisar la huella`);
    ok(t.ty >= 29, `norte→sur: no llega al sur (${legText(t)})`);
    const s1 = await worksRead(h);
    // Recorrido 2, sur → norte, desde donde quedó: sube por x23 hasta tener el cuerpo en la fila 27, pasa a x22
    // (cuerpo entero en x22: derecha ≤ 368 px, y si se pasa a la columna 21, pulsos cortos de D hasta x ≥ 352; si no, la
    // esquina de la Frutería, x17–21 y19–24, lo frena en y=400) y sube hasta la fila 24.
    t = await worksLeg(h, 'W', (b) => b.y + b.h <= 28 * 16 - 1, tiles, 6_000, samples);
    ev.push(`sur→norte 1 (W por x23): ${legText(t)}`);
    ok(row27(t.body), `sur→norte: el cuerpo no queda en la fila 27 (${legText(t)})`);
    t = await worksLeg(h, 'A', (b) => b.x + b.w <= 23 * 16, tiles, 6_000, samples);
    ev.push(`sur→norte 2 (A a x22): ${legText(t)}`);
    ok(t.done, `sur→norte: el cuerpo no entra entero en x22 por la derecha (${legText(t)})`);
    if (t.body.x < 352) {
      t = await worksLeg(h, 'D', (b) => b.x >= 352, tiles, 3_000, samples, 20);
      ev.push(`sur→norte 2b (D a pulsos de 20 ms, fuera de x21): ${legText(t)}`);
    }
    ok(t.body.x >= 352 && t.body.x + t.body.w <= 368, `sur→norte: cuerpo alineado en el carril x22 (${t.body.x.toFixed(1)}–${(t.body.x + t.body.w).toFixed(1)} px)`);
    t = await worksLeg(h, 'W', (b) => b.y + b.h <= 25 * 16, tiles, 12_000, samples);
    ev.push(`sur→norte 3 (W a la fila 24): ${legText(t)}; ${samples.length} muestras en total`);
    ok(t.ty <= 24, `sur→norte: no llega al norte (${legText(t)})`);
    // Negativo lateral: desde (22,26), junto a la valla de la fila 26, D hacia x23 no la atraviesa.
    await worksPlace(h, 22, 26, 'right', 10);
    await worksClosed(h, at.n);
    await h.holdKeys(['D'], 1000);
    const l0 = await worksRead(h);
    await h.holdKeys(['D'], 800);
    const l1 = await worksRead(h);
    ev.push(`contra la valla por el lado (22,26): x ${l0.x.toFixed(1)} → ${l1.x.toFixed(1)} en 800 ms`);
    ok(Math.abs(l1.x - l0.x) < 1, `atraviesa la valla por el lado o sigue moviéndose (Δx=${(l1.x - l0.x).toFixed(2)})`);
    ok(!bodyInTiles(l1.body, tiles), 'el cuerpo acaba dentro de la huella (lado)');
    // Negativo: contra la valla desde (23,24) no se avanza.
    await worksPlace(h, 23, 24, 'down');
    await worksClosed(h, at.n);
    await h.holdKeys(['S'], 1500);
    const a = await worksRead(h);
    await h.holdKeys(['S'], 800);
    const b = await worksRead(h);
    ev.push(`contra la valla: y ${a.y.toFixed(1)} → ${b.y.toFixed(1)} en 800 ms`);
    ok(Math.abs(b.y - a.y) < 1, `atraviesa la valla o sigue moviéndose (Δy=${(b.y - a.y).toFixed(2)})`);
    ok(!bodyInTiles(b.body, tiles), 'el cuerpo acaba dentro de la huella');
    // A15: cuerpos estables y rutas rehechas que no crecen por frame (dos ventanas de 2 s con la huella quieta).
    const c0 = await worksRead(h); await sleep(2000); const c1 = await worksRead(h); await sleep(2000); const c2 = await worksRead(h);
    const d1 = c1.status.reroutes - c0.status.reroutes, d2 = c2.status.reroutes - c1.status.reroutes;
    ev.push(`cuerpos ${s1.status.view.bodies}/${c0.status.view.bodies}/${c2.status.view.bodies}; rutas rehechas +${d1}, +${d2} con ${c2.people} peatones`);
    for (const c of [s1, c0, c1, c2]) ok(c.status.view.bodies === at.n && JSON.stringify(c.status.view.tiles) === JSON.stringify(tiles), `cuerpos o tiles cambian: ${JSON.stringify(c.status.view)}`);
    ok(d1 <= Math.max(1, c1.people) && d2 <= Math.max(1, c2.people), `las rutas rehechas crecen por frame (+${d1}, +${d2})`);
  },
  async 'works-save-load'(h, ev) {
    await newGame(h);
    const at = await worksPlace(h, 22, 22, 'down');
    const s0 = await worksClosed(h, at.n);
    // El autoguardado del juego (como en `save`): se espera a que la ranura del perfil temporal lleve el día del fixture.
    // Ranura con { version, savedAt, state } (SaveSystem): vale la que guarda la hora ya dentro de la obra.
    await h.waitFor((d, from) => Object.keys(localStorage).filter((k) => k.startsWith('lifesim')).some((k) => { try { const s = JSON.parse(localStorage.getItem(k) ?? '')?.state; return s?.day === d && s.locationId === 'district' && s.day * 1440 + s.hour * 60 + s.minute >= from; } catch { return false; } }), 'el autoguardado con la obra activa', 30_000, at.day, at.activeAt);
    const a = await worksRead(h);
    await h.reload();
    await h.waitFor(() => document.readyState === 'complete' && [...document.querySelectorAll('button')].some((b) => b.offsetParent && /Continuar/.test(b.textContent)), 'Continuar en la portada', 60_000);
    await h.clickText('Continuar');
    await h.waitFor(() => !!window.lifesim?.game?.scene?.getScene('World')?.player, 'el jugador tras recargar', 60_000);
    await closeTalk(h);
    const s1 = await worksClosed(h, at.n);
    const b = await worksRead(h);
    ev.push(`antes: d${a.day} ${s0.works[0].phase} ${s0.works[0].tiles.join(' ')} cuerpos ${s0.view.bodies} · tras F5: d${b.day} ${s1.works[0].phase} ${s1.works[0].tiles.join(' ')} cuerpos ${s1.view.bodies}`);
    ok(b.loc === a.loc && b.day === a.day, `otro sitio o día tras recargar: ${a.loc} d${a.day} → ${b.loc} d${b.day}`);
    ok(s1.works[0].phase === s0.works[0].phase, `otra fase tras recargar: ${s0.works[0].phase} → ${s1.works[0].phase}`);
    ok(JSON.stringify(s1.works[0].tiles) === JSON.stringify(s0.works[0].tiles), 'otros tiles tras recargar');
    ok(s1.view.bodies === at.n, `cuerpos tras recargar: ${s1.view.bodies} (vallas ${at.n})`);
    // Salir y volver a entrar al barrio por la puerta real de Casa Tomás (el local con interior junto a Tintoreros): E
    // real dentro y fuera, con la misma comprobación de cruce que `doors`. Casa Tomás abre a las 12:00 (data/places.ts):
    // el fixture busca un día con la obra aún activa a esa hora. Sin respaldo: si la puerta falla, el caso falla.
    const d = await doorData(h, 'restaurant');
    ok(!d.error, d.error);
    const m = { transitions: [], failures: [], interrupts: 0, extras: {} };
    const at2 = await worksPlace(h, d.outside.tx, d.outside.ty, d.outside.facing, 15, 12);
    // Fase según el mismo plan del juego (dentro del local worksStatus() es null).
    const phaseNow = () => h.page(async () => {
      const { WORKS } = await import('/src/data/works.ts');
      const { planDay, phaseAt } = await import('/src/systems/Works.ts');
      const st = lifesim.services.state;
      return phaseAt(planDay(WORKS[0], st.day), st.day * 1440 + st.hour * 60 + st.minute);
    });
    const pre = await worksRead(h);
    ok(pre.status?.works?.[0]?.phase === 'active', `antes de entrar, la obra no está activa: ${pre.status?.works?.[0]?.phase}`);
    await installSampler(h);
    const drv = keyboardDriver(h);
    await cross(h, m, d, true, drv);
    const inside = await worksRead(h);
    ok(inside.status === null, `dentro de ${d.interior} hay obras: ${JSON.stringify(inside.status)}`);
    const phIn = await phaseNow();
    ok(phIn === 'active', `antes de salir, la obra no está activa: ${phIn}`);
    await cross(h, m, d, false, drv);
    const s2 = await worksClosed(h, at.n);
    ev.push(`puerta de ${d.interior}: día ${at2.day} a las ${Math.floor((at2.t % 1440) / 60)}:${String(at2.t % 60).padStart(2, '0')}, entra (${d.inP.tx},${d.inP.ty}) y sale con E real; ${m.transitions.length} cruces, interrupciones ${m.interrupts}`);
    ev.push(`tras volver por la puerta: ${s2.works[0].phase} ${s2.works[0].tiles.join(' ')} cuerpos ${s2.view.bodies}`);
    ok(s2.works[0].phase === s0.works[0].phase, `al volver, otra fase: ${s0.works[0].phase} → ${s2.works[0].phase}`);
    ok(s2.view.bodies === at.n && JSON.stringify(s2.works[0].tiles) === JSON.stringify(s0.works[0].tiles), 'al volver al barrio, cuerpos o tiles distintos');
  },
  async mobile(h, ev) {
    await newGame(h);
    const geo = await h.page(() => {
      const rect = (el) => { if (!el || !el.offsetParent) return null; const r = el.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; };
      const stick = document.querySelector('.touch__stick'), act = document.querySelector('.touch__action');
      const hit = (el) => { const r = el.getBoundingClientRect(); const top = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); return !!top && (top === el || el.contains(top)); };
      const hud = [...document.querySelectorAll('#hud *')].filter((e) => e.offsetParent).map(rect).filter((r) => r && r.w > 0 && r.h > 0);
      const cross = (a, b) => a && b && a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
      return { stick: rect(stick), action: rect(act), stickHit: stick ? hit(stick) : false, actionHit: act ? hit(act) : false, hudOverStick: hud.some((r) => cross(r, rect(stick))), hudOverAction: hud.some((r) => cross(r, rect(act))), vw: innerWidth, vh: innerHeight };
    });
    ev.push(`viewport ${geo.vw}×${geo.vh}; joystick ${JSON.stringify(geo.stick)}; botón E ${JSON.stringify(geo.action)}`);
    ok(geo.stick && geo.action, 'falta el joystick o el botón E en móvil');
    ok(geo.stickHit && geo.actionHit, `control tapado por otro elemento (joystick ${geo.stickHit}, E ${geo.actionHit})`);
    ok(!geo.hudOverStick && !geo.hudOverAction, 'un elemento del HUD se cruza con un control táctil');
    ev.push(`captura: ${await h.shot('mobile-hud')}`);
    const a = await read(h); await pause(700); const a2 = await read(h);
    ok(Math.hypot(a2.x - a.x, a2.y - a.y) < 1, 'el jugador se mueve sin dedo');
    const c = [geo.stick.x + geo.stick.w / 2, geo.stick.y + geo.stick.h / 2];
    await h.touchHold(c, [c[0] + geo.stick.w / 2, c[1]], 700);
    const b = await read(h);
    ev.push(`sin dedo 700 ms: Δ=${Math.hypot(a2.x - a.x, a2.y - a.y).toFixed(2)}; dedo en el joystick hacia la derecha 700 ms: x ${a2.x.toFixed(1)} → ${b.x.toFixed(1)}`);
    ok(b.x - a2.x > 8, `el joystick no mueve al jugador (Δx=${(b.x - a2.x).toFixed(2)})`);
  },
  async visual(h, ev) {
    await newGame(h);
    const cfg = await h.page(() => ({ pixelArt: lifesim.game.config.pixelArt, antialias: lifesim.game.config.antialias, roundPixels: lifesim.game.config.roundPixels, rendering: getComputedStyle(document.querySelector('canvas')).imageRendering }));
    ev.push(`config: ${JSON.stringify(cfg)}`);
    ok(cfg.pixelArt === true && cfg.antialias === false, 'el render no es nearest-neighbor (pixelArt/antialias)');
    for (let i = 0; i < 6; i++) await h.press('+');
    ev.push(`captura zoom cercano: ${await h.shot('zoom-near')}`);
    for (let i = 0; i < 12; i++) await h.press('-');
    ev.push(`captura zoom lejano: ${await h.shot('zoom-far')}`);
    ev.push('revisión estética MANUAL: no hay baseline aprobada (NO VERIFICADO hasta que una persona las mire)');
  },
  async metro(h, ev) {
    await newGame(h);
    // Calle → estación: el portal de la boca del metro se lee de los datos de la calle; delante, E.
    const door = await h.page(async (from) => { const { getLocation } = await import('/src/systems/LocationSystem.ts'); const p = getLocation(from).portals.find((q) => q.to?.location === 'vallesco-station'); return p ? { tx: p.tx, ty: p.ty, from } : null; }, await h.page(() => lifesim.services.state.locationId));
    ok(door, 'la calle de inicio no tiene portal a vallesco-station');
    await place(h, door.from, door.tx, door.ty + 1, 'up', 9, 0);
    await h.holdKeys(['W'], 300);
    let inside = false;
    for (let attempt = 1; attempt <= 2 && !inside; attempt++) {
      await h.press('E');
      inside = await h.waitFor(() => lifesim.services.state.locationId === 'vallesco-station', 'entrar en la estación', 8_000).then(() => true, () => false);
      ev.push(`calle → estación, intento ${attempt}: portal ${door.from} (${door.tx},${door.ty}) con E → ${inside ? 'vallesco-station' : 'sigue en la calle'}`);
    }
    ok(inside, 'E delante de la boca del metro no entra en la estación');
    await closeTalk(h);
    await place(h, 'vallesco-station', 11, 6, 'up', 9, 0);
    const a = await read(h);
    if (!a.card) {
      await h.press('E'); await pause(1200);
      const n = await read(h);
      ev.push(`sin tarjeta, E en el andén: sigue en ${n.loc}`);
      ok(n.loc === 'vallesco-station', 'sin tarjeta se sube igualmente al tren');
      await closeTalk(h);
      await h.page(() => { const S = lifesim.services; if (S.menu.isOpen) S.menu.close(); return true; });
      await place(h, 'vallesco-station', 14, 12, 'up', 9, 0);
      await h.press('E');
      await h.waitFor(() => lifesim.services.menu.isOpen, 'el menú de la máquina');
      ev.push(`menú de la máquina: ${await menuText(h)}`);
      await h.clickText('Tarjeta de transporte');
      await pause(800);
      ev.push(`tras el clic: ${await menuText(h)} · captura ${await h.shot('tras-tarjeta')}`);
      await closeTalk(h);
      await h.page(() => { const S = lifesim.services; if (S.menu.isOpen) S.menu.close(); return true; });
    }
    const b = await read(h);
    ev.push(`tarjeta: ${a.card ?? 'ninguna'} → ${b.card} · dinero ${a.money} → ${b.money}`);
    ok(b.card > 0, 'no se pudo conseguir saldo en la tarjeta');
    await place(h, 'vallesco-station', 11, 6, 'up', 9, 0);
    // Observador de solo lectura: anota cada cambio de sitio con la hora de juego de ese instante (cada 20 ms). Así el
    // tiempo del viaje se mide de subir a llegar, sin contar la espera del tren ni pausar nada (el horario del tren va
    // con el reloj: pausarlo cambiaría el comportamiento).
    await h.page(() => {
      const st = lifesim.services.state;
      const now = () => st.day * 1440 + st.hour * 60 + st.minute;
      let prev = now();
      const log = (window.__e2eLoc = [{ loc: st.locationId, abs: prev, prevAbs: prev }]);
      window.__e2eLocTimer = setInterval(() => { const a = now(); if (st.locationId !== log[log.length - 1].loc) log.push({ loc: st.locationId, abs: a, prevAbs: prev }); prev = a; }, 20);
      return true;
    });
    const c = await read(h);
    // Como el jugador: espera al tren con puertas abiertas (MetroSystem.train.state, condición y no espera fija), camina
    // hasta el borde del andén (W) y pulsa E. Si el tren se va antes, lo intenta con el siguiente (máx. 2, anotado).
    let boarded = false;
    for (let attempt = 1; attempt <= 2 && !boarded; attempt++) {
      await h.waitFor(() => lifesim.game.scene.getScene('World').metroSystem?.train?.state === 'BOARDING', 'el tren con puertas abiertas', 180_000);
      await h.holdKeys(['W'], 1200);
      await h.press('E');
      boarded = await h.waitFor(() => lifesim.services.state.locationId !== 'vallesco-station' || lifesim.services.menu.isOpen, 'subir al tren', 12_000).then(() => true, () => false);
      ev.push(`intento ${attempt} de subir: ${boarded ? 'sube' : 'no sube (el tren se fue)'}`);
    }
    ok(boarded, 'no se consigue subir al tren con E en dos trenes seguidos');
    if (await h.page(() => lifesim.services.menu.isOpen)) await h.clickText('Ribera');
    await h.waitFor(() => lifesim.services.state.locationId === 'ribera-station', 'llegar a Ribera Norte', 90_000);
    const d = await read(h);
    await closeTalk(h);
    const hops = await h.page(() => { clearInterval(window.__e2eLocTimer); return window.__e2eLoc; });
    const arriveAt = hops.find((x) => x.loc === 'ribera-station');
    const ride = arriveAt.abs - arriveAt.prevAbs; // salto del reloj en el cambio de sitio (muestreo cada 20 ms)
    const hm = (a) => `${Math.floor(a % 1440 / 60)}:${String(a % 60).padStart(2, '0')}`;
    ev.push(`sitios: ${hops.map((x) => `${x.loc}@${hm(x.abs)} (antes ${hm(x.prevAbs)})`).join(' → ')}`);
    ev.push(`viaje: tarjeta ${c.card} → ${d.card}; salto del reloj al llegar ${ride} min`);
    ok(Math.round((c.card - d.card) * 100) === 200, `la tarjeta no baja exactamente 2 € (${c.card} → ${d.card})`);
    ok(ride === 15, `el viaje Vallesco→Ribera no suma 15 min de juego (${ride})`);
    // La salida se lee de los datos del sitio (portal 'exit'), nunca de coordenadas escritas a mano.
    const exit = await h.page(async () => { const { getLocation } = await import('/src/systems/LocationSystem.ts'); const p = getLocation('ribera-station').portals.find((q) => q.id === 'exit'); return { tx: p.tx, ty: p.ty }; });
    ev.push(`portal de salida de Ribera: (${exit.tx},${exit.ty})`);
    await place(h, 'ribera-station', exit.tx, exit.ty - 1, 'down', d.hour, d.minute);
    await h.holdKeys(['S'], 900);
    await h.press('E'); // el portal pide E («Salir a la calle»), no se cruza andando
    await h.waitFor(() => lifesim.services.state.locationId !== 'ribera-station', 'salir a la calle', 15_000);
    const e = await read(h);
    ev.push(`salida: ${e.loc}`);
    ok(e.loc !== 'ribera-station', 'no se sale de la estación');
  },
  doors: (h, ev) => doorRun(h, ev, { cycles: 20, mobile: false }),
  'doors-mobile': (h, ev) => doorRun(h, ev, { cycles: 5, mobile: true }), // ponytail: 5 ciclos por local por tiempo; los 40 completos van en doors
  // Control negativo: la misma comprobación de boot-move con una expectativa imposible. Debe FALLAR.
  async 'negative-control'(h, ev) {
    await newGame(h);
    const a = await read(h);
    await h.holdKeys(['D'], 300);
    const b = await read(h);
    ev.push(`control negativo: Δx=${(b.x - a.x).toFixed(1)}; se exige Δx > 100000`);
    ok(b.x - a.x > 100000, 'control negativo: la expectativa imposible falla, como debe');
  },
};

// ------------------------------------------------------------------ ejecución
async function main() {
  if (flag('list')) {
    for (const c of CASES) console.log(`\n[${c.id}] ${c.title} · ${c.critical === false ? 'no obligatorio' : 'OBLIGATORIO'}${c.status === 'blocked' ? `  (sin escenario · ${c.ticket})` : ''}\n  requisito: ${c.requirement}\n  entrada:   ${c.input}\n  esperado:  ${c.expected}\n  negativo:  ${c.negative}\n  regresión: ${c.regression}${c.why ? `\n  motivo:    ${c.why}` : ''}`);
    return 0;
  }
  if (!chromePath) { console.error('e2e: no hay Chrome (pon CHROME=<ruta>). Resultado: BLOCKED (NO VERIFICADO sin navegador)'); return 2; }
  const only = opt('only')?.split(',');
  const probe = opt('probe');
  const selected = probe ? [{ id: 'probe' }] : flag('negative') ? [{ id: 'negative-control' }] : CASES.filter((c) => !only || only.includes(c.id));
  if (!selected.length) { console.error(`e2e: ningún caso con --only=${only}`); return 2; }
  const runId = new Date().toISOString().replace(/[:.]/g, '-');
  const base = join(root, '.autodev', 'e2e', runId);
  mkdirSync(base, { recursive: true });
  const server = await createServer({ root, logLevel: 'error', server: { host: 'localhost', port: VITE_PORT, strictPort: true, hmr: false } });
  await server.listen();
  const results = [];
  try {
    for (const c of selected) {
      // Gate DEEP estricto (decisión del usuario, V2-07): un caso obligatorio que no se ejecuta es BLOCKED; uno no
      // obligatorio queda NO VERIFICADO con su justificación escrita. Nunca se omite en silencio ni cuenta como PASS.
      if (c.status === 'blocked') {
        const st = c.critical === false ? 'NO VERIFICADO' : 'BLOCKED';
        results.push({ id: c.id, status: st, critical: c.critical !== false, evidence: [`${c.ticket}: ${c.why}`, ...(c.justification ? [c.justification] : [])] });
        console.log(`${st} ${c.id}  (${c.ticket}: ${c.why}${c.justification ? ` · ${c.justification}` : ''})`);
        continue;
      }
      const dir = join(base, c.id); mkdirSync(dir, { recursive: true });
      const t0 = Date.now(), ev = [];
      let h, status = 'PASS', error = null;
      try {
        h = await harness(dir, c.id === 'mobile' || c.id === 'doors-mobile' || c.id === 'witness-approach-mobile' || c.id === 'street-fight-mobile');
        if (probe) { await newGame(h); console.log(JSON.stringify(await h.evaluate(`(${readFileSync(resolve(probe), 'utf8')})()`, 600_000), null, 2)); }
        else await RUN[c.id](h, ev);
      } catch (e) {
        status = 'FAIL'; error = e.message;
        if (h) try { ev.push(`captura del fallo: ${await h.shot('fallo')}`); } catch { /* sin página */ }
      }
      if (h) {
        const renderer = await readRenderer(h);
        ev.unshift(`renderer: ${renderer}`);
        if (flag('gpu') && /swiftshader/i.test(renderer)) ev.unshift('AVISO: --gpu pedido pero el renderer es SwiftShader (no es GPU real)');
        writeFileSync(join(dir, 'trace.json'), JSON.stringify(h.trace, null, 2));
        writeFileSync(join(dir, 'console.json'), JSON.stringify(h.consoleLog, null, 2));
        const errs = h.consoleLog.filter((l) => l.type !== 'warning');
        if (errs.length) ev.push(`consola: ${errs.length} error(es) → ${join(dir, 'console.json').replace(/\\/g, '/').slice(root.length + 1)}`);
        if (status === 'PASS' && errs.some((l) => l.type === 'exception')) { status = 'FAIL'; error = `excepción en la página: ${errs.find((l) => l.type === 'exception').text?.slice(0, 200)}`; }
        await h.close();
      }
      results.push({ id: c.id, status, ms: Date.now() - t0, error, evidence: ev });
      console.log(`${status.padEnd(7)} ${c.id}  (${((Date.now() - t0) / 1000).toFixed(1)} s)${error ? `\n        ${error}` : ''}${ev.length ? `\n        ${ev.join('\n        ')}` : ''}`);
    }
  } finally {
    await server.close();
  }
  writeFileSync(join(base, 'results.json'), JSON.stringify(results, null, 2));
  const n = (s) => results.filter((r) => r.status === s).length;
  console.log(`\ne2e: ${n('PASS')} PASS · ${n('FAIL')} FAIL · ${n('BLOCKED')} BLOCKED · ${n('NO VERIFICADO')} NO VERIFICADO (no obligatorios) → .autodev/e2e/${runId}/`);
  return n('FAIL') ? 1 : n('BLOCKED') ? 2 : 0; // NO VERIFICADO de casos no obligatorios no bloquea, pero se informa
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().then((code) => process.exit(code), (e) => { console.error(`e2e: fallo del arnés: ${e.message}`); process.exit(2); });
}

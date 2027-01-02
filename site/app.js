// Вектор-06Ц в браузере для File Manager: ядро v06x (v06x.wasm), T-72 hx или RDS, квазидиски C: и D:, дискеты A: и B:,
// винчестер, плата ComboLite rev5 (блиттер, виртуальный дисковод), мышь KTSerg
import { KEYMAP } from './keys.js';
import { buildKeyboard } from './vkbd.js';
import { Library } from './lib.js';

const BUILD = document.documentElement.dataset.build || 'dev';
const $ = (id) => document.getElementById(id);
// блиттер платы: по умолчанию есть, выбор помнит браузер (кнопка БЛИТ - заново с чистыми образами)
const BLIT = localStorage.getItem('fm-blit') !== '0';
// система: T-72 или RDS, у каждой свои ROM, C: и A: из выпуска FM; ?os=rds и ?os=t72 в адресе важнее памяти браузера
const OSQ = new URLSearchParams(location.search).get('os');
const RDS = OSQ === 'rds' || (OSQ !== 't72' && localStorage.getItem('fm-os') === 'rds');
const OSNAME = RDS ? 'RDS' : 'T-72';
const screen = $('screen'), view = screen.getContext('2d');
// кадр ядра в его точках; на страницу его переносит show()
const shot = document.createElement('canvas'), ctx = shot.getContext('2d');
const statusEl = $('status');
const say = (t) => { statusEl.textContent = t; };

const RATE = 48000, PER_FRAME = RATE / 50;     // звук ядра: 48 кГц, кадр 1/50 с

let M, W, H, BORDER, img, pix;
let running = false, paused = false, frames = 0;

async function fetchBytes(url, label) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(label + ': ' + r.status);
  return new Uint8Array(await r.arrayBuffer());
}

function put(bytes) {
  const p = M._malloc(bytes.length); M.HEAPU8.set(bytes, p); return p;
}

let lib;       // винчестер: библиотека дискет, подгружается по мере обращений (lib.js)

// ---- звук: AudioWorklet с кольцом; кадры эмулятора гонит заполнение кольца ----
let actx = null, node = null, queued = 0, sent = 0, volume = 1, audioAlive = 0;
const WORKLET = `
class Ring extends AudioWorkletProcessor {
  constructor() { super(); this.q = []; this.o = 0; this.played = 0; this.l = 0; this.r = 0;
    this.port.onmessage = (e) => { this.q.push(e.data); }; }
  process(_, out) {
    const L = out[0][0], R = out[0][1]; let i = 0;
    while (i < L.length && this.q.length) {
      const b = this.q[0];
      while (i < L.length && this.o < b.length) { L[i] = this.l = b[this.o++]; R[i] = this.r = b[this.o++]; i++; }
      if (this.o >= b.length) { this.q.shift(); this.o = 0; }
    }
    this.played += i;
    for (; i < L.length; i++) { this.l *= 0.995; this.r *= 0.995; L[i] = this.l; R[i] = this.r; }
    this.port.postMessage(this.played);
    return true;
  }
}
registerProcessor('ring', Ring);`;

async function startAudio() {
  try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch (e) {}
  if (actx) { if (actx.state !== 'running') await actx.resume(); return; }
  actx = new AudioContext({ sampleRate: RATE, latencyHint: 'interactive' });
  const url = URL.createObjectURL(new Blob([WORKLET], { type: 'application/javascript' }));
  await actx.audioWorklet.addModule(url);
  node = new AudioWorkletNode(actx, 'ring', { outputChannelCount: [2] });
  node.port.onmessage = (e) => { queued = sent - e.data; audioAlive = performance.now(); pump(); };
  const g = actx.createGain(); g.gain.value = volume; node.connect(g).connect(actx.destination);
  node._gain = g;
  if (statusEl.textContent.startsWith('Щелкните')) say('');
}

// ---- кадр ----
function frame() {
  frames++;
  const p = M._v_frame();
  pix.set(M.HEAPU8.subarray(p, p + W * H * 4));
  const a = M._v_audio(PER_FRAME) >> 2;
  if (node && actx.state === 'running') {
    node.port.postMessage(M.HEAPF32.slice(a, a + PER_FRAME * 2));
    queued += PER_FRAME; sent += PER_FRAME;
  }
}

// Размер экрана - 1152x864 точек монитора или кратный: точка Вектора ровно 2x3, пропорции 4:3
function layout() {
  const d = window.devicePixelRatio || 1, c = $('screen').closest('.case'), page = document.documentElement.clientWidth;
  const k = Math.floor(Math.min((page - 36) * d / 1152, window.innerHeight * d / 864)), w = 1152 * k / d;
  const fluid = Math.min(912, page - 68);
  c.classList.toggle('exact', w >= fluid * 0.75);      // намного меньше, чем влезает, - лучше сглаженный, но крупный
  c.style.setProperty('--w', w + 'px');
}
// Не влез (или во весь экран) - точка Вектора занимает дробное число точек монитора, и при увеличении «в лоб»
// одни столбцы и строки выходят толще других. Поэтому кадр сначала увеличивается в целое число раз, не меньше
// нужного, а до размера холста сглаженно уменьшается: размывается только граница точек, не больше точки экрана
const big = document.createElement('canvas'), bigx = big.getContext('2d');
let vw = 0, vh = 0;
function fit() {
  const r = screen.getBoundingClientRect(), d = window.devicePixelRatio || 1;
  vw = Math.max(W, Math.round(r.width * d)); vh = Math.max(H, Math.round(r.height * d));
}
function show() {
  ctx.putImageData(img, 0, 0);
  if (screen.width !== vw || screen.height !== vh) { screen.width = vw; screen.height = vh; }
  const bw = W * Math.ceil(vw / W), bh = H * Math.ceil(vh / H);
  if (big.width !== bw || big.height !== bh) { big.width = bw; big.height = bh; }
  bigx.imageSmoothingEnabled = false; bigx.drawImage(shot, 0, 0, bw, bh);
  view.imageSmoothingEnabled = true; view.imageSmoothingQuality = 'high'; view.drawImage(big, 0, 0, vw, vh);
}

let last = 0, acc = 0, drawn = 0;
// звук включен: кадры гонит он, в кольце держим 4-6 кадров (80-120 мс)
const LOW = PER_FRAME * 4, HIGH = PER_FRAME * 6;
function pump() {
  if (!running || paused) return;
  let n = 0;
  if (queued < LOW) while (queued < HIGH && n < 4) { frame(); n++; }
}
function loop(t) {
  requestAnimationFrame(loop);
  if (!running || paused) { last = t; return; }
  let n = 0;
  const audioOn = node && actx.state === 'running' && audioAlive > performance.now() - 500;
  if (!audioOn) {   // без звука: по часам страницы, кадр 20 мс
    acc += Math.min(200, t - (last || t));
    while (acc >= 20 && n < 6) { frame(); acc -= 20; n++; }
    if (acc > 100) acc = 0;
  }
  last = t;
  if (frames !== drawn) {
    drawn = frames;
    show();
    $('ruslat').classList.toggle('on', !!M._v_ruslat());
    screen.classList.toggle('mouse', !!M._v_mouse_enabled());
  }
}

// ---- клавиатура ----
const held = new Set();
function key(e, down) {
  if (!running) return;
  const t = e.target;
  if (t && (t.tagName === 'TEXTAREA' || t.tagName === 'INPUT' || t.isContentEditable)) return;
  const c = KEYMAP[e.code];
  if (c === undefined) return;
  if (e.metaKey && e.code !== 'MetaLeft' && e.code !== 'MetaRight') return;   // Cmd+... браузеру
  e.preventDefault();
  startAudio();
  if (down) { if (held.has(e.code)) return; held.add(e.code); } else held.delete(e.code);
  M._v_key(c, down ? 1 : 0);
}
window.addEventListener('keydown', (e) => key(e, true));
window.addEventListener('keyup', (e) => key(e, false));
window.addEventListener('blur', () => { if (running) for (const c of held) M._v_key(KEYMAP[c], 0); held.clear(); });

// ---- мышь: координаты холста -> точки Вектора (x 0..511, y 0..255 снизу) ----
let mb = 0, lastPos = '';
function toVector(cx, cy) {
  const r = screen.getBoundingClientRect();
  if (!r.width || !r.height) return null;
  const tx = (cx - r.left) * W / r.width, ty = (cy - r.top) * H / r.height;
  const x = Math.floor(tx - BORDER), row = Math.floor(ty + (312 - H) - 40);
  return { x, y: 255 - row, inside: x >= 0 && x < 512 && row >= 0 && row < 256 };
}
function mouse(e, wheel = 0) {
  if (!running) return;
  const v = toVector(e.clientX, e.clientY);
  if (!v) return;
  if (v.inside) lastPos = v.x + ',' + v.y;
  M._v_mouse(v.x, v.y, mb, wheel, v.inside ? 1 : 0);
}
screen.addEventListener('mousemove', (e) => mouse(e));
// FM смотрит мышь раз в кадр. Щелчок без движения перед ним (сенсорная панель, автоматика) сначала двигает
// указатель и только через 2 кадра нажимает; короткий щелчок держим нажатым не меньше 3 кадров
const pressed = {};
screen.addEventListener('mousedown', (e) => {
  e.preventDefault();
  if (!running) return;
  startAudio(); screen.focus({ preventScroll: true });
  const b = [1, 4, 2][e.button] || 0, v = toVector(e.clientX, e.clientY);
  pressed[b] = (async () => {
    if (v && v.inside && v.x + ',' + v.y !== lastPos) { mouse(e); await waitFrames(2); }
    mb |= b; mouse(e);
    await waitFrames(3);
  })();
});
window.addEventListener('mouseup', async (e) => {
  const b = [1, 4, 2][e.button] || 0;
  if (!pressed[b]) return;
  const p = pressed[b];
  await p;
  if (pressed[b] !== p) return;          // за это время успели нажать снова
  pressed[b] = null;
  mb &= ~b; mouse(e);
});
screen.addEventListener('contextmenu', (e) => e.preventDefault());
screen.addEventListener('wheel', (e) => { mouse(e, Math.sign(e.deltaY)); e.preventDefault(); }, { passive: false });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function waitFrames(n) { const f0 = frames; while (frames - f0 < n) await sleep(10); }
async function tap(code, hold = 8) { M._v_key(KEYMAP[code], 1); await waitFrames(hold); M._v_key(KEYMAP[code], 0); await waitFrames(8); }

// ---- скачать образ в нынешнем виде ----
function download(name, bytes) {
  const a = document.createElement('a');
  a.download = name;
  a.href = URL.createObjectURL(new Blob([bytes], { type: 'application/octet-stream' }));
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
}
async function getImage(which) {
  if (which === 'c' || which === 'd') {
    const n = 0x40000, p = M._malloc(n);
    M._v_get_edd(p, which === 'c' ? 0 : 1);
    const out = M.HEAPU8.slice(p, p + n); M._free(p);
    return [which === 'c' ? 'fm-c.edd' : 'fm-d.edd', out];
  }
  M._v_flush();
  if (which === 'a') return ['fm-a.fdd', M.FS.readFile('/a.fdd')];
  if (which === 'b') return ['fm-b.fdd', M.FS.readFile('/b.fdd')];
  await lib.all((n) => say('Винчестер: дискет загружено ' + n + '…'));
  say('');
  return ['fm-hdd.hdd', M.FS.readFile('/hdd.hdd')];
}
for (const a of document.querySelectorAll('a[data-img]')) {
  a.onclick = async (e) => {
    e.preventDefault();
    if (running) try { download(...await getImage(a.dataset.img)); } catch (x) { say('Ошибка: ' + x.message); }
  };
}

// ---- запуск ----
async function boot() {
  say('Загрузка эмулятора…');
  // печать ядра (сброс, виртуальный дисковод) - в отладочный уровень консоли, не в ошибки
  M = await V06X({ locateFile: (f) => f + '?v=' + BUILD, print: (t) => console.debug(t), printErr: (t) => console.debug(t) });
  say('Загрузка образов дисков…');
  const q = '?v=' + BUILD;
  const [rom, c, d, a, b, meta] = await Promise.all([
    fetchBytes((RDS ? 'data/os-rds.rom' : 'data/os-t72hx.rom') + q, 'Система'),
    fetchBytes((RDS ? 'data/c-rds.edd' : 'data/c.edd') + q, 'Квазидиск C:'),
    fetchBytes('data/d.edd' + q, 'Квазидиск D:'),
    fetchBytes((RDS ? 'data/a-rds.fdd' : 'data/a.fdd') + q, 'Дискета A:'),
    fetchBytes('data/b.fdd' + q, 'Дискета B:'),
    fetchBytes('data/lib/meta.bin' + q, 'Винчестер'),
  ]);
  M.FS.writeFile('/a.fdd', a);
  M.FS.writeFile('/b.fdd', b);
  // карта платы до v_init: список образов плата читает при включении
  M.FS.mkdirTree('/sd/fdd');
  lib = new Library(M.FS, 'data/lib/', q, meta);
  lib.onerror = (e) => say('Винчестер: ' + e.message);
  lib.mount('/hdd.hdd');
  // дискеты, которые T-72 ставит на A: и B: при старте
  await Promise.all([1, 5].map((i) => lib.fetch(i)));
  M.ccall('v_init', 'number', ['string', 'string', 'number'], ['/sd', '/combolite.settings', BLIT ? 1 : 0]);
  W = M._v_width(); H = M._v_height(); BORDER = M._v_border();
  shot.width = W; shot.height = H;
  layout(); window.addEventListener('resize', layout);
  new ResizeObserver(() => { fit(); show(); }).observe(screen);
  img = ctx.createImageData(W, H); pix = img.data;
  if (!M.ccall('v_attach_hdd', 'number', ['string'], ['/hdd.hdd'])) throw new Error('винчестер не подключился');
  M.ccall('v_attach_fdd', null, ['string', 'number'], ['/a.fdd', 0]);
  M.ccall('v_attach_fdd', null, ['string', 'number'], ['/b.fdd', 1]);
  for (const [bytes, slot] of [[c, 0], [d, 1]]) { const p = put(bytes); M._v_load_edd(p, bytes.length, slot); M._free(p); }
  const p = put(rom); M._v_load_rom(p, rom.length, 0x100); M._free(p);
  M._v_reset(0);
  running = true;
  requestAnimationFrame(loop);
  say(actx ? '' : 'Щелкните по экрану, чтобы включить звук.');
}

$('reset').onclick = () => { location.reload(); };
$('blit').textContent = BLIT ? 'БЛИТ: ДА' : 'БЛИТ: НЕТ';
$('blit').onclick = () => { localStorage.setItem('fm-blit', BLIT ? '0' : '1'); location.reload(); };
$('os').textContent = 'ОС: ' + OSNAME;
$('os').onclick = () => { localStorage.setItem('fm-os', RDS ? 't72' : 'rds'); location.href = location.pathname; };
const box = document.querySelector('.case');
$('full').onclick = async () => {
  if (document.fullscreenElement || document.webkitFullscreenElement) { (document.exitFullscreen || document.webkitExitFullscreen).call(document); return; }
  const req = box.requestFullscreen || box.webkitRequestFullscreen;
  if (!req) { box.classList.toggle('pseudo-full'); screen.focus({ preventScroll: true }); return; }
  try { await req.call(box); } catch (e) { box.classList.toggle('pseudo-full'); return; }
  try { await navigator.keyboard.lock(['Escape', 'F11']); } catch (e) { /* Safari, Firefox: Esc выходит из полного экрана, есть кнопка АР2 */ }
  screen.focus({ preventScroll: true });
};
document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement) try { navigator.keyboard.unlock(); } catch (e) {} });
const vkUp = buildKeyboard($('vkbd'), (code, down) => { if (running) M._v_key(KEYMAP[code], down ? 1 : 0); },
  () => { startAudio(); screen.focus({ preventScroll: true }); });
$('kbd').onclick = (e) => { const k = $('vkbd'); k.hidden = !k.hidden; if (k.hidden) vkUp(); e.target.classList.toggle('on', !k.hidden);
  screen.focus({ preventScroll: true }); };
$('vol').oninput = (e) => { volume = e.target.value / 100; if (node) node._gain.gain.value = volume; };
$('shot').onclick = () => { const a = document.createElement('a'); a.download = 'fm-' + Date.now() + '.png'; a.href = shot.toDataURL(); a.click(); };
$('build').textContent = BUILD;
for (const a of document.querySelectorAll('a.issue')) a.href += '?body=' + encodeURIComponent('Сборка сайта: ' + BUILD + '\nСистема: ' + OSNAME + '\nБраузер: ' + navigator.userAgent + '\n\nЧто случилось:\n\nКак повторить:\n');

boot().catch((e) => { say('Ошибка: ' + e.message); console.error(e); });
// отладка: кадры без часов страницы, текущий кадр, память
window.fmStep = (n) => { for (let i = 0; i < n; i++) frame(); show(); return frames; };
window.fmPC = () => M._v_pc();
window.fmPeek = (a) => M._v_peek(a);
window.fmDebug = () => ({ frames, running, paused, audio: actx && actx.state, queued, vga: M && M._v_vga_mode(), mouse: M && M._v_mouse_enabled() });
window.fmKey = (code, down) => M._v_key(KEYMAP[code], down ? 1 : 0);
window.fmMouse = (x, y, b) => M._v_mouse(x, y, b, 0, 1);
window.fmImage = (w) => getImage(w);
window.fmMb = () => mb;
window.fmLib = () => lib;

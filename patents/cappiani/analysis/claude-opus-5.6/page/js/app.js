// The page itself: what the controls, the text and the pointer do to the case.

import { Color, Matrix4, Quaternion, Raycaster, Vector2, Vector3 } from './three.js';
import { Case } from './model.js';
import { Stage } from './render.js';
import { bakeTextures } from './textures.js';
import { madeMaterials, inkMaterial, shared } from './materials.js';
import { Pages, faces } from './pages.js';
import { Rig, figures, blend } from './camera.js';
import { Letters } from './letters.js';
import { pieces, rowAt } from './pieces.js';
import { dim, clamp, lerp, smoother, pose } from './dims.js';

const $ = q => document.querySelector(q), $$ = q => [...document.querySelectorAll(q)], root = document.documentElement;
const el = Object.fromEntries(['stage', 'c', 'fig', 'scan', 'lines', 'letters', 'tip', 'say', 't', 'cut', 'abc', 'ink', 'inkBox', 'skins', 'tools', 'piece'].map(k => [k, document.getElementById(k)]));
const calm = matchMedia('(prefers-reduced-motion: reduce)'), narrow = matchMedia('(max-width: 999px)'), night = matchMedia('(prefers-color-scheme: dark)');
const small = matchMedia('(pointer: coarse)').matches || Math.min(screen.width, screen.height) < 700, WHOLE = dim.half + 10;

// ---- where things stand -------------------------------------------------------------------------------

const s = { t: figures[1].t, mix: 0, cut: WHOLE, focus: 0, scan: 1 };    // numbers that glide
let no = 25, letter = '', letterCut = false, hush = 0, pressY = 0, held = null, ready = false;

const views = {
  hero: { target: [0, 200, -330], az: 38, el: 19, dist: 4600, zoom: 1.02, ox: 42 },
  shut: { target: [0, 165, -390], az: 33, el: 21, dist: 4600, zoom: 1.12 },
  back: { target: [0, 290, -330], az: 37, el: 16, dist: 4600, zoom: 1.02 },
  down: { target: [0, 235, -240], az: 29, el: 24, dist: 4600, zoom: 1 },
  pull: { target: [0, 300, -205], az: 77, el: 8, dist: 7200, zoom: .96 },
  take: { target: [0, 220, -300], az: 36, el: 17, dist: 4600, zoom: .76, ox: 185, hold: [-690, 90] },
  numbers: { target: [-226, 118, 44], az: 9, el: 58, dist: 4600, zoom: 8 },
};
// how to look at each lettered part: t (or a range it may stay in), the view, and whether to cut the case open
const partViews = {
  A: { t: [0, 4], az: 52, el: 24, target: [0, 180, -360], zoom: .9, ox: 25 }, B: { t: [2, 2], az: 26, el: 27, target: [0, 160, -200], zoom: 1.05 },
  C: { t: [0, 3], az: 60, el: 17, target: [0, 200, -330], zoom: .92 }, D: { t: [2, 2], az: 42, el: 20, target: [0, 225, -230], zoom: 1.08 },
  E: { t: [2, 2], az: 40, el: 27, target: [30, 200, -150], zoom: 1.12 }, F: { t: [2, 2], az: 24, el: 34, target: [0, 160, -80], zoom: 1.12 },
  G: { t: [2, 2], az: 50, el: 17, target: [-150, 150, 0], zoom: 1.55 }, H: { t: [2, 2], az: 24, el: 13, target: [0, 330, -200], zoom: .98 },
  I: { t: [0, 3], az: 40, el: 38, target: [0, 170, -330], zoom: .86 }, K: { t: [1, 1], az: 50, el: 14, target: [0, 290, -300], zoom: 1.02 },
  L: { t: [3, 3], ...views.pull, cut: true }, M: { t: [0, 0], az: 20, el: 13, target: [0, 165, 0], zoom: 1.75 },
  N: { t: [0, 0], az: 40, el: 24, target: [120, 180, -100], zoom: 1.35 }, O: { t: [0, 0], az: 34, el: -27, target: [0, 130, -400], zoom: 1.02 },
};
const madeOf = { A: 'ABCDEI', D: 'DE', H: 'HK' };                  // parts that take others with them
const LOW = -50, stops = ['Shut', 'Cover back', 'Lid down', 'Ribbon drawn', 'Sheet out'];

let rig = new Rig(), stage, model, pages, letters, mats, spec = { fig: 1 }, turn = null, spin = [0, 0], dirty = true, due = 0, last = 0, flow = false, quality = 1, resized = false;
let room = { x: 0, y: 0, w: 1, h: 1 }, goal = room, size = [0, 0];

const wake = () => { dirty = true; due ||= requestAnimationFrame(frame); };

// ---- gliding ----------------------------------------------------------------------------------------------

const moves = {};
function go(key, to, ms = 900, { delay = 0, then, ease = smoother } = {}) {
  if (calm.matches) ms = delay = 0;
  if (!ms && !delay) { delete moves[key]; s[key] = to; wake(); then?.(); return; }
  moves[key] = { to, ms, ease, then, start: performance.now() + delay }; wake();
}
const goT = (to, o = {}) => { if (to < 3.5) centre(); go('t', to, 260 + 640 * Math.abs(to - s.t) ** .8, o); };
const centre = () => { if (spec.hold) look(views.hero, 1100); };           // with no sheet to show beside it, the case comes back to the middle
const stop = (...keys) => keys.forEach(k => delete moves[k]);

// ---- looking ------------------------------------------------------------------------------------------------

function resolve(q) {
  const { x, y, w, h } = room;
  if (q.fig) { const f = figures[q.fig], k = Math.min(w / f.size[0], h / f.size[1]); return { ...f.view, scale: f.view.scale * k, x: x + (w - f.size[0] * k) / 2 + f.view.at[0] * k, y: y + (h - f.size[1] * k) / 2 + f.view.at[1] * k }; }
  const u = Math.min(w / 1240, h / 1080);
  return { target: q.target, az: q.az, el: q.el, dist: q.dist || 4600, dyaw: q.dyaw || 0, dpitch: q.dpitch || 0, scale: q.zoom * u, x: x + w / 2 + (q.ox || 0) * u, y: y + h / 2 + (q.oy || 0) * u };
}
function current(now = performance.now()) { const to = resolve(spec); if (!turn) return to; const p = clamp((now - turn.start) / turn.ms); if (p >= 1) { turn = null; return to; } return blend(turn.from, to, smoother(p)); }
function look(q, ms = 1300, delay = 0) { const from = current(); spec = q; spin = [0, 0]; turn = calm.matches || !ms ? null : { from, ms, start: performance.now() + delay }; wake(); }
// Take the view into the hand: whatever is on screen becomes an ordinary view that can be turned.
function grip() {
  if (!turn && !spec.fig) return;
  const v = current(), u = Math.min(room.w / 1240, room.h / 1080); turn = null;
  spec = { target: v.target, az: v.az, el: v.el, dist: Math.min(v.dist, 9000), dyaw: v.dyaw, dpitch: v.dpitch, zoom: v.scale / u, ox: (v.x - room.x - room.w / 2) / u, oy: (v.y - room.y - room.h / 2) / u, settling: true };
  leaveFigure();
}
function leaveFigure() { if (fig) { fig = 0; go('scan', 0, 300); marks(); } }
let fig = 1;

function figure(n) {
  drop(false); fig = n; el.scan.src = `img/fig${n}.webp`; const f = figures[n], ms = 1300;
  go('scan', 0, 0); look({ fig: n }, ms); goT(f.t); go('cut', f.cut ?? WHOLE, ms); if (s.mix > .5 || moves.mix) go('mix', 0, 1100, { ease: p => p });
  el.ink.value = 100; go('scan', 1, 600, { delay: ms + 200 }); marks(); if (narrow.matches) el.tools.scrollTo({ left: 999, behavior: calm.matches ? 'auto' : 'smooth' });
}

// ---- the working parts ----------------------------------------------------------------------------------------

function step(k, view) { drop(false); leaveFigure(); const open = view === views.pull; go('cut', open ? 0 : WHOLE, 1000); if (view) look(view, 1300); goT(k, { delay: open && s.t < 2.9 ? 800 : 0 }); marks(); }

function take(n, view = views.take) {
  drop(false); leaveFigure();
  const out = () => { no = n; held = null; pages.choose(n, true); el.piece.value = n; look(view, 1200); goT(4); marks(); };
  if (Math.abs(s.t - 3) > .02 && (no !== n || s.t < 3)) goT(3, { then: out }); else out();
}

// Where the sheet is held up: facing the reader, a little nearer than the case.
function holdUp() {
  const q = resolve(spec), k = Math.PI / 180, a = (q.az + q.dyaw) * k, e = (q.el + q.dpitch) * k, near = 640, f = (q.dist - near) / q.dist, [x, y] = spec.hold || [-600, 130];
  const r = new Vector3(Math.cos(a), 0, -Math.sin(a)), b = new Vector3(Math.sin(a) * Math.cos(e), Math.sin(e), Math.cos(a) * Math.cos(e)), u = new Vector3().crossVectors(b, r);
  return { position: new Vector3(...q.target).addScaledVector(b, near).addScaledVector(r, x * f).addScaledVector(u, y * f),
    quaternion: new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(r, u, b)).multiply(new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), .13)).multiply(new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), .025)) };
}

function choose(l) {                                      // single out a lettered part
  if (!l || l === letter) return drop();
  leaveFigure(); letter = l; shared.uFocus.value.fill(0); for (const p of madeOf[l] || l) shared.uFocus.value[p.charCodeAt(0) - 64] = 1; go('focus', 1, 500);
  const v = partViews[l], t = clamp(s.t, ...v.t); if (t !== s.t) goT(t); look({ ...v }, 1200);
  if (v.cut) { go('cut', 0, 900); letterCut = true; } else if (letterCut || s.cut < WHOLE) { go('cut', WHOLE, 900); letterCut = false; }
  marks();
}
function drop(mark = true) { if (!letter) return; letter = ''; go('focus', 0, 400); if (letterCut) { go('cut', WHOLE, 700); letterCut = false; } if (mark) marks(); }

// ---- words beside the slider ---------------------------------------------------------------------------------

const names = Object.fromEntries($$('#parts [data-p]').map(b => [b.dataset.p, b.querySelector('b').textContent.toLowerCase()]));
function caption() {
  if (letter) { const b = $(`#parts [data-p="${letter}"]`); return `${letter}, ${names[letter]}. ${b.querySelector('q')?.textContent ? '“' + b.querySelector('q').textContent + '”' : ''}`; }
  if (fig) return ['', 'Fig. 1, “with the lids open to disclose the sheet-music.”', 'Fig. 2, a section through the middle, shut.', 'Fig. 3, the same section, open and drawn forward.'][fig];
  const p = pieces[no - 1], t = moves.t?.to ?? s.t;
  return t < .5 ? 'Shut. The cover folds down over the lid.' : t < 1.5 ? 'The cover stands on the top and shows its half of the index.' : t < 2.5 ? 'The lid hangs level on its tape. It is a shelf, and the other half of the index.'
    : t < 3.4 ? 'The ribbon runs behind and under the pile, so the lowest sheets move first.' : `No. ${no}: ${p.title}, from ${p.work}.`;
}
const press = (q, on) => $$(q).forEach(b => b.setAttribute('aria-pressed', on(b)));
function marks() {                                           // bring every control into line with the case
  el.say.textContent = caption(); const mixTo = moves.mix?.to ?? s.mix, cutTo = moves.cut?.to ?? s.cut;
  el.inkBox.hidden = !fig || opening; el.skins.hidden = !el.inkBox.hidden;
  press('[data-look-to]', b => (b.dataset.lookTo === 'made') === mixTo > .5); press('[data-fig]', b => +b.dataset.fig === fig); press('[data-p]', b => b.dataset.p === letter);
  el.cut.setAttribute('aria-pressed', cutTo < dim.half); el.abc.setAttribute('aria-pressed', !!letters?.on);
}
function slide() {
  const t = s.t; if (document.activeElement !== el.t || moves.t) el.t.value = t; el.t.style.setProperty('--p', t / 4);
  const k = Math.round(t); el.t.setAttribute('aria-valuetext', Math.abs(t - k) < .13 ? stops[k] : `between ${stops[Math.floor(t)]} and ${stops[Math.min(4, Math.ceil(t))]}`);
  $$('#stops button').forEach((b, i) => b.classList.toggle('on', Math.abs(t - i) < .13));
}

// ---- pointer --------------------------------------------------------------------------------------------------

const ray = new Raycaster(), spot = new Vector2();
function under(e) {
  const r = el.c.getBoundingClientRect(); spot.set((e.clientX - r.left) / r.width * 2 - 1, 1 - (e.clientY - r.top) / r.height * 2); ray.setFromCamera(spot, rig.camera);
  return ray.intersectObjects(model.meshes.filter(m => m.visible && m !== model.ribbonCap && m !== model.marksMesh), false).find(h => h.point.x < (h.object === model.singleMesh ? shared.uCutHand : shared.uCut).value + 1);
}
function offer(h) {                                       // what a click here would do: [words, action]
  if (!h) return null;
  const m = h.object, t = s.t, part = m.geometry.attributes.part.array[h.face.a], l = part > 0 && part < 16 ? String.fromCharCode(64 + part) : '';
  const row = m.userData.index && t > .8 ? rowAt(m.userData.index, h.uv.x, 1 - h.uv.y) : 0, name = n => `No. ${n}, ${pieces[n - 1].title}`;
  const keep = k => () => { drop(false); leaveFigure(); goT(k); marks(); };
  if (m === model.singleMesh) return [`Put No. ${no} back`, keep(3)];
  if (row) return [name(row), () => take(row)];
  if (m === model.pileMesh && t > 1.6) { const n = Math.floor(h.face.a / model.pile.per) + 1; return [name(n), () => take(n)]; }
  if (m === model.topMesh && t > 1.6) { const n = no === 73 && t > 3 ? 72 : 73; return [name(n), () => take(n)]; }
  if (letters.on && l) return [`${l}, ${names[l]}`, () => choose(l)];
  if (l === 'L') return t < 2.5 ? ['Draw the ribbon', keep(3)] : ['Let the ribbon back', keep(2)];
  if (t < .5) return ['Throw back the cover', keep(1)];
  if ('HKMN'.includes(l) && l) return ['Close the cover', keep(0)];
  if ('FG'.includes(l) && l) return t < 1.5 ? ['Let down the lid', keep(2)] : t < 2.6 ? ['Lift the lid', keep(1)] : null;
  return null;
}
function tip(e, words) { el.tip.hidden = !words; el.c.style.cursor = words ? 'pointer' : 'grab'; if (!words) return; el.tip.textContent = words; const r = el.stage.getBoundingClientRect(), x = e.clientX - r.left, w = el.tip.offsetWidth; el.tip.style.transform = `translate(${clamp(x + 14, 8, r.width - w - 8)}px,${e.clientY - r.top + 18}px)`; }

const down = new Map(); let grab = null, seen = null;
function press1(e) {
  if (!ready || e.button > 0) return; el.c.setPointerCapture(e.pointerId); down.set(e.pointerId, [e.clientX, e.clientY]); finish(); spin = [0, 0]; tip(e, '');
  if (down.size === 2) { const [a, b] = [...down.values()]; grip(); grab = { pinch: Math.hypot(a[0] - b[0], a[1] - b[1]), zoom: spec.zoom }; return; }
  grab = { x: e.clientX, y: e.clientY, at: e.timeStamp, far: 0 };
  const h = under(e); grab.hit = h;
  if (h && h.object.geometry.attributes.part.array[h.face.a] === 12 && s.t > 1.9 && s.t < 3.3) {        // the ribbon itself can be pulled
    const z = dim.lidLen + 40, a = rig.project([0, 0, z]), b = rig.project([0, 0, z + 200]); grab.pull = [(b.x - a.x) / 200, (b.y - a.y) / 200, pose(Math.min(3, s.t)).pull];
  }
}
function drag1(e) {
  if (!down.has(e.pointerId)) { if (e.pointerType === 'mouse') { seen = e; due ||= requestAnimationFrame(frame); } return; }
  const was = down.get(e.pointerId); down.set(e.pointerId, [e.clientX, e.clientY]); if (!grab) return;
  if (grab.pinch) { const [a, b] = [...down.values()]; if (b) { spec.zoom = clamp(grab.zoom * Math.hypot(a[0] - b[0], a[1] - b[1]) / grab.pinch, .5, 14); wake(); } return; }
  const dx = e.clientX - was[0], dy = e.clientY - was[1]; grab.far = Math.max(grab.far, Math.hypot(e.clientX - grab.x, e.clientY - grab.y)); if (grab.far < 5) return;
  if (grab.pull) {
    const [px, py, from] = grab.pull, along = ((e.clientX - grab.x) * px + (e.clientY - grab.y) * py) / (px * px + py * py), want = clamp(from + along / (2 - Math.SQRT2), 0, dim.travel);
    let lo = 2, hi = 3; for (let i = 0; i < 24; i++) { const m = (lo + hi) / 2; pose(m).pull < want ? lo = m : hi = m; } stop('t'); s.t = want < 1 ? 2 : lo; leaveFigure(); marks(); wake(); return;
  }
  grip(); const k = 300 / Math.max(420, Math.min(room.w, room.h * 1.4)); spin = [-dx * k, dy * k]; swing(); wake();
}
// The table gives a little resistance: the eye goes under it only when pushed there.
function swing() {
  let el = clamp(spec.el + spin[1], LOW, 84);
  if (spec.el >= 0 && el < 0) { if (grab) grab.push = (grab.push || 0) - el; if (!(grab?.push > 14)) { el = 0; if (!grab) spin[1] = 0; } }
  spec = { ...spec, az: spec.az + spin[0], el };
}
function lift1(e) {
  if (!down.delete(e.pointerId)) return; const g = grab; if (down.size) { grab = null; return; } grab = null;
  if (g && !g.pinch && g.far < 6 && e.type === 'pointerup' && e.timeStamp - g.at < 600) { spin = [0, 0]; const o = offer(g.hit); if (o) o[1](); else drop(); }
  else if (e.timeStamp - g?.at < 60) spin = [0, 0]; wake();
}
for (const [k, f] of [['pointerdown', press1], ['pointermove', drag1], ['pointerup', lift1], ['pointercancel', lift1]]) el.c.addEventListener(k, f);
el.c.addEventListener('pointerleave', () => { seen = null; el.tip.hidden = true; });
el.c.addEventListener('wheel', e => { if (!e.ctrlKey && !e.metaKey || !ready) return; e.preventDefault(); finish(); grip(); zoom(Math.exp(-e.deltaY * .008)); }, { passive: false });
const zoom = k => { spec = { ...spec, zoom: clamp(spec.zoom * k, .5, 14) }; wake(); };
const zoomTo = k => { grip(); look({ ...spec, zoom: clamp(spec.zoom * k, .5, 14) }, 350); };
el.c.addEventListener('keydown', e => {
  const k = { ArrowLeft: [-8, 0], ArrowRight: [8, 0], ArrowUp: [0, 6], ArrowDown: [0, -6] }[e.key]; if (!ready) return;
  if (k) { grip(); look({ ...spec, az: spec.az + k[0], el: clamp(spec.el + k[1], LOW, 84) }, 220); } else if (e.key === '+' || e.key === '=') zoomTo(1.25); else if (e.key === '-') zoomTo(.8); else if (e.key === 'Escape') drop(); else return; e.preventDefault(); finish();
});

// ---- controls ----------------------------------------------------------------------------------------------------

const on = (q, f) => $$(q).forEach(b => b.addEventListener('click', e => { if (!ready) return; hush = performance.now() + 700; pressY = scrollY; finish(); f(b, e); }));
el.t.addEventListener('input', () => { if (!ready) return; finish(); drop(false); leaveFigure(); stop('t'); s.t = +el.t.value; if (s.t < 3) centre(); marks(); wake(); });
el.t.addEventListener('change', () => { const k = Math.round(s.t); if (ready && Math.abs(s.t - k) < .09) goT(k); });
on('#stops button', (b, e) => { const k = +b.dataset.t; drop(false); leaveFigure(); if (k === 4) take(no); else { goT(k); marks(); } });
on('[data-look-to]', b => { go('mix', b.dataset.lookTo === 'made' ? 1 : 0, 1500, { ease: p => p }); if (fig) { const k = b.dataset.lookTo === 'made' ? 0 : 1; el.ink.value = 100 * k; go('scan', k, 500, { delay: 900 * k }); } marks(); });
on('[data-fig]', b => +b.dataset.fig === fig && b.closest('#tools') ? (leaveFigure(), go('cut', WHOLE, 900), look(views.hero), marks()) : figure(+b.dataset.fig));      // in the text it always shows the figure; on the stage it turns it off again
on('[data-skin]', b => { skin(+b.dataset.skin); if (s.mix < 1 && moves.mix?.to !== 1) go('mix', 1, 1500, { ease: p => p }); marks(); });      // only the finished look has a covering
on('[data-p]', b => choose(b.dataset.p));
on('[data-take]', b => take(+b.dataset.take));
on('#cut', () => { const open = (moves.cut?.to ?? s.cut) >= dim.half; leaveFigure(); letterCut = false; go('cut', open ? 0 : WHOLE, 1100); const az = ((spec.az ?? 90) % 360 + 360) % 360; if (open && (az < 35 || az > 150)) look({ ...views.pull }, 1200); marks(); });
on('#abc', () => { letters.on = !letters.on; marks(); wake(); });
on('#nearer', () => zoomTo(1.3)); on('#farther', () => zoomTo(1 / 1.3)); on('#again', () => { drop(false); leaveFigure(); go('cut', WHOLE, 900); look(views.hero); marks(); });
on('#numbers', () => step(3, narrow.matches ? { ...views.numbers, target: [-245, 118, 44], zoom: 14 } : views.numbers));
el.ink.addEventListener('input', () => { stop('scan'); s.scan = el.ink.value / 100; wake(); });
el.piece.innerHTML = pieces.map(p => `<option value="${p.no}">${p.no}. ${p.title}, ${p.work}</option>`).join(''); el.piece.value = no;
el.piece.addEventListener('change', () => { if (ready) { finish(); take(+el.piece.value); } });
function skin(k) { shared.uPlush.value = k; mats.skin.sheen = k ? 1 : .001; press('[data-skin]', b => +b.dataset.skin === k); wake(); }

// The text plays the case as it goes by.
const scenes = {
  shut: () => step(0, views.shut), back: () => step(1, views.back), down: () => step(2, views.down), pull: () => step(3, views.pull), take: () => { go('cut', WHOLE, 700); take(no); },
  parts: () => { step(2, { ...views.hero, zoom: .92 }); letters.on = true; marks(); }, close: () => figure(1), rest: () => { step(3, views.hero); if (s.mix < 1 && !moves.mix) go('mix', 1, 1400, { ease: p => p }); marks(); },
};
let scene = '';
const watch = new IntersectionObserver(list => { for (const e of list) if (e.isIntersecting && ready && scrollY > 40) { const n = e.target.dataset.scene; if (n !== scene) { if (scene === 'parts') letters.on = false; scene = n; if (performance.now() > hush || Math.abs(scrollY - pressY) > innerHeight / 2) { finish(); scenes[n]?.(); } marks(); } } }, { rootMargin: narrow.matches ? '-66% 0px -28% 0px' : '-46% 0px -46% 0px' });

// ---- size and light ------------------------------------------------------------------------------------------------

function layout() {
  if (narrow.matches) { const past = clamp(scrollY - $('header').offsetHeight, 0, el.stage.offsetHeight * .34); el.stage.style.setProperty('--crop', past + 'px'); el.stage.classList.toggle('low', past > 12); }
  else { el.stage.style.setProperty('--crop', '0px'); el.stage.classList.remove('low'); }
  const r = el.fig.getBoundingClientRect(), q = el.stage.getBoundingClientRect(), w = el.stage.clientWidth, h = el.stage.clientHeight;
  goal = { x: r.left - q.left, y: r.top - q.top, w: r.width, h: r.height }; if (size[0] !== w || size[1] !== h) { size = [w, h]; room = goal; if (stage) sharpen(); } wake();
}
// Changing the canvas's size empties it, so that waits until a frame is about to be drawn.
function sharpen() { resized = true; wake(); }
function fit() { resized = false; const [w, h] = size; stage.resize(w, h, Math.max(.7, Math.min(devicePixelRatio, 2, Math.sqrt((small ? 1.5e6 : 3e6) / (w * h))) * quality)); }
// A machine that cannot keep up is given less to do: each frame drawn once, not twice; then half the lamps; then fewer
// pixels, if it is still slow. A step that does not help is taken back, since the delay may lie elsewhere (some
// browsers hold a page to 30 frames a second), and after three of those no more are tried. A machine that was only
// busy for a while gets its steps back, one after every ten smooth stretches; if one fails, the next waits four times as long.
const pace = { ms: [], least: small ? 1 : 0, step: small ? 1 : 0, was: Infinity, vain: 0, fine: 0, wait: 10, tried: false };
function keepUp(ms) {
  pace.ms.push(ms); if (pace.ms.length < 30) return;
  const mean = pace.ms.sort((a, b) => a - b).slice(0, 26).reduce((a, b) => a + b) / 26; pace.ms = [];       // a few long frames say nothing, so four are left out
  if (mean < (pace.step < 2 ? 20.5 : 27)) {
    pace.was = Infinity; if (++pace.fine < pace.wait || pace.step === pace.least) return;
    pace.step--; pace.tried = true; pace.fine = 0;
  } else {
    if (pace.tried && pace.fine < pace.wait) pace.wait *= 4; pace.tried = false; pace.fine = 0;
    if (mean > pace.was * .93) { pace.step--; pace.vain++; pace.was = Infinity; } else if (pace.step < 6 && pace.vain < 3) { pace.step++; pace.was = mean; } else return;
  }
  stage.twice = pace.step < 1; stage.lighten(pace.step > 1); quality = .8 ** Math.max(0, pace.step - 2); sharpen();
}
function light() {
  const dark = root.dataset.theme ? root.dataset.theme === 'dark' : night.matches, b = stage.back;
  b.a.set('#2f7f8b'); b.b.set('#0d434e'); b.ink.setRGB(.055, .05, .05); b.paper.setRGB(...(dark ? [.875, .87, .855] : [.985, .98, .965])); b.wash.setRGB(.96, .60, .56); wake();
}

// ---- every frame ------------------------------------------------------------------------------------------------------

function frame(now) {
  due = 0; if (!ready) return; const gap = now - last, dt = Math.min(60, gap), kept = flow; last = now; flow = false; let moving = dirty || !!turn; dirty = false;
  for (const k of Object.keys(moves)) {
    const m = moves[k]; if (now < m.start) { due ||= requestAnimationFrame(frame); continue; } m.from ??= s[k];
    const p = m.ms ? clamp((now - m.start) / m.ms) : 1; s[k] = lerp(m.from, m.to, p >= 1 ? 1 : m.ease(p)); moving = true; if (p >= 1) { delete moves[k]; m.then?.(); }
  }
  if (!grab && Math.hypot(...spin) > .02) { const f = Math.pow(.92, dt / 16.7); spin = spin.map(v => v * f); swing(); moving = true; } else if (!grab) spin = [0, 0];
  if (spec.settling) { const f = Math.pow(.86, dt / 16.7); let left = 0; for (const k of ['dyaw', 'dpitch', 'ox', 'oy']) { spec[k] = (spec[k] || 0) * f; left += Math.abs(spec[k]); } spec.dist = lerp(4600, spec.dist, f); if (left < .05) spec.settling = false; moving = true; }
  const gapTo = Math.max(...'xywh'.split('').map(k => Math.abs(room[k] - goal[k]))); if (gapTo > .5) { const f = calm.matches ? 0 : Math.pow(.78, dt / 16.7); room = Object.fromEntries('xywh'.split('').map(k => [k, lerp(goal[k], room[k], f)])); moving = true; } else room = goal;

  if (s.t > 3.0001) held ||= holdUp(); else held = null;
  const ground = [s.mix > (narrow.matches ? .46 : .4), s.mix > .64].map(v => v ? 'made' : 'drawn');        // words change colour as the wash passes them
  if (el.stage.dataset.look !== ground[0]) el.stage.dataset.look = ground[0]; if (document.body.dataset.look !== ground[1]) document.body.dataset.look = ground[1];
  const view = current(now); stage.mix = s.mix; shared.uFocusAmt.value = s.focus; model.set(s.t, { sheet: no - 1, show: held }); model.section(s.cut);
  if (resized) fit();
  const more = stage.draw(rig, view, moving);
  if (moving) { rig.apply(view, ...size); letters.update(rig, model, s.cut, { ...room, h: room.h + (narrow.matches ? 0 : 30) }, letter); if (fig && s.scan > .05) for (const n of [el.letters, el.lines]) n.style.visibility = 'hidden'; else for (const n of [el.letters, el.lines]) n.style.visibility = ''; el.scan.style.opacity = s.scan; el.scan.style.display = s.scan > .003 ? '' : 'none'; slide(); }
  if (seen && !moving && !grab) { const e = seen; seen = null; tip(e, offer(under(e))?.[0]); }
  if (moving && kept && s.mix > .99) keepUp(Math.min(gap, 200));
  if (moving || more || seen || Object.keys(moves).length || turn) { due ||= requestAnimationFrame(frame); flow = true; }
}

// ---- opening ------------------------------------------------------------------------------------------------------------
// The patent's own Fig. 1 is on the page before anything else. The model is drawn under it from the same
// spot, the scan fades, the colour comes in, and the case turns toward the reader.

let opening = false;
function open() {
  if (calm.matches || scrollY > innerHeight * .3) { s.mix = 1; s.scan = 0; fig = 0; spec = views.hero; el.scan.classList.remove('black'); marks(); wake(); return; }
  opening = true; marks(); go('scan', 0, 900, { delay: 500 }); go('mix', 1, 2300, { delay: 1300, ease: p => p, then: () => { opening = false; el.scan.classList.remove('black'); } });
  setTimeout(() => { if (!opening) return; fig = 0; look(views.hero, 2100); marks(); }, 2000); 
}
function finish() { if (!opening) return; opening = false; stop('scan', 'mix'); s.scan = 0; s.mix = 1; fig = 0; el.scan.classList.remove('black'); if (spec.fig) look(views.hero, 900); marks(); }

const kindOf = { skin: m => /cover$/.test(m.name) ? 'cover' : 'case_', plain: m => /Flange/.test(m.name) ? 'flange' : 'plain', lining: () => 'lining', brass: m => /Wear/.test(m.name) ? 'plate' : 'metal', brassCut: () => 'cut', silk: () => 'silk', silkCut: () => 'blank', tape: () => 'tape', pile: () => 'pile', pileCut: () => 'pile', topFace: () => 'page', indexF: () => 'page', indexH: () => 'page', rubber: () => 'solid', millboard: () => 'cut' };
function inksFor(m) {
  const out = new Map();
  m.meshes.forEach((q, i) => {
    const k = q.userData.mat; if (q === m.singleMesh) { out.set(q, [inkMaterial('page', i + 1, { map: pages.drawn.title, inHand: true }), inkMaterial('pile', i + 1, { inHand: true })]); return; }
    if (q === m.marksMesh) { out.set(q, inkMaterial('numbers', m.meshes.indexOf(m.pileMesh) + 1, { map: pages.drawn.numbers })); return; }
    out.set(q, inkMaterial(kindOf[k](q), i + 1, { map: pages.drawn[k === 'topFace' ? 'top' : k] || null, lean: /cover|lid/i.test(q.name) ? -1 : 1 }));
  });
  return out;
}

async function start() {
  const fonts = Promise.all(faces.map(f => document.fonts.load(f, 'AÖé ab12'))).catch(() => {}); let late = false;
  await Promise.race([fonts, new Promise(r => setTimeout(() => { late = true; r(); }, 2500))]);
  stage = new Stage(el.c, small ? { lamps: { keys: 36, skies: 28, tile: 384 }, twice: false, detail: .5 } : {});
  const tx = bakeTextures(stage.renderer); pages = new Pages(Math.min(8, stage.renderer.capabilities.getMaxAnisotropy()), small ? 2.6 : 4);
  mats = madeMaterials({ tSkin: tx.alligator, tPlush: tx.plush, tGrain: tx.grain, tPaper: tx.paper }, pages.made);
  model = new Case(mats); stage.setModel(model, inksFor(model)); letters = new Letters(el.letters, el.lines, names, choose);
  layout(); fit(); light(); if (late) fonts.then(() => { pages.redraw(); wake(); });
  // draw once in each look before showing anything, so that nothing stalls once it moves
  model.set(s.t, { sheet: no - 1, show: held = holdUp() }); model.section(s.cut); for (const m of [1, 0]) { stage.mix = m; stage.draw(rig, resolve(spec), true); }
  ready = true; root.classList.add('live'); open(); frame(performance.now()); $$('[data-scene]').forEach(n => watch.observe(n));
  new MutationObserver(light).observe(root, { attributeFilter: ['data-theme'] }); night.addEventListener('change', light);
  new ResizeObserver(layout).observe(el.stage); addEventListener('scroll', layout, { passive: true }); narrow.addEventListener('change', layout);
  for (const n of [2, 3]) new Image().src = `img/fig${n}.webp`;
  window.claude?.hot?.snapshot?.(() => ({ t: s.t, no, look: s.mix > .5 }));
}
el.c.addEventListener('webglcontextlost', e => { e.preventDefault(); ready = false; root.classList.remove('live'); el.say.textContent = 'The drawing stopped. Reload the page to bring the model back.'; });
start().catch(e => { console.error(e); root.classList.add('flat'); el.scan.style.display = ''; el.scan.style.opacity = 1; el.say.textContent = document.querySelector('script[data-plain]').dataset.plain; });
// what the model is doing, for tests
Object.assign(window, { caseState: () => ({ ...s, no, letter, fig, ready, opening, spec, quality, twice: stage?.twice, lamps: stage?.lamps.disc.length + stage?.lamps.sky.length, drawn: stage?.lamps.drawn, idle: !due, moving: Object.keys(moves), turn: !!turn, count: stage?.count }) });

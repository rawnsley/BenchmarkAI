// Ink on paper: the two index tablets and the title page of whichever piece is in hand.

import { CanvasTexture, SRGBColorSpace } from './three.js';
import { pieces, tablets, numberGrid } from './pieces.js';

export const faces = ['600 40px Besley', '400 40px "Old Standard TT"', 'italic 400 40px "Old Standard TT"', '700 40px "Old Standard TT"', '400 40px "Pinyon Script"', '400 40px "Vast Shadow"'];
const hand = (px) => `400 ${px}px "Pinyon Script", "Snell Roundhand", cursive`;
const text = (px, s = '400') => `${s} ${px}px "Old Standard TT", "Times New Roman", serif`;
const slab = (px, s = 600) => `${s} ${px}px Besley, Georgia, serif`;

function rng(seed) { let a = seed; return () => { a = (a * 1664525 + 1013904223) >>> 0; return a / 4294967296; }; }
function canvas(w, h) { const c = document.createElement('canvas'); c.width = Math.round(w); c.height = Math.round(h); return c; }
function texture(c, aniso) { const t = new CanvasTexture(c); t.colorSpace = SRGBColorSpace; t.anisotropy = aniso; return t; }

// drawn: black on white, for the engraved look; otherwise a ledger page, ruled in blue and red and written in brown ink.
export function indexCanvas(which, scale, drawn, chosen = 0) {
  const t = tablets[which], c = canvas(t.width * scale, t.height * scale), g = c.getContext('2d'), rnd = rng(which === 'F' ? 11 : 32); g.scale(scale, scale);
  const W = t.width, H = t.height, cw = W / t.columns, nc = cw * .149;
  g.fillStyle = drawn ? '#fff' : '#ece2c8'; g.fillRect(0, 0, W, H);
  if (!drawn) { const v = g.createRadialGradient(W / 2, H / 2, H * .3, W / 2, H / 2, W * .62); v.addColorStop(0, 'rgba(255,250,236,.55)'); v.addColorStop(1, 'rgba(170,130,70,.20)'); g.fillStyle = v; g.fillRect(0, 0, W, H);
    for (let i = 0; i < 26; i++) { g.fillStyle = `rgba(140,96,40,${.03 + .05 * rnd()})`; g.beginPath(); g.arc(rnd() * W, rnd() * H, .4 + 1.6 * rnd(), 0, 7); g.fill(); } }
  if (chosen >= t.from && chosen <= t.to) { const k = chosen - t.from, x = Math.floor(k / t.rows) * cw, y = t.head + (k % t.rows) * t.pitch; g.fillStyle = drawn ? '#f3c9c4' : 'rgba(200,30,44,.20)'; g.fillRect(x + .5, y, cw - 1, t.pitch); }
  const rule = (x0, y0, x1, y1, w, s) => { g.lineWidth = w; g.strokeStyle = s; g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke(); };
  for (let r = 0; r <= t.rows; r++) { const y = t.head + r * t.pitch; if (r || which === 'F') rule(0, y, W, y, drawn ? 1.15 : .55, drawn ? '#000' : 'rgba(52,96,138,.62)'); }
  for (let k = 0; k < t.columns; k++) { const x = k * cw; if (k) rule(x, 0, x, H, drawn ? 1.5 : .75, drawn ? '#000' : 'rgba(178,44,48,.72)'); rule(x + nc, 0, x + nc, H, drawn ? 1.5 : .75, drawn ? '#000' : 'rgba(178,44,48,.72)'); }
  if (drawn) { g.lineWidth = 1.6; g.strokeStyle = '#000'; g.strokeRect(.8, .8, W - 1.6, H - 1.6); }
  g.textBaseline = 'alphabetic';
  for (let n = t.from; n <= t.to; n++) {
    const k = n - t.from, x = Math.floor(k / t.rows) * cw, y = t.head + (k % t.rows + 1) * t.pitch, p = pieces[n - 1];
    const ink = drawn ? '#000' : `rgba(${52 + 18 * rnd()},${30 + 10 * rnd()},${22},${.86 + .12 * rnd()})`;
    g.fillStyle = ink; g.save(); g.translate(x + nc / 2, y - 5.4 + (rnd() - .5) * .7); g.textAlign = 'center'; g.font = hand(17.5); g.fillText(n, 0, 0); if (drawn) g.fillText(n, .25, 0); g.restore();
    g.save(); g.translate(x + nc + 4.5 + rnd() * 2.2, y - 5.6 + (rnd() - .5) * .8); g.rotate((rnd() - .5) * .007); g.textAlign = 'left';
    const s = `${p.index}, ${p.by}`, room = cw - nc - 9; let px = 17.2; g.font = hand(px); const m = g.measureText(s).width; if (m > room) { px = Math.max(11.5, px * room / m); g.font = hand(px); const m2 = g.measureText(s).width; if (m2 > room) g.scale(room / m2, 1); }
    g.fillText(s, 0, 0); if (drawn) g.fillText(s, .25, 0); g.restore();
  }
  return c;
}

function fit(g, s, make, size, room) { g.font = make(size); const w = g.measureText(s).width; if (w > room) { size *= room / w; g.font = make(size); } return size; }
function lines(g, s, make, size, room) {               // at most two lines, broken where they balance
  g.font = make(size); if (g.measureText(s).width <= room) return [[s], size];
  const w = s.split(' '); if (w.length < 2) return [[s], fit(g, s, make, size, room)];
  let best = null; for (let i = 1; i < w.length; i++) { const a = w.slice(0, i).join(' '), b = w.slice(i).join(' '), m = Math.max(g.measureText(a).width, g.measureText(b).width); if (!best || m < best[1]) best = [[a, b], m]; }
  return [best[0], best[1] > room ? size * room / best[1] : size];
}

export function titleCanvas(n, scale, drawn = false) {
  const W = 548, H = 697, c = canvas(W * scale, H * scale), g = c.getContext('2d'), p = pieces[n - 1], rnd = rng(900 + n); g.scale(scale, scale);
  const ink = drawn ? '#000' : '#1d1712';
  g.fillStyle = drawn ? '#fff' : ['#efe5cd', '#f1e8d4', '#ebdfc4', '#e9e2d2'][n % 4]; g.fillRect(0, 0, W, H);
  if (!drawn) { const v = g.createRadialGradient(W / 2, H * .45, 120, W / 2, H / 2, 470); v.addColorStop(0, 'rgba(255,252,242,.5)'); v.addColorStop(1, 'rgba(150,105,50,.22)'); g.fillStyle = v; g.fillRect(0, 0, W, H); }
  g.strokeStyle = g.fillStyle = ink; g.textAlign = 'center'; g.textBaseline = 'alphabetic';
  // border: thick and thin rules with quartered corners
  const foot = 34;                                       // the bottom margin, kept clear for the owner's number
  const box = (d, r, w) => { g.lineWidth = w; g.beginPath(); const x0 = d, y0 = d, x1 = W - d, y1 = H - d - foot; g.moveTo(x0 + r, y0); g.lineTo(x1 - r, y0); g.arc(x1, y0, r, Math.PI, Math.PI / 2, true); g.lineTo(x1, y1 - r); g.arc(x1, y1, r, -Math.PI / 2, Math.PI, true); g.lineTo(x0 + r, y1); g.arc(x0, y1, r, 0, -Math.PI / 2, true); g.lineTo(x0, y0 + r); g.arc(x0, y0, r, Math.PI / 2, 0, true); g.closePath(); g.stroke(); };
  box(27, 26, 3.4); box(33.5, 26, 1); box(39, 28, .7);
  for (const [x, y] of [[27, 27], [W - 27, 27], [27, H - 27 - foot], [W - 27, H - 27 - foot]]) { g.lineWidth = 1; for (const r of [5, 9.5]) { g.beginPath(); g.arc(x, y, r, 0, 7); g.stroke(); } g.beginPath(); g.arc(x, y, 2.2, 0, 7); g.fill(); }
  const cx = W / 2; let y = 108;
  g.font = text(17, 'italic 400'); g.fillText('Aria from', cx, y); y += 34;
  let s = fit(g, p.work, q => slab(q, 700), 32, 400); g.fillText(p.work, cx, y); y += 22;
  g.lineWidth = 1; g.beginPath(); g.moveTo(cx - 62, y); g.lineTo(cx - 9, y); g.moveTo(cx + 9, y); g.lineTo(cx + 62, y); g.stroke(); g.beginPath(); g.ellipse(cx, y, 4.6, 2.8, 0, 0, 7); g.fill();
  const [ls, size] = lines(g, p.title, q => `400 ${q}px "Vast Shadow", Besley, serif`, 47, 424); g.font = `400 ${size}px "Vast Shadow", Besley, serif`;
  const gap = size * 1.34; y = 306 - (ls.length - 1) * gap / 2; for (const l of ls) { g.fillText(l, cx, y); y += gap; }
  // a lyre, in a few strokes
  g.save(); g.translate(cx, 424); g.lineCap = 'round'; g.lineWidth = 2.6; for (const m of [-1, 1]) { g.beginPath(); g.moveTo(m * 5, 34); g.bezierCurveTo(m * 34, 30, m * 34, 2, m * 19, -10); g.bezierCurveTo(m * 9, -19, m * 11, -34, m * 25, -36); g.stroke(); g.beginPath(); g.arc(m * 25.5, -33, 2.8, 0, 7); g.fill(); }
  g.lineWidth = 2; g.beginPath(); g.moveTo(-17, -20); g.lineTo(17, -20); g.stroke(); g.lineWidth = .75; for (let i = -3; i <= 3; i++) { g.beginPath(); g.moveTo(i * 3.1, -20); g.lineTo(i * 2.5, 30); g.stroke(); } g.lineWidth = 2.6; g.beginPath(); g.moveTo(-11, 37); g.lineTo(11, 37); g.stroke(); g.restore();
  g.font = text(17, 'italic 400'); g.fillText('music by', cx, 507); s = fit(g, p.by, q => slab(q, 700), 30, 380); g.fillText(p.by, cx, 541);
  g.font = text(15.5); g.fillText('Voice and pianoforte', cx, 579);
  // the owner's number, in the corner the patent asks for
  g.textAlign = 'left'; g.fillStyle = drawn ? '#000' : '#3a2016'; g.font = hand(46); g.save(); g.translate(30, H - 17); g.rotate(-.03 + rnd() * .02); g.fillText(n, 0, 0); if (drawn) g.fillText(n, .6, 0); g.restore();
  return c;
}

// Every piece's number, for the steps of the pile: ink only, no paper.
export function numbersCanvas() {
  const { columns, rows, width: W, height: H } = numberGrid, c = canvas(columns * W, rows * H), g = c.getContext('2d'); g.fillStyle = g.strokeStyle = '#000'; g.textAlign = 'center'; g.textBaseline = 'alphabetic'; g.lineWidth = 2.2; g.lineJoin = 'round';
  for (const { no } of pieces) { const x = ((no - 1) % columns + .5) * W, y = Math.floor((no - 1) / columns) * H + H * .86; g.font = hand(92); g.fillText(no, x, y, W - 6); g.strokeText(no, x, y, W - 6); }
  return c;
}

export class Pages {
  constructor(aniso, scale) {
    this.scale = scale; const a = c => texture(c, aniso);
    this.made = { indexF: a(indexCanvas('F', scale, false)), indexH: a(indexCanvas('H', scale, false)), title: a(titleCanvas(25, scale * .62)), top: a(titleCanvas(73, scale * .5)), numbers: a(numbersCanvas()) };
    this.drawn = { indexF: a(indexCanvas('F', scale, true)), indexH: a(indexCanvas('H', scale, true)), title: a(titleCanvas(25, scale * .62, true)), top: a(titleCanvas(73, scale * .5, true)) };
    this.drawn.numbers = this.made.numbers; this.no = 25;
  }
  #put(t, c) { t.image = c; t.needsUpdate = true; }
  redraw() { this.#put(this.made.numbers, numbersCanvas()); for (const [set, d] of [[this.made, false], [this.drawn, true]]) { for (const k of ['F', 'H']) this.#put(set['index' + k], indexCanvas(k, this.scale, d, this.chosen)); this.#put(set.title, titleCanvas(this.no, this.scale * .62, d)); this.#put(set.top, titleCanvas(this.no === 73 ? 72 : 73, this.scale * .5, d)); } }
  choose(n, mark) { const old = this.chosen, last = this.no; this.no = n; this.chosen = mark ? n : 0; const { made, drawn } = this; this.#put(made.title, titleCanvas(n, this.scale * .62)); this.#put(drawn.title, titleCanvas(n, this.scale * .62, true));
    if ((last === 73) !== (n === 73)) for (const [q, d] of [[made, false], [drawn, true]]) this.#put(q.top, titleCanvas(n === 73 ? 72 : 73, this.scale * .5, d));
    for (const k of ['F', 'H']) { const t = tablets[k], has = q => q >= t.from && q <= t.to; if (has(old) || has(this.chosen)) { this.#put(made['index' + k], indexCanvas(k, this.scale, false, this.chosen)); this.#put(drawn['index' + k], indexCanvas(k, this.scale, true, this.chosen)); } } }
}

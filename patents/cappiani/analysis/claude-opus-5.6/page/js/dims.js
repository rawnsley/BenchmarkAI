// The case, as numbers.
//
// Lengths are in units of one scan pixel of the patent sheet (300 to the inch), read off Figs. 2
// and 3 by fitting straight lines to the ink. Where the two figures differ, this is the mean.
// Axes: x to the viewer's right, y up, z toward the viewer. z = 0 is the front edge of the bottom B.

import { ribbonFrames } from './ribbon-frames.js';

export const MM = 0.51;            // one unit in millimetres, if the sheets are 14 inches long

export const dim = {
  half: 320,                       // outer face of the sides C and of the cover's flanges K
  flange: 309.5,                   // outer face of the flanges D
  inner: 299,                      // inner face of C and D
  height: 358, roof: 349.2, floor: 10,
  rear: -818, rearIn: -808.5,
  hingeZ: -138.4, footZ: -86.5,    // the slanted joint between C and K, at the top and at the bottom
  bevelY: 275.8, bevelZ: -76.5,    // the cut corner E of flange D
  coverOut: 13.2, coverIn: 2.4,    // outer and inner face of H when shut
  lidLen: 269, lidThick: 12, lidHalf: 297, lidOpen: 92.28,
  paperHalf: 274, paperLen: 697, paperRear: -795,
  pileBase: 12.4, pitch: 247 / 73, count: 73, travel: 242,
  ribbonHalf: 38.5, ribbonFree: 407, tail: 72, rod: 5,
  glueFrom: -512, glueTo: -545,
  table: -10,
};

const rad = Math.PI / 180;
export const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = t => { t = clamp(t); return t * t * (3 - 2 * t); };
export const smoother = t => { t = clamp(t); return t * t * t * (t * (6 * t - 15) + 10); };
export const span = (t, a, b) => clamp((t - a) / (b - a));

// Front edge of the case side C at height y: the slanted line that the cover's flange K shuts against.
export const jointZ = y => lerp(dim.footZ, dim.hingeZ, y / dim.height);

// The lid F turns about the top front edge of B.
export const lidPivot = { y: dim.floor, z: 0 };
export function onLid(r, off, angle) {           // r along the lid from its hinge, off from its outer face inward
  const a = angle * rad, c = Math.cos(a), s = Math.sin(a);
  return { y: lidPivot.y + r * c + off * s, z: lidPivot.z + r * s - off * c };
}
const openIn0 = onLid(0, dim.lidThick, dim.lidOpen), openIn1 = onLid(dim.lidLen, dim.lidThick, dim.lidOpen);
const lidSlope = (openIn1.y - openIn0.y) / (openIn1.z - openIn0.z);

// Sheets pushed out over the front edge have to climb on to the lid, which lies one lid's thickness
// higher than the bottom. As in Fig. 3 it is the lowest pieces that take up the step.
const RAMP = 88;
export function lift(z) {
  if (z <= -RAMP) return 0;
  const step = openIn0.y - dim.floor;
  if (z < openIn0.z) return step * smoother((z + RAMP) / (openIn0.z + RAMP));
  return step + (Math.min(z, 420) - openIn0.z) * lidSlope;
}

// Underside of place i in the pile at z.
export const level = (i, z) => dim.pileBase + i * dim.pitch + lift(z) * (1 - smoother(i / 34));

// How far piece i (0 = bottom, No. 1) has slid forward when the bottom one has slid by d.
// The ribbon works up the back of the pile at 45 degrees, so each piece starts later than the one below.
export const slide = (i, d) => Math.max(0, d - i * dim.pitch * (dim.travel / 248));

// ---- the ribbon L -------------------------------------------------------------------------------
// Centre line in the (z, y) plane, from the glued end under the top to the loose tip. Its length never changes.

const RT = 1.3;                                   // how far the ribbon's middle stands off what it lies on
const base = z => dim.floor + RT + lift(z);

const START = -93;                                // where the ribbon comes out from under the pile
const lidEnd = openIn1.z;
function ground(z) {                              // what the laid-out ribbon rests on, lid down
  if (z <= lidEnd - 6) return base(z);
  return lerp(base(lidEnd - 6), dim.table + RT, smooth((z - lidEnd + 6) / 78));
}

// The recorded tumble of the loose end, as [z, y] points evenly spaced along it.
function recorded(t) {
  const f = ribbonFrames, k = clamp((t - f.t0) / (f.t1 - f.t0)) * (f.data.length - 1);
  const i = Math.min(f.data.length - 2, Math.floor(k)), u = k - i, A = f.data[i], B = f.data[i + 1], out = [];
  for (let j = 0; j < f.points; j++) out.push([lerp(A[2 * j], B[2 * j], u) / 5, lerp(A[2 * j + 1], B[2 * j + 1], u) / 5 + .6]);
  return out;
}

// The loose end laid out flat: over the lid, down to the table, over the weight, and the curl of the tail.
function laidOut(total, n) {
  const ds = total / n, rodAt = total - dim.tail, out = [[START, base(START)]];
  let z = START, y = base(START);
  for (let i = 1; i <= n; i++) {
    const s = i * ds, zi = z + ds * .5, u = (s - rodAt) / 9;
    let a = Math.atan2(ground(zi + 1) - ground(zi - 1), 2) - u * Math.exp(-u * u) * 1.55;
    if (s > rodAt + 4) a = lerp(1.02, -1.45, smooth((s - rodAt - 4) / (dim.tail - 4) * 1.02));
    z += Math.cos(a) * ds; y = Math.max(ground(z), y + Math.sin(a) * ds);
    out.push([z, y]);
  }
  return out;
}

export function ribbonLine({ t, pull }) {
  const top = dim.roof - RT, backY = dim.pileBase + dim.count * dim.pitch, back = dim.paperRear - 1.4;
  const yb = Math.min(backY - 3, dim.floor + RT + pull);
  const fixed = [[dim.glueFrom, top], [dim.glueTo, top], [back - .4, backY + 1.2], [back - 1.2, backY - 1.5], [back - 1.2, yb]];
  fixed.push(pull > 0 ? [back - 1.2 + (yb - dim.floor - RT), dim.floor + RT] : [back + 2, dim.floor + RT]);
  // pushed forward by the 45-degree slope, the ribbon gains (2 - root 2) of what the bottom sheet moves
  const total = dim.ribbonFree + pull * (2 - Math.SQRT2), n = ribbonFrames.points - 1;
  const mix = smooth((t - 2.18) / .12);
  let free = mix < 1 ? recorded(t) : null;
  if (mix > 0) { const laid = laidOut(total, n); free = free ? free.map((p, i) => [lerp(p[0], laid[i][0], mix), lerp(p[1], laid[i][1], mix)]) : laid; }
  const k = (total - dim.tail) / total * n, i = Math.min(n - 1, Math.floor(k)), u = k - i;
  const p = free[i], q = free[i + 1], L = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1;
  const rod = { z: lerp(p[0], q[0], u) + (q[1] - p[1]) / L * (dim.rod + RT), y: lerp(p[1], q[1], u) - (q[0] - p[0]) / L * (dim.rod + RT) };
  return { fixed, free, rod, total };
}

// ---- the tape G ---------------------------------------------------------------------------------
// Glued to flange D and to the lid. A band of fixed length: whatever the lid does not take up bulges inward.
export const tape = { half: 22.6, y: 175.5, z: -20, r: 144, length: 0 };
{
  const p = onLid(tape.r, dim.lidThick, dim.lidOpen);
  tape.length = Math.hypot(p.y - tape.y, p.z - tape.z) + .35;
}
export function tapeLine(lid) {
  const A = { z: tape.z, y: tape.y }, B = onLid(tape.r, dim.lidThick + .6, lid);
  const dz = B.z - A.z, dy = B.y - A.y, chord = Math.hypot(dz, dy);
  const dir = chord > 4 ? { z: dz / chord, y: dy / chord } : { z: 1, y: 0 };
  const N = 40, len = h => { let L = 0, px = 0, pc = 0; for (let i = 1; i <= N; i++) { const t = i / N, x = h * Math.sin(Math.PI * t) ** 2, c = chord * t; L += Math.hypot(x - px, c - pc); px = x; pc = c; } return L; };
  let lo = 0, hi = tape.length; for (let k = 0; k < 24; k++) { const m = (lo + hi) / 2; if (len(m) < tape.length) lo = m; else hi = m; }
  return { A, B, dir, chord, bulge: lo, N };
}

// ---- the handle M -------------------------------------------------------------------------------
export const handle = { y: 165, off: 17, plate: 28, span: 86, drop: 55, tube: 7 };
// It lies on the cover while the cover rises, and drops over once the cover is thrown back.
export const handleSwing = cover => 180 * smoother(span(cover, 104, 158));

// ---- one number runs the whole case --------------------------------------------------------------
// 0 shut, 1 cover back, 2 lid down, 3 ribbon drawn, 4 sheet out.
const ease = t => { t = clamp(t); return t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; };
export function pose(t) {
  const c = span(t, 0, 1), l = span(t, 1, 2), r = span(t, 2, 3), o = span(t, 3, 4);
  return {
    t,
    cover: 180 * lerp(c, smooth(c), .7),
    lid: dim.lidOpen * lerp(l, smooth(l), .7),
    pull: dim.travel * lerp(span(r, .2, 1), smooth(span(r, .2, 1)), .5),
    out: o,
  };
}

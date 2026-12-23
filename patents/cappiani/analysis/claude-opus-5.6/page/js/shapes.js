// Solid shapes, built directly rather than from the library's primitives, because every board of the case
// has rounded edges and the case and cover meet along a slanted joint.
//
// Each vertex also carries a face number. The drawn look puts an ink line wherever that number changes,
// which gives one clean line along a rounded edge.

import { BufferGeometry, Float32BufferAttribute, Uint32BufferAttribute } from './three.js';
import { dim, jointZ, clamp, lerp } from './dims.js';

const len = (x, y, z) => Math.hypot(x, y, z) || 1;
export const letterCode = l => l ? l.charCodeAt(0) - 64 : 0;   // A = 1 ... O = 15; 0 = not lettered

export class Builder {
  constructor() { this.p = []; this.n = []; this.t = []; this.f = []; this.i = []; }
  get count() { return this.p.length / 3; }
  add(p, n, uv, face) {
    const l = len(...n);
    this.p.push(p[0], p[1], p[2]); this.n.push(n[0] / l, n[1] / l, n[2] / l); this.t.push(uv[0], uv[1]); this.f.push(face);
    return this.count - 1;
  }
  // A sheet of nu by nv cells. fn(i, j) gives { p, n, uv }.
  grid(nu, nv, fn, face) {
    const o = this.count;
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { const v = fn(i, j); this.add(v.p, v.n, v.uv || [0, 0], face); }
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
      const a = o + j * (nu + 1) + i, b = a + 1, c = a + nu + 1, d = c + 1;
      this.i.push(a, b, d, a, d, c);
    }
    return this;
  }
  // A flat convex polygon.
  flat(points, n, uvs, face) {
    const o = this.count;
    points.forEach((p, k) => this.add(p, n, uvs[k], face));
    for (let k = 1; k + 1 < points.length; k++) this.i.push(o, o + k, o + k + 1);
    return this;
  }
  // letters: the patent letter for each face number, e.g. { 1: 'C', 3: 'I', rest: 'A' }
  build(letters = {}) {
    // turn every triangle so that it faces the way its normals say
    const { p, n, i } = this, idx = [];
    for (let k = 0; k < i.length; k += 3) {
      const a = i[k], b = i[k + 1], c = i[k + 2];
      const ux = p[3 * b] - p[3 * a], uy = p[3 * b + 1] - p[3 * a + 1], uz = p[3 * b + 2] - p[3 * a + 2];
      const vx = p[3 * c] - p[3 * a], vy = p[3 * c + 1] - p[3 * a + 1], vz = p[3 * c + 2] - p[3 * a + 2];
      const gx = uy * vz - uz * vy, gy = uz * vx - ux * vz, gz = ux * vy - uy * vx;
      if (gx * gx + gy * gy + gz * gz < 1e-9) continue;
      const d = gx * (n[3 * a] + n[3 * b] + n[3 * c]) + gy * (n[3 * a + 1] + n[3 * b + 1] + n[3 * c + 1]) + gz * (n[3 * a + 2] + n[3 * b + 2] + n[3 * c + 2]);
      d >= 0 ? idx.push(a, b, c) : idx.push(a, c, b);
    }
    const g = new BufferGeometry();
    g.setAttribute('position', new Float32BufferAttribute(p, 3));
    g.setAttribute('normal', new Float32BufferAttribute(n, 3));
    g.setAttribute('uv', new Float32BufferAttribute(this.t, 2));
    g.setAttribute('face', new Float32BufferAttribute(this.f, 1));
    g.setAttribute('part', new Float32BufferAttribute(this.f.map(f => letterCode(letters[f] || letters.rest)), 1));
    g.setIndex(new Uint32BufferAttribute(idx, 1));
    g.computeBoundingSphere();
    return g;
  }
}

// Outline of a convex polygon [[z, y], ...] with its corners rounded off, as points with outward normals.
export function outline(poly, fillet, arc = 4) {
  let area = 0; const n = poly.length;
  for (let i = 0; i < n; i++) { const a = poly[i], b = poly[(i + 1) % n]; area += a[0] * b[1] - b[0] * a[1]; }
  if (area < 0) poly = [...poly].reverse();
  const out = []; let run = 0, last = null;
  const push = (z, y, nz, ny, edge) => { if (last) run += Math.hypot(z - last[0], y - last[1]); last = [z, y]; out.push({ z, y, nz, ny, edge, run }); };
  const dir = i => { const a = poly[i], b = poly[(i + 1) % n], l = Math.hypot(b[0] - a[0], b[1] - a[1]); return [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; };
  for (let i = 0; i < n; i++) {
    const p = poly[i], d0 = dir((i + n - 1) % n), d1 = dir(i);
    const f = Array.isArray(fillet) ? fillet[i] : fillet;
    const turn = Math.atan2(d0[0] * d1[1] - d0[1] * d1[0], d0[0] * d1[0] + d0[1] * d1[1]), t = f * Math.tan(turn / 2);
    const n0 = [d0[1], -d0[0]], c = [p[0] - d0[0] * t - n0[0] * f, p[1] - d0[1] * t - n0[1] * f];
    for (let k = 0; k <= arc; k++) {
      const a = turn * k / arc, ca = Math.cos(a), sa = Math.sin(a), nz = n0[0] * ca - n0[1] * sa, ny = n0[0] * sa + n0[1] * ca;
      if (k === arc / 2) push(c[0] + nz * f, c[1] + ny * f, nz, ny, (i + n - 1) % n);
      push(c[0] + nz * f, c[1] + ny * f, nz, ny, k < arc / 2 ? (i + n - 1) % n : i);
    }
  }
  const a = out[0]; out.push({ ...a, edge: out[out.length - 1].edge, run: run + Math.hypot(a.z - last[0], a.y - last[1]) });
  return out;
}

// A board: a convex outline in (z, y) carried from x0 to x1, all its edges rounded.
// Face numbers: 1 the x0 side, 2 the x1 side, 3 onward the edges in order.
export function board(b, poly, x0, x1, { r = 2.4, fillet = 2.4, arc = 4, face = 0, scale = 1 } = {}) {
  const c = outline(poly, fillet, arc), m = c.length - 1, rings = [];
  for (let k = arc; k >= 0; k--) { const a = k / arc * Math.PI / 2; rings.push({ x: x0 + r - r * Math.sin(a), nx: -Math.sin(a), nr: Math.cos(a), d: r * (1 - Math.cos(a)) }); }
  for (let k = 0; k <= arc; k++) { const a = k / arc * Math.PI / 2; rings.push({ x: x1 - r + r * Math.sin(a), nx: Math.sin(a), nr: Math.cos(a), d: r * (1 - Math.cos(a)) }); }
  const at = (i, R) => { const q = c[i]; return { p: [R.x, q.y - q.ny * R.d, q.z - q.nz * R.d], n: [R.nx, q.ny * R.nr, q.nz * R.nr], uv: [R.x * scale, q.run * scale] }; };
  const half = arc / 2;
  // edge faces take the outer half of each rounding, so the ink line falls in the middle of it
  for (let i = 0; i < m; i++) {
    if (c[i].z === c[i + 1].z && c[i].y === c[i + 1].y) continue;
    const e = face + 3 + c[i].edge, lo = half, hi = rings.length - 1 - half;
    b.grid(1, hi - lo, (u, v) => at(i + u, rings[lo + v]), e);
    b.grid(1, half, (u, v) => at(i + u, rings[v]), face + 1);
    b.grid(1, half, (u, v) => at(i + u, rings[hi + v]), face + 2);
  }
  for (const [R, nx, f] of [[rings[0], -1, face + 1], [rings[rings.length - 1], 1, face + 2]]) {
    const pts = [], uvs = [];
    for (let i = 0; i < m; i++) { const q = at(i, R).p; pts.push(q); uvs.push([q[2] * scale, q[1] * scale]); }
    b.flat(pts, [nx, 0, 0], uvs, f);
  }
  return b;
}

// Cuts between a and b that crowd toward the ends that are rounded.
function cuts(a, b, r, lo, hi, mid = 1, arc = 4) {
  const out = [], tan = k => Math.tan(k / arc * Math.PI / 4) * r;
  if (lo) for (let k = arc; k > 0; k--) out.push(a + r - tan(k)); else out.push(a);
  const A = lo ? a + r : a, B = hi ? b - r : b;
  if (lo) out.push(A);
  for (let k = 1; k < mid; k++) out.push(lerp(A, B, k / mid));
  out.push(B);
  if (hi) for (let k = 1; k <= arc; k++) out.push(b - r + tan(k));
  return out;
}

// One side of a box whose edges are rounded to radius r: a flat grid, pressed on to the rounded form.
function pressed(b, us, vs, pos, core, r, uv, face) {
  b.grid(us.length - 1, vs.length - 1, (i, j) => {
    const p = pos(us[i], vs[j]), q = core(p), d = [p[0] - q[0], p[1] - q[1], p[2] - q[2]], l = len(...d);
    return { p: [q[0] + d[0] / l * r, q[1] + d[1] / l * r, q[2] + d[2] / l * r], n: d, uv: uv(p) };
  }, face);
}

// The turned edge of a covered board: from the outer face, round the edge, to the inner face.
// path: { p, n } a point on the outer face and its normal, { q, m } the same for the inner face,
// e the direction out past the edge.
function lip(b, path, r, face, arc = 5) {
  const prof = [];
  for (let k = 0; k <= arc; k++) { const a = k / arc * Math.PI / 2; prof.push([0, r * Math.cos(a) - r, r * Math.sin(a), Math.cos(a), Math.sin(a)]); }
  for (let k = arc; k >= 0; k--) { const a = k / arc * Math.PI / 2; prof.push([1, r * Math.cos(a) - r, r * Math.sin(a), Math.cos(a), Math.sin(a)]); }
  let run = 0; const runs = path.map((q, i) => i ? run += len(q.p[0] - path[i - 1].p[0], q.p[1] - path[i - 1].p[1], q.p[2] - path[i - 1].p[2]) : 0);
  b.grid(path.length - 1, prof.length - 1, (i, j) => {
    const g = path[i], [inner, dn, de, nn, ne] = prof[j], P = inner ? g.q : g.p, N = inner ? g.m : g.n;
    return { p: [0, 1, 2].map(k => P[k] + N[k] * dn + g.e[k] * de), n: [0, 1, 2].map(k => N[k] * nn + g.e[k] * ne), uv: [runs[i], j * 2.2] };
  }, face);
}

const LIP = 2.6, R = 6;
const slant = (() => { const dy = dim.height, dz = dim.hingeZ - dim.footZ, l = Math.hypot(dy, dz); return { y: dy / l, z: dz / l }; })();
// out of the joint, away from the case: normal to the slanted line, pointing forward
const ahead = [0, -slant.z, slant.y];

const wrapSide = sx => p => [sx * (dim.half + dim.height - p[1]), p[2]];

// The outer skin of the case: sides C, top I, back and underside, open in front along the slanted joint.
export function caseSkin(b) {
  const { half: a, height: H, rear } = dim, r = R;
  const front = y => jointZ(y) - LIP / slant.y;
  const core = p => [clamp(p[0], -a + r, a - r), clamp(p[1], r, H - r), Math.max(p[2], rear + r)];
  const ys = cuts(0, H, r, true, true, 6), xs = cuts(-a, a, r, true, true, 8);
  const zt = cuts(0, 1, 0, false, false, 8);
  const zs = y => { const f = front(y), out = []; for (const z of cuts(rear, f, r, true, false, 8)) out.push(z); return out; };
  const nz = zs(0).length;
  for (const sx of [-1, 1]) {                    // sides
    b.grid(ys.length - 1, nz - 1, (i, j) => { const p = [sx * a, ys[i], zs(ys[i])[j]], q = core(p), d = [p[0] - q[0], p[1] - q[1], p[2] - q[2]], l = len(...d); return { p: q.map((c, k) => c + d[k] / l * r), n: d, uv: wrapSide(sx)(p) }; }, sx < 0 ? 1 : 2);
  }
  b.grid(xs.length - 1, nz - 1, (i, j) => { const y = H, p = [xs[i], y, zs(y)[j]], q = core(p), d = [p[0] - q[0], p[1] - q[1], p[2] - q[2]], l = len(...d); return { p: q.map((c, k) => c + d[k] / l * r), n: d, uv: [p[0], p[2]] }; }, 3);
  b.grid(xs.length - 1, nz - 1, (i, j) => { const p = [xs[i], 0, zs(0)[j]], q = core(p), d = [p[0] - q[0], p[1] - q[1], p[2] - q[2]], l = len(...d); return { p: q.map((c, k) => c + d[k] / l * r), n: d, uv: [p[0], -p[2]] }; }, 4);
  pressed(b, xs, ys, (x, y) => [x, y, rear], core, r, p => [p[0], rear - (H - p[1])], 5);
  // front edge of the outer side board, up one side, over the top, down the other
  lip(b, tunnel(front, r, 1), LIP, 6);
  return b;
}

// The open edge of a tunnel-shaped shell: right side, top, left side. sign 1 = opening forward.
function tunnel(edgeZ, r, sign) {
  const { half: a, height: H, flange: d, roof } = dim, path = [];
  const put = (x, y, nx, ny, qx, qy, w) => {
    const m = [0, lerp(ahead[1], 0, w), lerp(ahead[2], 1, w)], l = len(...m), z = edgeZ(y);
    path.push({ p: [x, y, z], n: [nx, ny, 0], q: [qx, qy, z], m: [-nx, -ny, 0], e: m.map(v => sign * v / l) });
  };
  for (let k = 0; k <= 6; k++) put(a, lerp(0, H - r, k / 6), 1, 0, d, lerp(0, roof, k / 6), 0);
  for (let k = 1; k < 8; k++) { const t = k / 8 * Math.PI / 2; put(a - r + r * Math.cos(t), H - r + r * Math.sin(t), Math.cos(t), Math.sin(t), d, roof, k / 8); }
  for (let k = 0; k <= 8; k++) put(lerp(a - r, -a + r, k / 8), H, 0, 1, lerp(d, -d, k / 8), roof, 1);
  for (let k = 1; k < 8; k++) { const t = k / 8 * Math.PI / 2; put(-a + r - r * Math.sin(t), H - r + r * Math.cos(t), -Math.sin(t), Math.cos(t), -d, roof, 1 - k / 8); }
  for (let k = 0; k <= 6; k++) put(-a, lerp(H - r, 0, k / 6), -1, 0, -d, lerp(roof, 0, k / 6), 0);
  return path;
}

// The cover H with its side flanges K: a hood that shuts over the front of the case. Built shut.
export function coverSkin(b) {
  const { half: a, height: H, coverOut: zf } = dim, r = R;
  const back = y => jointZ(y) + LIP / slant.y;
  const y0 = LIP;
  const core = p => [clamp(p[0], -a + r, a - r), Math.min(p[1], H - r), Math.min(p[2], zf - r)];
  const ys = cuts(y0, H, r, false, true, 6), xs = cuts(-a, a, r, true, true, 8);
  const zs = y => cuts(back(y), zf, r, false, true, 4), nz = zs(0).length;
  const put = (p, uv) => { const q = core(p), d = [p[0] - q[0], p[1] - q[1], p[2] - q[2]], l = len(...d); return { p: q.map((c, k) => c + d[k] / l * r), n: d, uv }; };
  for (const sx of [-1, 1]) b.grid(ys.length - 1, nz - 1, (i, j) => { const p = [sx * a, ys[i], zs(ys[i])[j]]; return put(p, wrapSide(sx)(p)); }, sx < 0 ? 1 : 2);
  b.grid(xs.length - 1, nz - 1, (i, j) => { const p = [xs[i], H, zs(H)[j]]; return put(p, [p[0], p[2]]); }, 3);
  b.grid(xs.length - 1, ys.length - 1, (i, j) => { const p = [xs[i], ys[j], zf]; return put(p, [p[0], zf + H - p[1]]); }, 4);
  lip(b, tunnel(back, r, -1), LIP, 6);
  // lower edge: along K, round the corner, along H, round, along K
  const d = dim.flange, yi = dim.roof, zi = dim.coverIn, path = [], z0 = back(0);
  const put2 = (x, z, nx, nz, qx, qz) => path.push({ p: [x, y0, z], n: [nx, 0, nz], q: [qx, y0, qz], m: [-nx, 0, -nz], e: [0, -1, 0] });
  for (let k = 0; k <= 3; k++) put2(a, lerp(z0, zf - r, k / 3), 1, 0, d, lerp(z0, zi, k / 3));
  for (let k = 1; k < 8; k++) { const t = k / 8 * Math.PI / 2; put2(a - r + r * Math.cos(t), zf - r + r * Math.sin(t), Math.cos(t), Math.sin(t), d, zi); }
  for (let k = 0; k <= 8; k++) put2(lerp(a - r, -a + r, k / 8), zf, 0, 1, lerp(d, -d, k / 8), zi);
  for (let k = 1; k < 8; k++) { const t = k / 8 * Math.PI / 2; put2(-a + r - r * Math.sin(t), zf - r + r * Math.cos(t), -Math.sin(t), Math.cos(t), -d, zi); }
  for (let k = 0; k <= 3; k++) put2(-a, lerp(zf - r, z0, k / 3), -1, 0, -d, lerp(zi, z0, k / 3));
  lip(b, path, LIP, 7);
  // inside: the backs of K, H and the top board
  for (const sx of [-1, 1]) {
    const q = [[y0, back(0)], [y0, zi], [yi, zi], [yi, back(yi)]];
    b.flat(q.map(([y, z]) => [sx * d, y, z]), [-sx, 0, 0], q.map(([y, z]) => [z, y]), sx < 0 ? 8 : 9);
  }
  b.flat([[-d, y0, zi], [d, y0, zi], [d, yi, zi], [-d, yi, zi]], [0, 0, -1], [[-d, 0], [d, 0], [d, yi], [-d, yi]], 10);
  b.flat([[-d, yi, zi], [d, yi, zi], [d, yi, back(H)], [-d, yi, back(H)]], [0, -1, 0], [[-d, zi], [d, zi], [d, back(H)], [-d, back(H)]], 11);
  return b;
}

// A sheet of paper or cloth pasted on a flat face: corners [p00, p10, p11, p01], lifted by d along n.
export function pasted(b, c, n, d, face, uvs = [[0, 0], [1, 0], [1, 1], [0, 1]]) {
  return b.flat(c.map(p => p.map((v, k) => v + n[k] * d)), n, uvs, face);
}

// ---- brass corners N ------------------------------------------------------------------------------
// The wavy outline is Fig. 1's, as width at each distance from the end of the cover.
const freeEnd = [[0, 42], [6, 39], [12, 34.7], [21, 26.5], [33, 20.8], [45, 19], [58, 16.6], [66, 11.8], [73, 6], [79, 1]];
const hingeEnd = [[0, 55], [6, 52], [12, 46.5], [20, 39], [30, 29.5], [39, 23.8], [49, 22.4], [59, 27], [69, 29], [79, 27.4], [88, 21.6], [95, 13], [100, 2]];
function widthAt(tab, s) { let i = 1; while (i < tab.length - 1 && tab[i][0] < s) i++; const [a, u] = tab[i - 1], [b, v] = tab[i], t = clamp((s - a) / (b - a)); return lerp(u, v, t); }

export function cornerPlate(b, sx, atHinge, face) {
  const tab = atHinge ? hingeEnd : freeEnd, S = tab[tab.length - 1][0], up = 1.5, r = R + up;
  const a = dim.half + up, H = dim.height + up, zf = dim.coverOut + up, y0 = -up;
  const core = p => [clamp(p[0], -a + r, a - r), atHinge ? Math.min(p[1], H - r) : Math.max(p[1], y0 + 2.2), Math.min(p[2], zf - r)];
  const press = (p, sink = 0) => { const q = core(p), d = [p[0] - q[0], p[1] - q[1], p[2] - q[2]], l = len(...d), R2 = (atHinge || p[1] > y0 + 2.2 ? r : r) - sink; return { p: q.map((c, k) => c + d[k] / l * R2), n: d.map(v => v / l) }; };
  const yAt = s => atHinge ? H - s : y0 + s;
  const n = 26, m = 7, ss = Array.from({ length: n + 1 }, (_, i) => S * Math.pow(i / n, 1.12));
  const crowd = j => Math.pow(j / m, 1.35);
  const sides = [ (s, w) => [sx * a, yAt(s), zf - w], (s, w) => [sx * (a - w), yAt(s), zf] ];
  for (const at of sides) {
    b.grid(n, m, (i, j) => { const q = press(at(ss[i], widthAt(tab, ss[i]) * crowd(j))); return { ...q, uv: [q.p[2] + q.p[0], q.p[1]] }; }, face);
    // the plate's own thickness, all along the wavy edge
    b.grid(n, 1, (i, j) => { const w = widthAt(tab, ss[i]), q = press(at(ss[i], w), j * up * 1.4), e = press(at(ss[i], Math.max(0, w - 1))); const o = [0, 1, 2].map(k => press(at(ss[i], w)).p[k] - e.p[k]); const l = len(...o); return { p: q.p, n: j ? o : o.map((v, k) => v / l + .6 * q.n[k]), uv: [0, 0] }; }, face);
  }
  // the end: over the top at the hinge, under the edge at the free end
  const w0 = tab[0][1];
  if (atHinge) {
    const k = 14;
    b.grid(k, 6, (i, j) => { const t = i / k * Math.PI / 2, u = j / 6, c = Math.cos(t), s = Math.sin(t), pw = 2 / 2.6, dx = Math.pow(Math.abs(c), pw) * w0 * u, dz = Math.pow(Math.abs(s), pw) * w0 * u; const q = press([sx * (a - dx), H, zf - dz]); return { ...q, uv: [q.p[0], q.p[2]] }; }, face);
    b.grid(k, 1, (i, j) => { const t = i / k * Math.PI / 2, c = Math.cos(t), s = Math.sin(t), pw = 2 / 2.6, dx = Math.pow(Math.abs(c), pw) * w0, dz = Math.pow(Math.abs(s), pw) * w0; const q = press([sx * (a - dx), H, zf - dz], j * up * 1.4); return { p: q.p, n: j ? [-sx * c, 0, -s] : [-sx * c, .6, -s], uv: [0, 0] }; }, face);
  } else {
    const th = 12;
    b.flat([[sx * a, y0, zf], [sx * a, y0, zf - w0], [sx * (a - th), y0, zf - w0], [sx * (a - th), y0, zf - th]], [0, -1, 0], [[0, 0], [1, 0], [1, 1], [0, 1]], face);
    b.flat([[sx * a, y0, zf], [sx * (a - w0), y0, zf], [sx * (a - w0), y0, zf - th], [sx * (a - th), y0, zf - th]], [0, -1, 0], [[0, 0], [1, 0], [1, 1], [0, 1]], face);
  }
  // rivets, two to a plate on each face
  const pins = atHinge ? [[14, 22.3], [72.7, 12]] : [[10.4, 16.4], [52, 8.2]];
  for (const [s, w] of pins) for (const [q, nn, u, v] of [
    [[sx * a, yAt(s), zf - w], [sx, 0, 0], [0, 1, 0], [0, 0, 1]], [[sx * (a - w), yAt(s), zf], [0, 0, 1], [1, 0, 0], [0, 1, 0]]]) dome(b, q, nn, u, v, 3.6, 1.9, face + 1);
  return b;
}

export function dome(b, c, n, u, v, r, h, face, steps = 14, rings = 5) {
  b.grid(steps, rings, (i, j) => {
    const a = i / steps * 2 * Math.PI, t = j / rings * Math.PI / 2, s = Math.sin(t), k = Math.cos(t);
    const dir = [0, 1, 2].map(m => u[m] * Math.cos(a) + v[m] * Math.sin(a));
    return { p: [0, 1, 2].map(m => c[m] + dir[m] * r * s + n[m] * h * k), n: [0, 1, 2].map(m => dir[m] * s * h + n[m] * k * r), uv: [0, 0] };
  }, face);
}

// A solid of revolution about an axis through c along n. prof: [[radius, height], ...]
export function turned(b, c, n, u, v, prof, face, steps = 40) {
  for (let j = 0; j + 1 < prof.length; j++) {
    const [r0, h0] = prof[j], [r1, h1] = prof[j + 1], dr = r1 - r0, dh = h1 - h0, l = Math.hypot(dr, dh); if (!l) continue;
    const nr = -dh / l * -1, nh = -dr / l;       // outward for a profile listed from the base upward
    b.grid(steps, 1, (i, k) => { const a = i / steps * 2 * Math.PI, r = k ? r1 : r0, h = k ? h1 : h0, d = [0, 1, 2].map(m => u[m] * Math.cos(a) + v[m] * Math.sin(a)); return { p: [0, 1, 2].map(m => c[m] + d[m] * r + n[m] * h), n: [0, 1, 2].map(m => d[m] * nr + n[m] * nh), uv: [a * r, h] }; }, face);
  }
}
// The same with its rings' normals averaged, for smooth profiles.
export function turnedSmooth(b, c, n, u, v, prof, face, steps = 40) {
  const N = prof.map((q, j) => { const a = prof[Math.max(0, j - 1)], z = prof[Math.min(prof.length - 1, j + 1)]; const dr = z[0] - a[0], dh = z[1] - a[1], l = Math.hypot(dr, dh) || 1; return [dh / l, -dr / l]; });
  b.grid(steps, prof.length - 1, (i, j) => { const a = i / steps * 2 * Math.PI, d = [0, 1, 2].map(m => u[m] * Math.cos(a) + v[m] * Math.sin(a)); return { p: [0, 1, 2].map(m => c[m] + d[m] * prof[j][0] + n[m] * prof[j][1]), n: [0, 1, 2].map(m => d[m] * N[j][0] + n[m] * N[j][1]), uv: [a * prof[j][0], prof[j][1]] }; }, face);
}

// A round bar swept along a path that lies in the plane x-y (used for the handle). radius: fn(0..1)
export function bar(b, path, radius, face, steps = 16) {
  const n = path.length;
  b.grid(steps, n - 1, (i, j) => {
    const q = path[Math.max(0, j - 1)], w = path[Math.min(n - 1, j + 1)], t = [w[0] - q[0], w[1] - q[1], w[2] - q[2]], l = len(...t).valueOf();
    const T = t.map(v => v / l), S = [0, 0, 1], U = [T[1] * S[2] - T[2] * S[1], T[2] * S[0] - T[0] * S[2], T[0] * S[1] - T[1] * S[0]];
    const a = i / steps * 2 * Math.PI, r = radius(j / (n - 1)), d = [0, 1, 2].map(k => U[k] * Math.cos(a) + S[k] * Math.sin(a));
    return { p: path[j].map((v, k) => v + d[k] * r), n: d, uv: [a * r, j] };
  }, face);
}
export function ring(b, c, R1, r, face, axis = 'x', steps = 28, tube = 12) {
  b.grid(steps, tube, (i, j) => {
    const a = i / steps * 2 * Math.PI, t = j / tube * 2 * Math.PI, ca = Math.cos(a), sa = Math.sin(a), k = R1 + r * Math.cos(t), h = r * Math.sin(t);
    const p = axis === 'x' ? [h, k * ca, k * sa] : [k * ca, k * sa, h], n = axis === 'x' ? [Math.sin(t), Math.cos(t) * ca, Math.cos(t) * sa] : [Math.cos(t) * ca, Math.cos(t) * sa, Math.sin(t)];
    return { p: p.map((v, m) => v + c[m]), n, uv: [0, 0] };
  }, face);
}

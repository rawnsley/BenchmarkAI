// The parts that change shape: the pile of music, the sheet being drawn out, the ribbon L and the tape G.
// Their vertices are rewritten whenever the case moves; everything else only turns on a hinge.

import { BufferGeometry, BufferAttribute, DynamicDrawUsage, Quaternion, Vector3 } from './three.js';
import { dim, lift, level, slide, clamp, lerp, smooth, smoother, span, ribbonLine, tapeLine, tape, lidPivot, onLid } from './dims.js';
import { letterCode } from './shapes.js';
import { numberCell, numberSize } from './pieces.js';

function random(seed) { let a = seed >>> 0; return () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

// shade: a shorter list of triangles for the shadows, without the faces that no lamp can see or tell apart
function dynamicGeometry(nv, idx, extra = {}, shade = null) {
  const g = new BufferGeometry(), add = (k, n) => { const a = new BufferAttribute(new Float32Array(nv * n), n); a.setUsage(DynamicDrawUsage); g.setAttribute(k, a); return a.array; };
  const A = { position: add('position', 3), normal: add('normal', 3), uv: add('uv', 2), face: add('face', 1), part: add('part', 1) };
  for (const k in extra) A[k] = add(k, extra[k]);
  const list = q => new BufferAttribute(nv > 65535 ? new Uint32Array(q) : new Uint16Array(q), 1); g.setIndex(list(idx)); if (shade) g.userData.shade = list(shade);
  return { g, A };
}
const touch = (g, ...names) => { for (const n of names) g.attributes[n].needsUpdate = true; };

// ---- the pile --------------------------------------------------------------------------------------
// What the shading needs to know: `leaf` runs from i at the foot of the edge of piece i to i + 1 at its top (-1 on top
// of it, -2 where there is nothing to draw), and beside it are i again and the number of leaves, as one number. `uv`
// holds how much of the piece shows in front of the one above, and on top of it the distance from its front edge.
const FRONT = 18, BACK = 3, NS = FRONT + BACK + 1;        // stations along each sheet, crowded where it bends
export const GAP = .24;                                  // each piece is a little thinner than its place
const T = dim.pitch - GAP;

export class Pile {
  constructor() {
    const N = dim.count, rnd = random(346530);
    this.sheets = Array.from({ length: N }, () => ({
      dx: (rnd() - .5) * 3.4, dz: (rnd() - .5) * 1.1, turn: (rnd() - .5) * .0045,
      shade: rnd(), warm: rnd(), leaves: 2 + Math.floor(rnd() * 4),
    }));
    const per = NS * 8 + 8, idx = [], shade = [];
    for (let i = N - 1; i >= 0; i--) {                    // from the top down, so that what is hidden is not worked out first
      const o = i * per;
      for (let j = 0; j < NS - 1; j++) {
        const top = o + j * 2, bot = o + NS * 2 + j * 2, L = o + NS * 4 + j * 2, R = o + NS * 6 + j * 2;
        for (const q of [idx, shade]) q.push(top, top + 2, top + 3, top, top + 3, top + 1);
        idx.push(bot, bot + 1, bot + 3, bot, bot + 3, bot + 2);
        idx.push(L, L + 2, L + 3, L, L + 3, L + 1);
        idx.push(R, R + 1, R + 3, R, R + 3, R + 2);
      }
      const e = o + NS * 8;
      for (const q of [idx, shade]) q.push(e, e + 1, e + 3, e, e + 3, e + 2, e + 4, e + 6, e + 7, e + 4, e + 7, e + 5);
    }
    const { g, A } = dynamicGeometry(N * per, idx, { leaf: 2, tint: 3 }, shade);
    this.geometry = g; this.A = A; this.per = per;
    A.part.fill(16);
    for (let i = 0; i < N; i++) {
      const s = this.sheets[i], o = i * per, w = .80 + .16 * s.shade, c = [w, w * (.965 - .035 * s.warm), w * (.89 - .13 * s.warm)];
      s.color = c;
      for (let v = o; v < o + per; v++) A.tint.set(c, v * 3);
      const put = (v, face, leaf) => { A.face[v] = face; A.leaf[2 * v] = leaf; A.leaf[2 * v + 1] = 8 * i + s.leaves; };
      for (let j = 0; j < NS; j++) for (let k = 0; k < 2; k++) {
        put(o + j * 2 + k, 1, -1); put(o + NS * 2 + j * 2 + k, 2, -2);
        put(o + NS * 4 + j * 2 + k, 3, i + k); put(o + NS * 6 + j * 2 + k, 4, i + k);
      }
      for (let k = 0; k < 4; k++) { put(o + NS * 8 + k, 5, i + (k >> 1)); put(o + NS * 8 + 4 + k, 6, i + (k >> 1)); }
    }
    // the cut face of the pile for the section view
    const cap = []; for (let i = 0; i < N; i++) for (let j = 0; j < NS - 1; j++) { const o = i * NS * 2 + j * 2; cap.push(o, o + 1, o + 3, o, o + 3, o + 2); }
    this.cap = dynamicGeometry(N * NS * 2, cap, { leaf: 2, tint: 3 });
    for (let i = 0; i < N; i++) for (let v = i * NS * 2; v < (i + 1) * NS * 2; v++) { const c = this.cap.A; c.part[v] = 16; c.face[v] = 7; c.normal[3 * v] = 1; c.leaf[2 * v] = i + (v & 1); c.leaf[2 * v + 1] = 8 * i + this.sheets[i].leaves; c.tint.set(this.sheets[i].color.map(q => q * 1.02), v * 3); }
    this.ends = new Float32Array(N);
    // the title page of whichever piece is uppermost
    const face = []; for (let j = 0; j < NS - 1; j++) face.push(2 * j, 2 * j + 2, 2 * j + 3, 2 * j, 2 * j + 3, 2 * j + 1);
    this.top = dynamicGeometry(NS * 2, face); this.top.A.part.fill(16); this.top.A.face.fill(8);
    // the owner's number in the bottom left corner of each piece, small enough to show on its step
    const quads = []; for (let i = 0; i < N; i++) { const o = 4 * i; quads.push(o, o + 1, o + 3, o, o + 3, o + 2); }
    this.marks = dynamicGeometry(N * 4, quads); this.marks.A.part.fill(16);
    for (let i = 0; i < N; i++) for (let k = 0; k < 4; k++) { const q = 4 * i + k, [u, v] = numberCell(i + 1); this.marks.A.uv.set([u[k & 1], v[k >> 1]], 2 * q); this.marks.A.normal[3 * q + 1] = 1; }
  }

  // Lower corner of piece i, given how far the bottom piece has moved and which piece is out of the pile.
  place(i, pull, gone, fallen) {
    const s = this.sheets[i];
    return { rear: dim.paperRear + s.dz + slide(i, pull), at: i - (gone >= 0 && i > gone ? fallen : 0) };
  }

  update(pull, gone = -1, fallen = 0) {
    const { A, per } = this, P = A.position, M = A.normal, U = A.uv, C = this.cap.A, w = dim.paperHalf;
    for (let i = 0; i < dim.count; i++) this.ends[i] = this.place(i, pull, gone, fallen).rear + dim.paperLen;
    for (let i = 0; i < dim.count; i++) {
      const o = i * per, s = this.sheets[i], { rear, at } = this.place(i, pull, gone, fallen), front = this.ends[i], y = level(at, rear);
      const above = this.ends[i + 1 === gone ? i + 2 : i + 1] ?? rear, step = Math.max(0, front - above);
      const hide = i === gone, bend = Math.min(front - 1, -94);
      for (let j = 0; j < NS; j++) {
        const z = j < BACK ? lerp(rear, bend, j / BACK) : lerp(bend, front, (j - BACK) / FRONT);
        const yb = level(at, z), T = level(at + 1, z) - yb - GAP, slope = (level(at + 1, z + 1) - level(at + 1, z - 1)) / 2, nl = Math.hypot(1, slope);
        const skew = s.turn * (z - (rear + front) / 2);
        for (let k = 0; k < 2; k++) {
          const x = (k ? w : -w) + s.dx + skew, zz = z - (k ? w : -w) * s.turn;
          const t = o + j * 2 + k, b = o + NS * 2 + j * 2 + k;
          if (hide) { for (const q of [t, b]) { P[3 * q] = 0; P[3 * q + 1] = y; P[3 * q + 2] = rear; } }
          else {
            P[3 * t] = x; P[3 * t + 1] = yb + T; P[3 * t + 2] = zz; P[3 * b] = x; P[3 * b + 1] = yb; P[3 * b + 2] = zz;
          }
          M[3 * t] = 0; M[3 * t + 1] = 1 / nl; M[3 * t + 2] = -slope / nl; M[3 * b] = 0; M[3 * b + 1] = -1 / nl; M[3 * b + 2] = slope / nl;
          U[2 * t] = step; U[2 * t + 1] = front - z;
          // side edges: k here is lower / upper. They reach down to the piece below, and are painted dark over the gap
          for (const [base, sx] of [[NS * 4, -1], [NS * 6, 1]]) {
            const q = o + base + j * 2 + k; const xs = sx * w + s.dx + skew;
            P[3 * q] = hide ? 0 : xs; P[3 * q + 1] = hide ? y : yb + (k ? T : -GAP); P[3 * q + 2] = hide ? rear : z - sx * w * s.turn;
            M[3 * q] = sx;
          }
          const c = (i * NS + j) * 2 + k; C.position[3 * c + 1] = hide ? y : yb + (k ? T + GAP + .04 : 0); C.position[3 * c + 2] = hide ? rear : z;
        }
      }
      for (const [e, z, nz] of [[NS * 8, front, 1], [NS * 8 + 4, rear, -1]]) for (let k = 0; k < 4; k++) {
        const q = o + e + k, x = (k & 1 ? w : -w), sk = s.turn * (z - (rear + front) / 2);
        P[3 * q] = hide ? 0 : x + s.dx + sk; P[3 * q + 1] = hide ? y : level(at + (k >> 1), z) - GAP; P[3 * q + 2] = hide ? rear : z - x * s.turn;
        M[3 * q + 2] = nz; U[2 * q] = nz > 0 ? step : 0;
      }
    }
    const upper = gone === dim.count - 1 ? gone - 1 : dim.count - 1, F = this.top.A, D = this.marks.A.position, [dw, dh] = numberSize;
    for (let i = 0; i < dim.count; i++) {
      const s = this.sheets[i], none = i === gone || i === upper, at = this.place(i, pull, gone, fallen).at;
      for (let k = 0; k < 4; k++) { const x = -w + 5 + (none ? 0 : (k & 1) * dw), z = this.ends[i] - .3 - (none ? 0 : (k >> 1) * dh); D.set([x + s.dx, level(at + 1, z) - GAP + (none ? -1 : .07), z - x * s.turn], 3 * (4 * i + k)); }
    }
    touch(this.marks.g, 'position'); this.marks.g.computeBoundingSphere();
    for (let q = 0; q < NS * 2; q++) { const a = upper * per + q; for (let d = 0; d < 3; d++) { F.position[3 * q + d] = P[3 * a + d] + (d === 1 ? .12 : 0); F.normal[3 * q + d] = M[3 * a + d]; } F.uv[2 * q] = q & 1; F.uv[2 * q + 1] = U[2 * a + 1] / dim.paperLen; }
    touch(this.geometry, 'position', 'normal', 'uv'); touch(this.cap.g, 'position'); touch(this.top.g, 'position', 'normal', 'uv');
    this.geometry.computeBoundingSphere(); this.cap.g.computeBoundingSphere(); this.top.g.computeBoundingSphere();
  }
}

// ---- one sheet on its own ---------------------------------------------------------------------------
const SU = 10, SV = 64;
export class Sheet {
  constructor(pile) {
    this.pile = pile;
    const row = SU + 1, n = row * (SV + 1), idx = [], grid = (o, flip) => { for (let j = 0; j < SV; j++) for (let i = 0; i < SU; i++) { const a = o + j * row + i, b = a + 1, c = a + row, d = c + 1; flip ? idx.push(a, d, b, a, c, d) : idx.push(a, b, d, a, d, c); } };
    grid(0, true); const shade = idx.slice(); grid(n, false);
    const e = 2 * n, rim = 2 * (2 * (SV + 1) + 2 * row);
    let v = e; this.edges = [];
    const strip = (count, at, nrm, face, flip) => { const o = v; for (let k = 0; k < count; k++) { this.edges.push([at(k), nrm, face]); const a = o + 2 * k - 2; if (k) flip ? idx.push(a, a + 3, a + 1, a, a + 2, a + 3) : idx.push(a, a + 1, a + 3, a, a + 3, a + 2); v += 2; } };
    strip(SV + 1, k => k * row, [-1, 0], 3, true); strip(SV + 1, k => k * row + SU, [1, 0], 4, false);
    strip(row, k => SV * row + k, [0, -1], 5, true); strip(row, k => k, [0, 1], 6, false);
    const { g, A } = dynamicGeometry(e + rim, idx, { leaf: 2, tint: 3 }, shade);
    this.geometry = g; this.A = A; this.n = n; this.row = row; A.part.fill(17);
    for (let q = 0; q < n; q++) { A.face[q] = 1; A.face[q + n] = 2; A.leaf[2 * q] = A.leaf[2 * (q + n)] = -2; }
    this.edges.forEach(([, , f], k) => { A.face[e + 2 * k] = A.face[e + 2 * k + 1] = f; });
    this.index = -1; this.prof = Array.from({ length: SV + 1 }, () => [0, 0]);
    this.lie = new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), -Math.PI / 2);
  }
  setIndex(i) {
    if (i === this.index) return; this.index = i;
    const s = this.pile.sheets[i], { A, n } = this;
    for (let v = 0; v < A.face.length; v++) A.tint.set(s.color, 3 * v);
    this.edges.forEach((q, k) => { for (let m = 0; m < 2; m++) { A.leaf[2 * (2 * n + 2 * k + m)] = i + (m || GAP / dim.pitch); A.leaf[2 * (2 * n + 2 * k + m) + 1] = 8 * i + s.leaves; } });
    touch(this.geometry, 'tint', 'leaf');
  }
  // out: 0 in its place, 1 held up at `show` { position, quaternion }
  update(pull, out, show, fallen = 0) {
    const i = this.index, s = this.pile.sheets[i], L = dim.paperLen, w = dim.paperHalf, { A, n, row } = this;
    const e = (L + 60) * lerp(span(out, 0, .62), smooth(span(out, 0, .62)), .55), hold = smooth(span(e, 60, 260)), k = smoother(span(out, .5, 1));
    const { rear } = this.pile.place(i, pull, -1, 0), exit = rear + L + 1.5 * dim.pitch, ds = L / SV;
    let z = rear + e, h = level(i, z) + T / 2; const over = Math.max(1, z + L - exit), prof = this.prof;
    for (let j = 0; j <= SV; j++) {
      prof[j][0] = z; prof[j][1] = h;
      const m = z + ds / 2; let a;
      if (m < exit) { a = Math.atan((level(i, z + ds) - level(i, z)) / ds); }
      else { const q = m - exit, x = clamp(q / over); a = lerp(-Math.min(.95, .0068 * q) + .10 * Math.exp(-q / 14), -.16 * Math.sin(2 * Math.PI * x), hold) + Math.atan(level(i, exit + 1) - level(i, exit)) * (1 - Math.min(1, q / 40)); }
      z += Math.cos(a) * ds; h += Math.sin(a) * ds;
      if (m < exit) h = level(i, z) + T / 2;
    }
    const zc = prof[SV / 2][0], yc = prof[SV / 2][1];
    const pos = new Vector3(s.dx, yc, zc), quat = this.lie.clone();
    if (show && k > 0) { pos.lerp(show.position, k); pos.y += Math.sin(Math.PI * k) * 40; quat.slerp(show.quaternion, k); }
    const P = A.position, M = A.normal, U = A.uv, v = new Vector3(), th = T / 2;
    for (let j = 0; j <= SV; j++) {
      const t = j / SV, Yb = (0.5 - t) * L, bow = -.00011 * Yb * Yb + .0035 * L * Math.sin(Math.PI * 2 * t);
      const Y = lerp(-(prof[j][0] - zc), Yb, k), Z = lerp(prof[j][1] - yc, bow, k);
      for (let u = 0; u < row; u++) {
        const X = lerp(-w, w, u / SU), q = j * row + u;
        v.set(X, Y + X * s.turn * (1 - k), Z - .00018 * X * X * k).applyQuaternion(quat).add(pos);
        P[3 * q] = v.x; P[3 * q + 1] = v.y; P[3 * q + 2] = v.z;
        U[2 * q] = U[2 * (q + n)] = u / SU; U[2 * q + 1] = U[2 * (q + n) + 1] = 1 - t;
      }
    }
    // normals from the bent grid, then the two faces are set half a thickness either side of it
    const a = new Vector3(), b = new Vector3(), c = new Vector3(), at = (o, q) => o.set(P[3 * q], P[3 * q + 1], P[3 * q + 2]);
    for (let j = 0; j <= SV; j++) for (let u = 0; u < row; u++) {
      const q = j * row + u;
      at(a, j * row + Math.min(SU, u + 1)).sub(at(c, j * row + Math.max(0, u - 1)));
      at(b, Math.max(0, j - 1) * row + u).sub(at(c, Math.min(SV, j + 1) * row + u));   // j runs down the page, so this points up it
      a.cross(b).normalize(); M[3 * q] = a.x; M[3 * q + 1] = a.y; M[3 * q + 2] = a.z;
    }
    for (let q = 0; q < n; q++) for (let d = 0; d < 3; d++) {
      const p0 = P[3 * q + d], nn = M[3 * q + d]; P[3 * q + d] = p0 + nn * th; P[3 * (q + n) + d] = p0 - nn * th; M[3 * (q + n) + d] = -nn;
    }
    const X = new Vector3(1, 0, 0).applyQuaternion(quat), Y = new Vector3(0, 1, 0).applyQuaternion(quat);
    this.edges.forEach(([q, [nx, ny]], m) => {
      const o = 2 * n + 2 * m;
      for (let d = 0; d < 3; d++) { P[3 * o + d] = P[3 * (q + n) + d]; P[3 * o + 3 + d] = P[3 * q + d]; const g = d === 0 ? nx * X.x + ny * Y.x : d === 1 ? nx * X.y + ny * Y.y : nx * X.z + ny * Y.z; M[3 * o + d] = M[3 * o + 3 + d] = g; }
      U[2 * o] = U[2 * o + 2] = dim.paperLen;
    });
    this.center = pos;
    touch(this.geometry, 'position', 'normal', 'uv'); this.geometry.computeBoundingSphere();
    return { e, k };
  }
}

// ---- bands of silk and tape ----------------------------------------------------------------------------
class Band {
  constructor(n, m, letter) {
    this.n = n; this.m = m; const row = m + 1, S = row * (n + 1), idx = [], shade = [];
    const quad = (a, b, c, d) => idx.push(a, b, d, a, d, c);
    for (let j = 0; j < n; j++) { const a = j * row, b = a + m, c = a + row, d = b + row; shade.push(a, b, d, a, d, c); }
    for (const [o, flip] of [[0, 1], [S, 0]]) for (let j = 0; j < n; j++) for (let i = 0; i < m; i++) { const a = o + j * row + i, b = a + 1, c = a + row, d = c + 1; flip ? quad(b, a, d, c) : quad(a, b, c, d); }
    for (let e = 0; e < 2; e++) for (let j = 0; j < n; j++) { const a = 2 * S + e * 2 * (n + 1) + 2 * j; e ? quad(a, a + 1, a + 2, a + 3) : quad(a + 1, a, a + 3, a + 2); }
    Object.assign(this, dynamicGeometry(2 * S + 4 * (n + 1), idx, {}, shade)); this.geometry = this.g; this.S = S;
    this.A.part.fill(letterCode(letter)); this.A.face.fill(1, 0, S); this.A.face.fill(2, S, 2 * S); this.A.face.fill(3, 2 * S);
  }
  // line: { c centre, n face normal, w half-width vector, s distance along }
  set(line, thick) {
    const { m, S, A } = this, P = A.position, N = A.normal, U = A.uv;
    line.forEach((q, j) => {
      const W = Math.hypot(...q.w) || 1;
      for (let i = 0; i <= m; i++) {
        const u = i / m * 2 - 1, a = j * (m + 1) + i;
        for (let d = 0; d < 3; d++) { const v = q.c[d] + q.w[d] * u; P[3 * a + d] = v + q.n[d] * thick / 2; P[3 * (a + S) + d] = v - q.n[d] * thick / 2; N[3 * a + d] = q.n[d]; N[3 * (a + S) + d] = -q.n[d]; }
        U[2 * a] = U[2 * (a + S)] = u * W; U[2 * a + 1] = U[2 * (a + S) + 1] = q.s;
      }
      for (let e = 0; e < 2; e++) for (let k = 0; k < 2; k++) {
        const a = 2 * S + e * 2 * (this.n + 1) + 2 * j + k, sg = e ? 1 : -1;
        for (let d = 0; d < 3; d++) { P[3 * a + d] = q.c[d] + q.w[d] * sg + q.n[d] * thick * (k - .5); N[3 * a + d] = q.w[d] / W * sg; }
        U[2 * a] = sg * W; U[2 * a + 1] = q.s;
      }
    });
    touch(this.g, 'position', 'normal', 'uv'); this.g.computeBoundingSphere();
  }
}

function resample(pts, n) {
  const c = [0]; for (let i = 1; i < pts.length; i++) c.push(c[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  const L = c[c.length - 1], out = []; let i = 1;
  for (let k = 0; k <= n; k++) { const s = Math.min(L, L * k / n); while (i < pts.length - 1 && c[i] < s) i++; const u = (s - c[i - 1]) / (c[i] - c[i - 1] || 1); out.push([lerp(pts[i - 1][0], pts[i][0], u), lerp(pts[i - 1][1], pts[i][1], u), s]); }
  return out;
}
function soften(pts, r) {                              // round the corners of the hidden run round the back of the pile
  const out = [pts[0]];
  for (let i = 1; i + 1 < pts.length; i++) {
    const [a, b, c] = [pts[i - 1], pts[i], pts[i + 1]], la = Math.hypot(b[0] - a[0], b[1] - a[1]), lc = Math.hypot(c[0] - b[0], c[1] - b[1]), ra = Math.min(r, la * .45), rc = Math.min(r, lc * .45);
    const p = [lerp(b[0], a[0], ra / la), lerp(b[1], a[1], ra / la)], q = [lerp(b[0], c[0], rc / lc), lerp(b[1], c[1], rc / lc)];
    for (let k = 0; k <= 4; k++) { const t = k / 4; out.push([lerp(lerp(p[0], b[0], t), lerp(b[0], q[0], t), t), lerp(lerp(p[1], b[1], t), lerp(b[1], q[1], t), t)]); }
  }
  out.push(pts[pts.length - 1]); return out;
}

export class Ribbon {
  constructor() { this.back = 60; this.front = 110; this.band = new Band(this.back + this.front, 4, 'L'); this.geometry = this.band.g; this.rod = { y: 0, z: 0, tilt: 0 };
    // where the section cuts it: drawn thicker than silk, as the patent draws it
    const n = this.back + this.front, idx = []; for (let j = 0; j < n; j++) idx.push(2 * j, 2 * j + 3, 2 * j + 1, 2 * j, 2 * j + 2, 2 * j + 3);
    this.cap = dynamicGeometry(2 * n + 2, idx); const C = this.cap.A; C.part.fill(letterCode('L')); C.face.fill(1); for (let q = 0; q < C.normal.length; q += 3) C.normal[q] = 1;
  }
  update(p) {
    const r = ribbonLine(p), start = r.free[0];
    const fixed = resample(soften([...r.fixed, start], 7), this.back), free = resample(r.free, this.front);
    const all = [...fixed.map(q => [q[0], q[1]]), ...free.slice(1).map(q => [q[0], q[1]])];
    let s = 0; const line = all.map((q, i) => {
      if (i) s += Math.hypot(q[0] - all[i - 1][0], q[1] - all[i - 1][1]);
      const a = all[Math.max(0, i - 1)], b = all[Math.min(all.length - 1, i + 1)], tz = b[0] - a[0], ty = b[1] - a[1], l = Math.hypot(tz, ty) || 1;
      return { c: [0, q[1], q[0]], n: [0, tz / l, -ty / l], w: [dim.ribbonHalf, 0, 0], s };
    });
    this.band.set(line, 1.15); this.line = line; this.rod.y = r.rod.y; this.rod.z = r.rod.z;
    const C = this.cap.A.position; line.forEach((q, j) => { for (let k = 0; k < 2; k++) { const a = 3 * (2 * j + k), o = (k ? -1 : 1) * 1.9; C[a] = 0; C[a + 1] = q.c[1] + q.n[1] * o; C[a + 2] = q.c[2] + q.n[2] * o; } });
    touch(this.cap.g, 'position'); this.cap.g.computeBoundingSphere();
  }
}

export class Tape {
  constructor() { this.band = new Band(48, 2, 'G'); this.geometry = this.band.g; this.x = -(dim.inner - 1); }
  update(lid) {
    const { A, B, dir, chord, bulge } = tapeLine(lid);
    const n = 48, tab = 6, line = []; const turn = (lid - dim.lidOpen) * Math.PI / 180;
    const a0 = Math.atan2(onLid(tape.r, dim.lidThick, dim.lidOpen).z - A.z, onLid(tape.r, dim.lidThick, dim.lidOpen).y - A.y);
    const dirAt = t => { const a = a0 + turn * t; return { y: Math.cos(a), z: Math.sin(a) }; };
    let s = 0, prev = null;
    for (let i = 0; i <= n; i++) {
      let c, t;
      if (i < tab) { t = 0; const k = (tab - i) / tab * 26, d = dirAt(0); c = [this.x, A.y - d.y * k, A.z - d.z * k]; }
      else { t = (i - tab) / (n - tab); c = [this.x + bulge * Math.sin(Math.PI * t) ** 2, A.y + dir.y * chord * t, A.z + dir.z * chord * t]; }
      if (prev) s += Math.hypot(c[0] - prev[0], c[1] - prev[1], c[2] - prev[2]); prev = c;
      const d = dirAt(t); line.push({ c, w: [0, -d.z * tape.half, d.y * tape.half], s, n: [1, 0, 0] });
    }
    for (let i = 0; i <= n; i++) {                       // face normal: across both the run of the band and its width
      const p = line[Math.max(0, i - 1)].c, q = line[Math.min(n, i + 1)].c, r = [q[0] - p[0], q[1] - p[1], q[2] - p[2]], w = line[i].w;
      const m = [r[1] * w[2] - r[2] * w[1], r[2] * w[0] - r[0] * w[2], r[0] * w[1] - r[1] * w[0]], l = Math.hypot(...m) || 1; line[i].n = m.map(v => v / l);
    }
    this.band.set(line, 1.1);
    // the lid's end lies flat on the lid rather than passing into it
    const P = this.band.A.position, a = lid * Math.PI / 180, ca = Math.cos(a), sa = Math.sin(a);
    for (let q = 0; q < P.length; q += 3) {
      const beside = P[q] < -(dim.lidHalf + .4);          // past the lid's edge it is glued to that edge
      const y = P[q + 1] - lidPivot.y, z = P[q + 2] - lidPivot.z, r = y * ca + z * sa, off = y * sa - z * ca, m = (beside ? 2 : dim.lidThick + 1.2) - off;
      if (r > -4 && r < dim.lidLen && m > 0) { P[q + 1] += m * sa; P[q + 2] -= m * ca; }
    }
  }
}

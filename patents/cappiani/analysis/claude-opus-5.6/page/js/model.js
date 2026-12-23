// Puts the case together out of boards, skins, brass and silk, and moves it.

import { Group, Mesh } from './three.js';
import { Builder, board, caseSkin, coverSkin, cornerPlate, pasted, turnedSmooth, dome, bar, ring } from './shapes.js';
import { Pile, Sheet, Ribbon, Tape } from './moving.js';
import { shared } from './materials.js';
import { dim, jointZ, lidPivot, handle, handleSwing, pose, smooth, span } from './dims.js';

const X = [1, 0, 0], Y = [0, 1, 0], Z = [0, 0, 1];
export const HINGE = { y: dim.height + 1.3, z: dim.hingeZ };

export class Case {
  // mats: a material for each covering; see materials.js
  constructor(mats) {
    this.mats = mats; this.meshes = []; this.caps = [];
    this.root = new Group(); this.root.name = 'Sheet-music case';
    this.body = new Group(); this.body.name = 'Case A';
    this.cover = new Group(); this.cover.name = 'Cover H'; this.cover.position.set(0, HINGE.y, HINGE.z);
    this.lid = new Group(); this.lid.name = 'Lid F'; this.lid.position.set(0, lidPivot.y, lidPivot.z);
    this.bail = new Group(); this.bail.name = 'Handle M'; this.root.add(this.body, this.cover, this.lid);
    this.#body(); this.#cover(); this.#lid(); this.#loose();
    this.t = null; this.sheet = 24;
  }

  // group: parent; off: moves geometry built in the case's own frame into the frame of its hinge
  #add(name, group, builder, mat, letters, off = null, opts = {}) {
    const g = builder.isBufferGeometry ? builder : builder.build(letters);
    if (off) g.translate(...off);
    const m = new Mesh(g, this.mats[mat]); m.name = name; m.castShadow = opts.cast !== false; m.receiveShadow = true;
    m.userData.mat = mat; Object.assign(m.userData, opts); group.add(m); this.meshes.push(m); return m;
  }
  #cap(name, group, polys, mat, letter, off = [0, 0, 0]) {
    const b = new Builder(), letters = {};
    polys.forEach((p, k) => { b.flat(p.map(([z, y]) => [0, y, z]), X, p.map(([z, y]) => [z, y]), k + 1); letters[k + 1] = letter[k] || letter; });
    const m = this.#add(name, group, b, mat, letters, off, { cast: false, cap: true }); m.visible = false; this.caps.push(m); return m;
  }

  #body() {
    const { half, flange, inner, height: H, roof, floor, rear, rearIn, bevelY, bevelZ, hingeZ } = dim, B = this.body;
    this.#add('Covering of the case', B, caseSkin(new Builder()), 'skin', { 1: 'C', 2: 'C', 3: 'I', 6: 'C', rest: 'A' });
    const D = [[rearIn, .4], [0, .4], [0, bevelY], [bevelZ, roof], [rearIn, roof]];
    for (const sx of [-1, 1]) {
      const b = board(new Builder(), D, sx < 0 ? -flange : inner, sx < 0 ? -inner : flange, { r: 2.4, fillet: [0, 2.4, 7, 7, 0] });
      const edgeE = 3 + this.#edgeIndex(D, 2);
      this.#add(sx < 0 ? 'Flange D, left' : 'Flange D, right', B, b, 'plain', { [edgeE]: 'E', rest: 'D' });
      // paper lining, set in from the turned edges
      const m = 9, l = [[rearIn, floor], [-m, floor], [-m, bevelY - 4], [bevelZ - 4, roof - 1], [rearIn, roof - 1]];
      const lb = new Builder(); lb.flat(l.map(([z, y]) => [sx * (inner - .5), y, z]), [-sx, 0, 0], l.map(([z, y]) => [z, y]), 1);
      this.#add('Lining', B, lb, 'lining', { 1: 'D' }, null, { cast: false });
    }
    this.#add('Bottom B', B, board(new Builder(), [[rearIn, .4], [0, .4], [0, floor], [rearIn, floor]], -inner + .2, inner - .2, { r: 1.2, fillet: [0, 2, 2, 0] }), 'plain', { rest: 'B' });
    const lin = new Builder(), i = inner - .3;
    pasted(lin, [[-i, floor, -8], [i, floor, -8], [i, floor, rearIn], [-i, floor, rearIn]], Y, .35, 1, [[-i, -8], [i, -8], [i, rearIn], [-i, rearIn]]);
    pasted(lin, [[-i, floor, rearIn], [i, floor, rearIn], [i, roof, rearIn], [-i, roof, rearIn]], Z, .1, 2, [[-i, 0], [i, 0], [i, roof], [-i, roof]]);
    pasted(lin, [[-i, roof, hingeZ - 3], [i, roof, hingeZ - 3], [i, roof, rearIn], [-i, roof, rearIn]], [0, -1, 0], .1, 3, [[-i, hingeZ], [i, hingeZ], [i, rearIn], [-i, rearIn]]);
    this.#add('Lining of the case', B, lin, 'lining', { 1: 'B', 2: 'A', 3: 'I' }, null, { cast: true });
    this.#add('Hinge strip, case half', B, board(new Builder(), [[hingeZ - 24, H - .2], [hingeZ - .2, H - .2], [hingeZ - .2, H + 1.2], [hingeZ - 24, H + 1.2]], -half + 8, half - 8, { r: .5, fillet: .6 }), 'plain', { rest: 'H' });
    const c = new Builder();
    const pad = [[19.5, 0], [21.6, 1.4], [22, 4], [21.4, 7.6], [19.6, 10.2]];
    for (const x of [-268, 268]) for (const z of [-47, -771]) turnedSmooth(c, [x, dim.table, z], Y, X, Z, pad, 1, 32);
    this.#add('Cushions O', B, c, 'rubber', { rest: 'O' });
    this.#cap('Cut boards of the case', B, [
      [[rear, 0], [0, 0], [0, floor], [rear, floor]],
      [[rear, roof], [hingeZ - .6, roof], [hingeZ - .6, H], [rear, H]],
      [[rear, floor], [rearIn, floor], [rearIn, roof], [rear, roof]],
    ], 'millboard', ['B', 'I', 'A']);
  }
  #edgeIndex(poly, i) {                              // outline() walks the polygon anticlockwise in (z, y)
    let a = 0; for (let k = 0; k < poly.length; k++) { const p = poly[k], q = poly[(k + 1) % poly.length]; a += p[0] * q[1] - q[0] * p[1]; }
    return a > 0 ? i : poly.length - 2 - i;
  }

  #cover() {
    const { half, flange, height: H, roof, coverOut, coverIn, hingeZ } = dim, C = this.cover, off = [0, -HINGE.y, -HINGE.z];
    this.#add('Covering of the cover', C, coverSkin(new Builder()), 'skin', { 1: 'K', 2: 'K', 8: 'K', 9: 'K', rest: 'H' }, off);
    // linings of K and of the top board, and the index on the back of H
    const lin = new Builder(), m = 10, d = flange - .4;
    for (const sx of [-1, 1]) {
      const q = [[m, jointZ(m) + m], [m, coverIn - 1], [roof - 1, coverIn - 1], [roof - 1, jointZ(roof) + m]];
      lin.flat(q.map(([y, z]) => [sx * d, y, z]), [-sx, 0, 0], q.map(([y, z]) => [z, y]), sx < 0 ? 1 : 2);
    }
    pasted(lin, [[-d, roof, coverIn - 1], [d, roof, coverIn - 1], [d, roof, hingeZ + m], [-d, roof, hingeZ + m]], [0, -1, 0], .4, 3, [[-d, coverIn], [d, coverIn], [d, hingeZ], [-d, hingeZ]]);
    this.#add('Lining of the cover', C, lin, 'lining', { 1: 'K', 2: 'K', 3: 'H' }, off, { cast: false });
    const idx = new Builder(), w = d - .6;
    pasted(idx, [[-w, roof - 1.4, coverIn], [w, roof - 1.4, coverIn], [w, 8, coverIn], [-w, 8, coverIn]], [0, 0, -1], .5, 1);
    this.indexH = this.#add('Index on H', C, idx, 'indexH', { rest: 'H' }, off, { cast: false, index: 'H' });
    this.#add('Hinge strip, cover half', C, board(new Builder(), [[hingeZ + .2, H - .2], [hingeZ + 24, H - .2], [hingeZ + 24, H + 1.2], [hingeZ + .2, H + 1.2]], -half + 8, half - 8, { r: .5, fillet: .6 }), 'plain', { rest: 'H' }, off);
    const n = new Builder();
    for (const sx of [-1, 1]) { cornerPlate(n, sx, false, 1); cornerPlate(n, sx, true, 1); }
    this.#add('Wear-plates N', C, n, 'brass', { rest: 'N' }, off, { cast: false });
    const b = new Builder(), zf = coverOut;
    for (const sx of [-1, 1]) {
      const c = [sx * handle.span, handle.y - 3, zf];
      turnedSmooth(b, c, Z, X, Y, [[28, 0], [28, .9], [26.6, 2], [24.6, 2.3], [23, 2.6], [19, 4.8], [13, 6.4], [6, 7], [0.01, 7.1]], 1);
      ring(b, [sx * handle.span, handle.y, zf + handle.off], 9.9, 2.7, 2);
      bar(b, [[sx * handle.span - .01, handle.y - 0, zf + 4], [sx * handle.span, handle.y, zf + 8]].map((p, i) => i ? [p[0] + .02, p[1], p[2]] : p), () => 3.4, 2, 10);
    }
    this.#add('Rosettes of the handle', C, b, 'brass', { rest: 'M' }, off);
    const hb = new Builder(), s = handle.span, dp = handle.drop, path = [], q = 20, ex = s + 17;
    const arc = (cx, cy, r, a0, a1, k = 8) => { for (let i = 0; i <= k; i++) { const a = a0 + (a1 - a0) * i / k; path.push([cx + r * Math.cos(a), cy + r * Math.sin(a), 0]); } };
    path.push([-s + 9, 0, 0], [-s, 0, 0]); arc(-ex + 9, -9, 9, Math.PI / 2, Math.PI, 6); path.push([-ex, -20, 0]); arc(-ex + q, -dp + q, q, Math.PI, 1.5 * Math.PI, 10);
    for (let k = 1; k < 16; k++) path.push([(-ex + q) + (2 * (ex - q)) * k / 16, -dp, 0]);
    for (let i = path.length - 16; i >= 0; i--) path.push([-path[i][0], path[i][1], 0]);
    bar(hb, path, t => { const u = Math.abs(t * 2 - 1); return u > .93 ? 4.6 : 4.6 + 2.6 * smooth((.93 - u) / .55); }, 1);
    for (const sx of [-1, 1]) dome(hb, [sx * (s - 9), 0, 0], [-sx, 0, 0], Y, Z, 6.4, 5, 2), dome(hb, [sx * (s - 9), 0, 0], [sx, 0, 0], Y, Z, 6.4, 1.6, 2);
    this.bail.position.set(0, handle.y + off[1], zf + handle.off + off[2]); C.add(this.bail);
    this.#add('Bail of the handle', this.bail, hb, 'brass', { rest: 'M' });
    const disc = []; for (let k = 0; k < 24; k++) { const a = k / 24 * 2 * Math.PI; disc.push([7.2 * Math.cos(a), -dp + 7.2 * Math.sin(a)]); }
    this.#cap('Cut bail', this.bail, [disc], 'brassCut', 'M');
    this.#cap('Cut boards of the cover', C, [
      [[coverIn, 0], [coverOut, 0], [coverOut, H], [coverIn, H]],
      [[hingeZ + .6, roof], [coverIn, roof], [coverIn, H], [hingeZ + .6, H]],
    ], 'millboard', ['H', 'H'], off);
  }

  #lid() {
    const { lidLen: L, lidThick: T, lidHalf: w } = dim, off = [0, 0, 0];
    this.#add('Lid F board', this.lid, board(new Builder(), [[-T, .4], [0, .4], [0, L], [-T, L]], -w, w, { r: 2.8, fillet: 2.8 }), 'plain', { rest: 'F' });
    const b = new Builder(), e = w - 6;
    pasted(b, [[-e, L - 6, -T], [e, L - 6, -T], [e, 5, -T], [-e, 5, -T]], [0, 0, -1], .5, 1);
    this.indexF = this.#add('Index on F', this.lid, b, 'indexF', { rest: 'F' }, null, { cast: false, index: 'F' });
    const o = new Builder(); pasted(o, [[-e, 5, 0], [e, 5, 0], [e, L - 6, 0], [-e, L - 6, 0]], [0, 0, 1], .5, 1, [[-e, 0], [e, 0], [e, L], [-e, L]]);
    this.#add('Covering of the lid', this.lid, o, 'skin', { rest: 'F' }, null, { cast: false });
    this.#cap('Cut board of the lid', this.lid, [[[-T, 0], [0, 0], [0, L], [-T, L]]], 'millboard', 'F');
  }

  #loose() {
    const R = this.root;
    this.pile = new Pile(); this.pileMesh = this.#add('The pile of music', R, this.pile.geometry, 'pile');
    this.topMesh = this.#add('Title page of the top piece', R, this.pile.top.g, 'topFace', null, null, { cast: false });
    this.marksMesh = this.#add('Numbers on the pieces', R, this.pile.marks.g, 'numbers', null, null, { cast: false });
    this.pileCap = this.#add('Cut pile', R, this.pile.cap.g, 'pileCut', null, null, { cast: false, cap: true }); this.pileCap.visible = false; this.caps.push(this.pileCap);
    this.single = new Sheet(this.pile); this.singleMesh = this.#add('The sheet in hand', R, this.single.geometry, 'sheet');
    this.singleMesh.material = [this.mats.sheetFace, this.mats.sheet];
    const g = this.single.geometry, faceTris = 10 * 64 * 6; g.clearGroups(); g.addGroup(0, faceTris, 0); g.addGroup(faceTris, Infinity, 1);
    this.ribbon = new Ribbon(); this.ribbonMesh = this.#add('Ribbon L', R, this.ribbon.geometry, 'silk');
    this.caps.push(this.ribbonCap = this.#add('Cut ribbon', R, this.ribbon.cap.g, 'silkCut', null, null, { cast: false, cap: true })); this.ribbonCap.visible = false;
    this.tape = new Tape(); this.tapeMesh = this.#add('Tape G', R, this.tape.geometry, 'tape');
    this.rod = new Group(); this.rod.name = 'Weight on the ribbon'; R.add(this.rod);
    const b = new Builder(), h = dim.ribbonHalf + 5, r = dim.rod;
    turnedSmooth(b, [-h, 0, 0], X, Y, Z, [[.01, -5], [3.4, -4.2], [5, -1.4], [4.2, 1.2], [3.2, 2.6], [r - .6, 4], [r, 6], [r, 2 * h - 6], [r - .6, 2 * h - 4], [3.2, 2 * h - 2.6], [4.2, 2 * h - 1.2], [5, 2 * h + 1.4], [3.4, 2 * h + 4.2], [.01, 2 * h + 5]], 1, 24);
    this.#add('Weight', this.rod, b, 'brass', { rest: 'L' });
    const disc = []; for (let k = 0; k < 20; k++) { const a = k / 20 * 2 * Math.PI; disc.push([r * Math.cos(a), r * Math.sin(a)]); }
    this.#cap('Cut weight', this.rod, [disc], 'brassCut', 'L');
  }

  // Cut the case open at x = cut, and show the cut faces there. Beyond its side, it is whole.
  section(cut) {
    const on = cut < dim.lidHalf - 1; shared.uCut.value = cut < dim.half + 1 ? cut + .1 : 1e6; shared.uSection.value = smooth(span(cut, dim.half, 0));
    shared.uCutHand.value = shared.uCut.value + 1200 * smooth(span(this.p.out, .45, .8));
    for (const c of this.caps) { c.visible = on && (cut < 30 || !/bail|weight|ribbon/i.test(c.name)); c.position.x = cut + .05; }
  }

  // t: position in the working cycle, 0 to 4. sheet: index of the piece in hand. show: where it is held up.
  set(t, { sheet = this.sheet, show = null } = {}) {
    const p = pose(t), changed = this.t !== t || this.sheet !== sheet || this.show !== show;
    this.p = p; if (!changed) return p;
    this.cover.rotation.x = -p.cover * Math.PI / 180;
    this.lid.rotation.x = p.lid * Math.PI / 180;
    this.bail.rotation.x = -handleSwing(p.cover) * Math.PI / 180;
    const moved = !this.last || this.last.pull !== p.pull || this.last.sheet !== sheet || this.last.out !== p.out || this.show !== show;
    if (moved) {
      const apart = p.out > 0; this.singleMesh.visible = apart;         // until it is drawn out, it is one of the pile
      this.fallen = smooth(span(p.out, .58, .8));
      if (apart) { this.single.setIndex(sheet); this.single.update(p.pull, p.out, show, this.fallen); }
      this.pile.update(p.pull, apart ? sheet : -1, this.fallen);
    }
    this.ribbon.update(p); this.rod.position.set(0, this.ribbon.rod.y, this.ribbon.rod.z);
    if (!this.last || this.last.lid !== p.lid) this.tape.update(p.lid);
    this.t = t; this.sheet = sheet; this.show = show; this.last = { ...p, sheet };
    return p;
  }
}

// The patent's letters, tied to the model by leader lines. A letter shows only while its part can be seen,
// so for each part there are several places a line can end; the first that nothing hides is used.

import { Vector3 } from './three.js';
import { dim, jointZ, tape, onLid, lerp } from './dims.js';
import { HINGE } from './model.js';

// Where lines can end. 'body' and 'cover' are measured on the shut case; 'lid' as [x, distance from its hinge, face].
const places = {
  A: [['body', 326, 190, -590], ['body', -326, 190, -590], ['body', 0, 364, -660], ['body', 0, 180, -824], ['cut', 2, 200, -813]],
  B: [['cut', 2, 5, -470], ['body', 210, 5, 5], ['body', 60, 5, 5], ['body', 150, 16, -40]],
  C: [['body', 326, 110, -330], ['body', -326, 110, -330], ['body', -293, 306, -330], ['body', 293, 306, -330]],
  D: [['body', 315, 130, -36], ['body', -293, 226, -34], ['body', -315, 130, -36], ['body', 293, 226, -34]],
  E: [['body', 308, 316, -31], ['body', -304, 318, -33], ['body', 304, 318, -33]],
  F: [['lid', 206, 238, 1], ['lid', -206, 238, 1], ['lid', 0, 140, -1], ['cut', 0, 0, 0, 'F'], ['lid', 200, 275, 0]],
  G: [['tape', .55, 6], ['tape', .55, -6], ['tape', .2, 6]],
  H: [['cover', -120, -6, 8], ['cover', 90, 40, -4], ['cover', 170, 250, 20], ['cover', -170, 250, 20], ['cut', 2, 120, 8, 'H'], ['cover', 120, 364, -60]],
  I: [['body', 70, 364, -470], ['body', -150, 364, -470], ['body', 190, 364, -560], ['body', 210, 364, -690], ['cut', 2, 354, -330]],
  K: [['cover', 326, 120, -30], ['cover', -326, 120, -30], ['cover', -303, 150, -50], ['cover', 303, 150, -50]],
  L: [['ribbon', .82], ['ribbon', .7], ['ribbon', .62], ['ribbon', .1]],
  M: [['bail', 0, -dim.half * .17, 8], ['bail', 0, -dim.half * .17, -8]],
  N: [['cover', 322, 336, 18], ['cover', 322, 26, 18], ['cover', -322, 336, 18], ['cover', -322, 26, 18], ['cover', 326, 26, 4], ['cover', 326, 336, 4], ['cover', -326, 26, 4]],
  O: [['body', 268, -5, -21], ['body', -268, -5, -21], ['body', 294, -5, -771], ['body', -294, -5, -771], ['body', 294, -5, -47]],
};

// Flat stand-ins for the boards, to find what hides what without testing forty thousand triangles.
const { half: X, height: H, hingeZ, footZ, rear, bevelY, bevelZ, flange: D, lidHalf: W, lidLen: L, coverOut } = dim;
const across = (y0, z0, y1, z1, x = X) => [[-x, y0, z0], [x, y0, z0], [x, y1, z1], [-x, y1, z1]];
const boards = {
  body: [
    ...[-1, 1].flatMap(s => [[[s * (X - 3), 0, footZ], [s * (X - 3), H, hingeZ], [s * (X - 3), H, rear], [s * (X - 3), 0, rear]], [[s * (D - 5), 0, 0], [s * (D - 5), bevelY, 0], [s * (D - 5), 352, bevelZ], [s * (D - 5), 352, -300], [s * (D - 5), 0, -300]]]),
    across(354, hingeZ, 354, rear), across(5, 0, 5, rear, D), across(0, rear + 5, H, rear + 5),
  ],
  cover: [
    across(0, coverOut - 5, H, coverOut - 5), across(H - 4, hingeZ, H - 4, coverOut),
    ...[-1, 1].map(s => [[s * (X - 5), 0, coverOut], [s * (X - 5), H, coverOut], [s * (X - 5), H, hingeZ], [s * (X - 5), 0, footZ]]),
  ],
  lid: [[[-W, 0, -6], [W, 0, -6], [W, L, -6], [-W, L, -6]]],
};

const a = new Vector3(), n = new Vector3(), u = new Vector3(), v = new Vector3(), w = new Vector3(), hit = new Vector3();
function crosses(poly, from, dir, reach, cut) {
  for (let k = 1; k + 1 < poly.length; k++) {
    u.subVectors(poly[k], poly[0]); v.subVectors(poly[k + 1], poly[0]); n.crossVectors(u, v);
    const d = n.dot(dir); if (Math.abs(d) < 1e-9) continue;
    const t = a.subVectors(poly[0], from).dot(n) / d; if (t <= 0 || t >= reach) continue;
    hit.copy(from).addScaledVector(dir, t); if (hit.x > cut) continue;
    w.subVectors(hit, poly[0]); const nn = n.dot(n), p = a.crossVectors(w, v).dot(n) / nn, q = a.crossVectors(u, w).dot(n) / nn;
    if (p >= -1e-6 && q >= -1e-6 && p + q <= 1 + 1e-6) return true;
  }
  return false;
}

export class Letters {
  // box: holds the tags; svg: holds the lines; names: what each letter is called; pick(letter): a tag was pressed
  constructor(box, svg, names, pick) {
    this.box = box; this.on = false; this.used = {}; this.tags = {}; this.lines = {};
    for (const l in places) {
      const b = document.createElement('button'); b.type = 'button'; b.textContent = l; b.setAttribute('aria-label', `${l}, ${names[l]}`); b.addEventListener('click', () => pick(l)); box.append(b); this.tags[l] = b;
      const g = document.createElementNS('http://www.w3.org/2000/svg', 'g'); g.innerHTML = '<path/><circle r="2.6"/>'; svg.append(g); this.lines[l] = g;
    }
  }

  // the stand-ins where the model now has them
  #screens(m) {
    const out = [], put = (group, polys, off) => { for (const p of polys) out.push(p.map(q => new Vector3(q[0], q[1] - off[0], q[2] - off[1]).applyMatrix4(group.matrixWorld))); };
    put(m.body, boards.body, [0, 0]); put(m.cover, boards.cover, [HINGE.y, HINGE.z]); put(m.lid, boards.lid, [0, 0]);
    const e = m.pile.ends, P = dim.paperHalf, y0 = dim.pileBase, y1 = y0 + dim.count * dim.pitch, z0 = e[0], z1 = e[dim.count - 1], N = dim.paperLen;
    const pile = [[[-P, y0, z0], [P, y0, z0], [P, y1, z1], [-P, y1, z1]], [[-P, y1, z1], [P, y1, z1], [P, y1, z1 - N], [-P, y1, z1 - N]], ...[-P, P].map(x => [[x, y0, z0], [x, y1, z1], [x, y1, z1 - N], [x, y0, z0 - N]])];
    for (const p of pile) out.push(p.map(q => new Vector3(...q)));
    if (m.singleMesh.visible) { const A = m.single.A.position, r = m.single.row, last = m.single.n - r, at = i => new Vector3(A[3 * i], A[3 * i + 1], A[3 * i + 2]); out.push([at(0), at(r - 1), at(last + r - 1), at(last)]); }
    return out;
  }

  #place(m, [kind, x, y, z, side], cut) {
    if (kind === 'cut') {
      if (cut > 5) return null;
      if (side === 'F') return new Vector3(2, dim.lidLen * .62, -6).applyMatrix4(m.lid.matrixWorld);
      if (side === 'H') return new Vector3(2, y - HINGE.y, z - HINGE.z).applyMatrix4(m.cover.matrixWorld);
      return new Vector3(x, y, z);
    }
    if (kind === 'body') return new Vector3(x, y, z);
    if (kind === 'cover') return new Vector3(x, y - HINGE.y, z - HINGE.z).applyMatrix4(m.cover.matrixWorld);
    if (kind === 'lid') return new Vector3(x, y, z > 0 ? -dim.lidThick - 5 : z < 0 ? 5 : -6).applyMatrix4(m.lid.matrixWorld);
    if (kind === 'bail') return new Vector3(x, y, z).applyMatrix4(m.bail.matrixWorld);
    if (kind === 'ribbon') { const l = m.ribbon.line, i = Math.round(x * (l.length - 1)), q = l[i]; return new Vector3(Math.min(0, cut), q.c[1] + q.n[1] * 5, q.c[2] + q.n[2] * 5); }
    if (kind === 'tape') { const A = m.tape.band.A.position, i = Math.round(x * 48) * 3 + 1; return new Vector3(A[3 * i] + y, A[3 * i + 1], A[3 * i + 2]); }
  }

  // room: { x, y, w, h }, where tags may lie; chosen: the letter singled out
  update(rig, m, cut, room, chosen) {
    const show = this.on || chosen, eye = rig.camera.position; this.box.hidden = !show; if (!show) { for (const l in this.lines) this.lines[l].style.display = 'none'; return; }
    m.root.updateMatrixWorld(); const screens = this.#screens(m), limit = cut < dim.half ? cut + .5 : 1e9, tags = [];
    const seen = p => { if (p.x > limit + 3) return false; const d = new Vector3().subVectors(p, eye), far = d.length(); d.divideScalar(far); return !screens.some(q => crosses(q, eye, d, far - 1.5, limit)); };
    const middle = rig.project([0, 190, -330]);
    for (const l in places) {
      if (!this.on && l !== chosen) { this.tags[l].style.display = this.lines[l].style.display = 'none'; continue; }
      const all = places[l].map(q => this.#place(m, q, cut)); let k = this.used[l] ?? 0;
      if (!(all[k] && seen(all[k]))) k = all.findIndex(p => p && seen(p));
      this.used[l] = Math.max(0, k);
      const p = k < 0 ? null : rig.project([all[k].x, all[k].y, all[k].z]), out = !p || p.x < 0 || p.y < 0 || p.x > rig.w || p.y > room.y + room.h + 60;
      this.tags[l].style.display = this.lines[l].style.display = out ? 'none' : ''; if (out) continue;
      const dx = p.x - middle.x, dy = p.y - middle.y, r = Math.hypot(dx, dy) || 1, reach = 40;
      tags.push({ l, p, x: p.x + dx / r * reach, y: p.y + dy / r * reach });
    }
    const gap = 36, inX = v => Math.min(room.x + room.w - 18, Math.max(room.x + 18, v)), inY = v => Math.min(room.y + room.h - 4, Math.max(room.y + 18, v));
    for (let pass = 0; pass < 40; pass++) for (let i = 0; i < tags.length; i++) {
      const s = tags[i]; for (let j = i + 1; j < tags.length; j++) { const q = tags[j], dx = q.x - s.x, dy = q.y - s.y, d = Math.hypot(dx, dy) || 1; if (d < gap) { const f = (gap - d) / d / 2; s.x -= dx * f; s.y -= dy * f; q.x += dx * f; q.y += dy * f; } }
      for (const q of tags) { const dx = s.x - q.p.x, dy = s.y - q.p.y, d = Math.hypot(dx, dy) || 1; if (d < 24) { s.x += dx / d * (24 - d) * .5; s.y += dy / d * (24 - d) * .5; } }   // keep tags off the ends of lines
      s.x = inX(s.x); s.y = inY(s.y);
    }
    for (const { l, p, x, y } of tags) {
      const d = Math.hypot(x - p.x, y - p.y) || 1, k = Math.min(1, 15 / d), [path, dot] = this.lines[l].children;
      this.tags[l].style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px) translate(-50%,-50%)`; this.tags[l].classList.toggle('on', l === chosen); this.lines[l].classList.toggle('on', l === chosen);
      path.setAttribute('d', `M${lerp(x, p.x, k).toFixed(1)} ${lerp(y, p.y, k).toFixed(1)}L${p.x.toFixed(1)} ${p.y.toFixed(1)}`); dot.setAttribute('cx', p.x.toFixed(1)); dot.setAttribute('cy', p.y.toFixed(1));
    }
  }
}

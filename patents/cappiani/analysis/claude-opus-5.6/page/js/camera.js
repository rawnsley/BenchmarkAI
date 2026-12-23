// The camera. Three things make it unusual. It can be shifted like a view camera, so the case can sit to
// one side without looking turned. Its picture plane can be set askew to the line of sight, which is what
// Fig. 1 needs: the draughtsman kept every upright upright. And it backs off almost to infinity for the
// sections, Figs. 2 and 3, while the case keeps its size.

import { PerspectiveCamera, Matrix4, Vector3 } from './three.js';
import { lerp } from './dims.js';

const D = Math.PI / 180;

// The camera of Fig. 1, solved from 18 corners of the case and cover measured on the scan.
// Positions are in the crop of the figure used here, 1420 by 960 scan pixels.
const FIG1 = { yaw: 1.1097, f: 5314.853, cx: -756.7924, cy: -861.9688, t: [1413.175, -1747.6038, -5725.6689] };

export const figures = {
  1: { size: [1420, 960], t: 3.105, view: fromSolved(FIG1, [0, 215, -330]) },
  2: { size: [1140, 480], t: 0, cut: 0, view: flat([0, 180, -400], z => 140.8 - z, y => 414 - y) },
  3: { size: [1560, 800], t: 3, cut: 0, view: flat([0, 330, -250], z => 553.7 - z, y => 742 - y) },
};

function fromSolved(c, T) {
  const cy = Math.cos(c.yaw), sy = Math.sin(c.yaw), [tx, ty, tz] = c.t;
  const E = [-(cy * tx + sy * tz), -ty, -(-sy * tx + cy * tz)];           // where the draughtsman's eye was
  const d = E.map((v, i) => v - T[i]), dist = Math.hypot(...d), el = Math.asin(d[1] / dist), az = Math.atan2(d[0], d[2]);
  const X = cy * T[0] - sy * T[2] + tx, Y = T[1] + ty, w = -(sy * T[0] + cy * T[2] + tz);
  return { target: T, az: az / D, el: el / D, dist, dyaw: (c.yaw - az) / D, dpitch: -el / D, scale: c.f / w, at: [c.cx + c.f * X / w, c.cy - c.f * Y / w] };
}
function flat(T, x, y) { return { target: T, az: 90, el: 0, dist: 60000, dyaw: 0, dpitch: 0, scale: 1, at: [x(T[2]), y(T[1])] }; }

// A view: { target, az, el, dist, dyaw, dpitch, scale (pixels per unit at the target), x, y (pixels from top left) }
export class Rig {
  constructor() { this.camera = new PerspectiveCamera(); this.camera.matrixAutoUpdate = false; this.camera.updateProjectionMatrix = () => {}; this.m = new Matrix4(); }
  apply(v, w, h, jx = 0, jy = 0) {
    const c = this.camera, a = v.az * D, e = v.el * D, yaw = a + v.dyaw * D, pit = e + v.dpitch * D, T = v.target;
    const dir = [Math.sin(a) * Math.cos(e), Math.sin(e), Math.cos(a) * Math.cos(e)], E = T.map((q, i) => q + dir[i] * v.dist);
    const b = [Math.sin(yaw) * Math.cos(pit), Math.sin(pit), Math.cos(yaw) * Math.cos(pit)], r = [Math.cos(yaw), 0, -Math.sin(yaw)];
    const u = [b[1] * r[2] - b[2] * r[1], b[2] * r[0] - b[0] * r[2], b[0] * r[1] - b[1] * r[0]];
    c.matrix.set(r[0], u[0], b[0], E[0], r[1], u[1], b[1], E[1], r[2], u[2], b[2], E[2], 0, 0, 0, 1);
    c.position.set(...E); c.quaternion.setFromRotationMatrix(c.matrix); c.matrixWorld.copy(c.matrix); c.matrixWorldInverse.copy(c.matrix).invert(); c.matrixWorldNeedsUpdate = false;
    const dot = q => (T[0] - E[0]) * q[0] + (T[1] - E[1]) * q[1] + (T[2] - E[2]) * q[2];
    const depth = -dot(b), f = v.scale * depth, cx = v.x - f * dot(r) / depth, cy = v.y + f * dot(u) / depth;
    const n = Math.max(20, depth - 2400), far = depth + 3600;
    c.projectionMatrix.set(2 * f / w, 0, 1 - 2 * cx / w - 2 * jx / w, 0, 0, 2 * f / h, 2 * cy / h - 1 - 2 * jy / h, 0, 0, 0, -(far + n) / (far - n), -2 * far * n / (far - n), 0, 0, -1, 0);
    c.projectionMatrixInverse.copy(c.projectionMatrix).invert(); c.near = n; c.far = far;
    this.view = v; this.w = w; this.h = h; this.depth = depth; this.right = r; this.up = u; this.back = b; this.f = f;
    return c;
  }
  // to CSS pixels; z is the distance from the picture plane
  project(p) { const v = new Vector3(...p).applyMatrix4(this.camera.matrixWorldInverse), z = -v.z, P = this.camera.projectionMatrix.elements; return { x: ((P[0] * v.x + P[8] * v.z) / z * .5 + .5) * this.w, y: (.5 - (P[5] * v.y + P[9] * v.z) / z * .5) * this.h, z }; }
}

// Between two views. Distance is blended as its inverse, so that backing off to infinity is smooth.
export function blend(a, b, t) {
  let da = b.az - a.az; da -= 360 * Math.round(da / 360);
  return {
    target: a.target.map((v, i) => lerp(v, b.target[i], t)), az: a.az + da * t, el: lerp(a.el, b.el, t), dist: 1 / lerp(1 / a.dist, 1 / b.dist, t),
    dyaw: lerp(a.dyaw, b.dyaw, t), dpitch: lerp(a.dpitch, b.dpitch, t), scale: Math.exp(lerp(Math.log(a.scale), Math.log(b.scale), t)), x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t),
  };
}

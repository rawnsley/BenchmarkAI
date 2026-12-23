// The light. The case stands under one broad lamp and an open sky, both made of many small lamps, each with
// its own view of whatever stands in its way. The lamps stay put while the case is turned, and the same ones
// serve whether it is moving or at rest, so neither turning it nor stopping can change how it is lit.

import { Camera, DepthTexture, DoubleSide, InstancedBufferGeometry, LessEqualCompare, LinearFilter, Mesh, NearestFilter, RedFormat, Scene, ShaderMaterial, UnsignedByteType, UnsignedShortType, Vector2, Vector3, WebGLRenderTarget } from './three.js';
import { lerp } from './dims.js';

const EDGE = 2;                                      // empty pixels round each lamp's picture
const SCOUTS = 16;                                    // if these small lamps of the broad one agree about a place, the rest are not asked
const size = { keys: 0, skies: 0, cols: 0, rows: 0 };

// What every lit surface needs to know. The lamps' pictures lie side by side in one texture, tShade.
export const lampUniforms = {
  tShade: { value: null },
  uKeyRow: { value: null },                          // to the broad lamp's own directions: across, up, away from it
  uKeyAxis: { value: null },                         // the same three directions, of unit length
  uKeys: { value: null },                            // each small lamp of the broad one: its slant, and its place
  uSlant: { value: new Vector2() },
  uSky: { value: null },                             // each small lamp of the sky: three rows as above, then its colour
  uKeyColour: { value: new Vector3() },
  uLit: { value: [0, 0] },                           // how many of each are lit; a slow machine makes do with fewer
  uLampFit: { value: new Float32Array(4) },          // how far to stand off a surface, for the broad lamp and the sky; depth of the sky's pictures; a hair's breadth
};

// Choose which way up a lamp's picture is. The case's edges run in three directions; an edge that nearly follows a
// row of pixels turns into long steps, so the picture is turned until all three cross its rows at a slant.
function level(l) {
  const { d, across: a, up: b } = l, q = Math.PI / 2; a.set(Math.abs(d.y) > .9 ? 1 : 0, Math.abs(d.y) > .9 ? 0 : 1, 0).cross(d).normalize(); b.crossVectors(d, a);
  const runs = ['x', 'y', 'z'].filter(k => Math.hypot(a[k], b[k]) > .2).map(k => ((Math.atan2(b[k], a[k]) % q) + q) % q).sort((x, y) => x - y);
  let wide = 0, turn = 0; runs.forEach((x, i) => { const y = runs[i + 1] ?? runs[0] + q; if (y - x > wide) { wide = y - x; turn = -(x + y) / 2; } });
  const c = Math.cos(turn), s = Math.sin(turn), was = a.clone(); a.multiplyScalar(c).addScaledVector(b, -s); b.multiplyScalar(c).addScaledVector(was, s);
}

const head = () => /* glsl */`
#define KEYS ${size.keys}
#define SKIES ${size.skies}
#define COLS ${size.cols}
#define SCOUTS ${SCOUTS}
#define CELL vec2(${(1 / size.cols).toFixed(9)},${(1 / size.rows).toFixed(9)})
uniform vec4 uKeyRow[3], uKeys[KEYS], uSky[SKIES*4], uLampFit; uniform vec2 uSlant; uniform ivec2 uLit;
`;

export const lampGLSL = () => head() + /* glsl */`
uniform sampler2DShadow tShade; uniform vec3 uKeyAxis[3], uKeyColour;
float reaches(vec3 q){ return textureLod(tShade,vec3(q.xy,clamp(q.z-uLampFit.w,0.,1.)),0.); }
// the same for a place that may lie outside the lamp's own picture, where nothing is in the way
float reachesFar(int i, vec3 q){ vec2 e=abs(q.xy/CELL-vec2(i%COLS,i/COLS)-.5); return max(e.x,e.y)>.5?1.:reaches(q); }
vec3 inKey(vec3 p){ vec4 a=vec4(p,1.); return vec3(dot(uKeyRow[0],a),dot(uKeyRow[1],a),dot(uKeyRow[2],a)); }
vec3 keySees(int i, vec3 q){ return vec3(q.xy+uKeys[i].zw+uKeys[i].xy*uSlant*q.z,q.z); }
vec3 skyFrom(int i){ return -uSky[4*i+2].xyz*uLampFit.z; }
vec3 skySees(int i, vec4 a){ return vec3(dot(uSky[4*i],a),dot(uSky[4*i+1],a),dot(uSky[4*i+2],a)); }
`;

// Draws a mesh into every lamp's picture at once: one copy of it for each lamp.
const picture = cut => new ShaderMaterial({
  side: DoubleSide, colorWrite: false, uniforms: { ...lampUniforms, uCut: cut },
  vertexShader: head() + /* glsl */`
    varying float vX;
    void main(){
      vec4 w=modelMatrix*vec4(position,1.); vX=w.x; int i=gl_InstanceID; vec3 q;
      if(i<uLit.x){ q=vec3(dot(uKeyRow[0],w),dot(uKeyRow[1],w),dot(uKeyRow[2],w)); q.xy+=uKeys[i].zw+uKeys[i].xy*uSlant*q.z; }
      else { int k=4*(i-uLit.x); q=vec3(dot(uSky[k],w),dot(uSky[k+1],w),dot(uSky[k+2],w)); }
      gl_Position=vec4(q*2.-1.,1.);
    }`,
  fragmentShader: 'varying float vX; uniform float uCut; void main(){ if(vX>uCut) discard; gl_FragColor=vec4(1.); }',
});

export class Lamps {
  // keys, skies: how many small lamps make up the broad one and the sky; tile: pixels across each one's picture
  // cutFor: the plane beyond which a mesh is cut away, and so casts no shadow
  constructor(renderer, { keys, skies, tile }, cutFor) {
    const spare = Math.min(1, (renderer.capabilities.maxFragmentUniforms - 120) / (keys + 4 * skies)); keys = Math.max(SCOUTS, Math.floor(keys * spare)); skies = Math.floor(skies * spare);   // some phones have room for fewer
    const n = keys + skies, cols = Math.ceil(Math.sqrt(n)), rows = Math.ceil(n / cols);
    tile = Math.min(tile, Math.floor(renderer.capabilities.maxTextureSize / cols)); Object.assign(size, { keys, skies, cols, rows });
    const depth = new DepthTexture(cols * tile, rows * tile, UnsignedShortType); depth.compareFunction = LessEqualCompare; depth.minFilter = depth.magFilter = LinearFilter;
    this.target = new WebGLRenderTarget(cols * tile, rows * tile, { format: RedFormat, type: UnsignedByteType, minFilter: NearestFilter, magFilter: NearestFilter, depthTexture: depth });
    const u = lampUniforms; u.tShade.value = depth; u.uKeyRow.value = new Float32Array(12); u.uKeyAxis.value = new Float32Array(9); u.uKeys.value = new Float32Array(4 * keys); u.uSky.value = new Float32Array(16 * skies);
    this.renderer = renderer; this.tile = tile; this.cutFor = cutFor; this.scene = new Scene(); this.scene.matrixWorldAutoUpdate = false; this.eye = new Camera(); this.twins = new Map(); this.looks = new Map(); this.known = new Map(); this.drawn = 0;
    this.key = { d: new Vector3(), across: new Vector3(), up: new Vector3() }; this.use(1);
  }

  // Light only this share of the lamps.
  use(share) {
    const keys = Math.max(SCOUTS, Math.floor(size.keys * share)), skies = Math.floor(size.skies * share); lampUniforms.uLit.value = [keys, skies]; for (const t of this.twins.values()) t.geometry.instanceCount = keys + skies;
    // the broad lamp as a disc of small ones, spread like the seeds of a sunflower, with the scouts put first
    const all = Array.from({ length: keys }, (_, i) => { const r = Math.sqrt((i + .5) / keys), a = i * 2.399963; return [r * Math.cos(a), r * Math.sin(a)]; });
    const rim = SCOUTS - 4, scouts = [.12, .35, .6, .85].map(k => all[Math.floor(k * (keys - rim))]).concat(all.slice(-rim)); this.disc = [...scouts, ...all.filter(q => !scouts.includes(q))];
    this.sky = Array.from({ length: skies }, () => ({ d: new Vector3(), across: new Vector3(), up: new Vector3() })); this.moved = true;
  }

  // Place the lamps. key: direction of the broad one; spread: its radius; sky(u, a): direction and strength of a
  // small lamp of the sky, u running from overhead to the horizon and a round the compass.
  place(key, spread, colour, sky) {
    const K = this.key, u = lampUniforms; K.d.copy(key).normalize(); level(K); this.spread = spread;
    [K.across, K.up, K.d].forEach((v, i) => v.toArray(u.uKeyAxis.value, 3 * i)); u.uKeyColour.value.set(...colour);
    this.sky.forEach((l, i) => {
      const c = sky((i + .5) / this.sky.length, i * 2.399963 + .754, l.d); u.uSky.value.set(c, 16 * i + 12); level(l);
    });
    this.moved = true;
  }

  // Bring the pictures up to date, if anything that casts a shadow has moved since they were drawn. Says whether it had.
  update(scene) {
    scene.updateMatrixWorld(); const now = []; scene.traverseVisible(m => { if (m.isMesh && m.castShadow) now.push(m); });
    let stale = this.moved || now.length !== this.seen?.length;
    const cuts = now.map(m => this.cutFor(m).value); stale ||= cuts.some((c, i) => c !== this.cuts[i]);
    now.forEach((m, i) => {
      const p = m.geometry.attributes.position; let was = this.known.get(m); if (!was) this.known.set(m, was = { e: new Float32Array(16), v: -1 });
      if (was.v !== p.version) { m.geometry.computeBoundingBox(); was.v = p.version; stale = true; }
      if (m.matrixWorld.elements.some((e, k) => Math.fround(e) !== was.e[k])) { was.e.set(m.matrixWorld.elements); stale = true; }
      stale ||= this.seen[i] !== m;
    });
    if (!stale) return false; this.seen = now; this.cuts = cuts; this.moved = false; this.#frame(now);
    this.scene.clear(); for (const m of now) this.scene.add(this.#twin(m));
    const r = this.renderer; r.setRenderTarget(this.target); r.clear(false, true, false); r.render(this.scene, this.eye); r.setRenderTarget(null); this.drawn++; return true;
  }

  #twin(m) {
    let t = this.twins.get(m);
    if (!t) {
      const g = new InstancedBufferGeometry(), cut = this.cutFor(m); g.setIndex(m.geometry.userData.shade || m.geometry.index); g.setAttribute('position', m.geometry.attributes.position); g.instanceCount = this.disc.length + this.sky.length;
      if (!this.looks.has(cut)) this.looks.set(cut, picture(cut));
      t = new Mesh(g, this.looks.get(cut)); t.frustumCulled = false; t.matrixAutoUpdate = t.matrixWorldAutoUpdate = false; t.matrixWorld = m.matrixWorld; this.twins.set(m, t);
    }
    return t;
  }

  // Fit each lamp's picture closely round whatever casts a shadow.
  #frame(meshes) {
    const pts = [], v = new Vector3(), u = lampUniforms, { key: K, tile } = this, edge = EDGE / tile, room = 1 - 2 * edge;
    for (const m of meshes) { const { min, max } = m.geometry.boundingBox; for (let k = 0; k < 8; k++) { v.set(k & 1 ? max.x : min.x, k & 2 ? max.y : min.y, k & 4 ? max.z : min.z).applyMatrix4(m.matrixWorld); pts.push(v.x, v.y, v.z); } }
    const n = pts.length / 3, along = d => { const a = new Float32Array(n); for (let i = 0; i < n; i++) a[i] = pts[3 * i] * d.x + pts[3 * i + 1] * d.y + pts[3 * i + 2] * d.z; return a; }, ends = a => { let lo = Infinity, hi = -Infinity; for (const x of a) { if (x < lo) lo = x; if (x > hi) hi = x; } return [lo - 1, hi + 1]; };
    // the broad lamp: one set of directions for all its small lamps, each picture slanted by that lamp's place in the disc
    const X = along(K.across), Y = along(K.up), S = along(K.d), [s0, s1] = ends(S), deep = s1 - s0, slant = (A, k) => ends(A.map((x, i) => x - k * S[i])), at = this.disc.map(([a, b]) => { a *= this.spread; b *= this.spread; return [a, b, slant(X, a), slant(Y, b)]; });
    const wide = Math.max(...at.map(q => q[2][1] - q[2][0])), high = Math.max(...at.map(q => q[3][1] - q[3][0])), cell = [1 / size.cols, 1 / size.rows], sx = room / wide * cell[0], sy = room / high * cell[1], R = u.uKeyRow.value;
    const row = (a, o, d, k, w) => { a[o] = d.x * k; a[o + 1] = d.y * k; a[o + 2] = d.z * k; a[o + 3] = w; };
    row(R, 0, K.across, sx, 0); row(R, 4, K.up, sy, 0); row(R, 8, K.d, -1 / deep, s1 / deep); u.uSlant.value.set(sx * deep, sy * deep);
    const corner = i => [(i % size.cols + edge) * cell[0], (Math.floor(i / size.cols) + edge) * cell[1]];
    at.forEach(([a, b, x, y], i) => { const [c, d] = corner(i); u.uKeys.value.set([a, b, c - sx * (x[0] + a * s1), d - sy * (y[0] + b * s1)], 4 * i); });
    // the sky
    const D = this.sky.map(l => ends(along(l.d))), far = Math.max(...D.map(d => d[1] - d[0])), Q = u.uSky.value; let coarse = 0;
    this.sky.forEach((l, i) => {
      const [x0, x1] = ends(along(l.across)), [y0, y1] = ends(along(l.up)), a = room / (x1 - x0) * cell[0], b = room / (y1 - y0) * cell[1], [c, d] = corner(at.length + i); coarse = Math.max(coarse, x1 - x0, y1 - y0);
      row(Q, 16 * i, l.across, a, c - a * x0); row(Q, 16 * i + 4, l.up, b, d - b * y0); row(Q, 16 * i + 8, l.d, -1 / far, D[i][1] / far);
    });
    const px = tile * room; u.uLampFit.value.set([1.3 * Math.max(wide, high) / px, 1.3 * coarse / px, far, .35 / Math.max(deep, far)]);
    this.fit = { key: Math.max(wide, high) / px, sky: coarse / px };
  }
}

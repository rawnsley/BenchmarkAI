// Draws the case. While it is turned, each frame is drawn from two places a fraction of a pixel apart; when it comes
// to rest, from many more. Their average has smooth edges and steady fine print. The light is the same in both.

import {
  WebGLRenderer, WebGLRenderTarget, Scene, Mesh, PlaneGeometry, ShaderMaterial, OrthographicCamera, DirectionalLight, HemisphereLight, Color, Vector2, Vector3,
  HalfFloatType, FloatType, NearestFilter, LinearFilter, PCFShadowMap, PMREMGenerator, MeshBasicMaterial, SphereGeometry, BackSide, DoubleSide, LinearSRGBColorSpace, NoToneMapping,
} from './three.js';
import { shared, depthMaterial, tableMaterial, inkTable } from './materials.js';
import { Lamps } from './lamps.js';
import { dim, lerp, smooth, span } from './dims.js';

const halton = (i, b) => { let f = 1, r = 0; while (i > 0) { f /= b; r += f * (i % b); i = Math.floor(i / b); } return r; };
const REACH = 1050, MIDDLE = new Vector3(0, 260, -260);
const KEY = new Vector3(-.36, 1.12, .98).normalize(), KEY_CUT = new Vector3(1.6, .42, .2).normalize(), KEY_LOW = new Vector3(.25, -.9, 1.05).normalize();

export class Stage {
  constructor(canvas, { lamps = { keys: 64, skies: 64, tile: 512 }, twice = true, detail = 1 } = {}) {
    const r = this.renderer = new WebGLRenderer({ canvas, antialias: false, alpha: false, stencil: false, depth: false, powerPreference: 'high-performance' });
    r.outputColorSpace = LinearSRGBColorSpace; r.toneMapping = NoToneMapping; r.autoClear = false;
    r.shadowMap.enabled = true; r.shadowMap.type = PCFShadowMap; r.shadowMap.autoUpdate = false;
    const float = r.extensions.has('EXT_color_buffer_float'); this.float = float ? FloatType : HalfFloatType;
    shared.uKey.value.copy(KEY);
    this.scene = new Scene(); this.inkScene = new Scene();
    this.lamps = new Lamps(r, lamps, m => m === this.model?.singleMesh ? shared.uCutHand : shared.uCut); this.lit = '';
    this.bounce = new HemisphereLight(0x000000, 0x6fa3aa, .55); this.scene.add(this.bounce);
    // the drawn look needs only the first lamp
    const k = this.inkLamp = new DirectionalLight(0xffffff, 1); k.castShadow = true; k.shadow.mapSize.set(2048 * detail, 2048 * detail);
    Object.assign(k.shadow.camera, { left: -REACH, right: REACH, top: REACH, bottom: -REACH, near: 100, far: 100 + 2 * REACH + 1200 }); k.shadow.bias = -.0005; k.shadow.normalBias = 1.6; k.target.position.copy(MIDDLE); this.#aim(k, KEY); this.inkScene.add(k, k.target);
    const t = new Mesh(new PlaneGeometry(7000, 7000).rotateX(-Math.PI / 2), tableMaterial()); t.position.set(0, dim.table - .4, -300); t.renderOrder = -1; this.table = t; this.scene.add(t);
    this.inkFloor = new Mesh(t.geometry, inkTable()); this.inkFloor.position.copy(t.position); this.inkFloor.receiveShadow = true; this.inkFloor.renderOrder = -1;
    this.#studio(); this.depth = depthMaterial();
    this.quadCam = new OrthographicCamera(-1, 1, 1, -1, 0, 1); this.quad = new Mesh(new PlaneGeometry(2, 2)); this.quad.frustumCulled = false; this.quadScene = new Scene(); this.quadScene.add(this.quad);
    this.#passes(); this.count = 0; this.samples = 33; this.twice = twice; this.mix = 1;
    this.back = { a: new Color(), b: new Color(), paper: new Color(), ink: new Color(), wash: new Color() };
  }

  // Add the case. inks: a drawn material for each mesh. The meshes live in one scene and are lent to the other.
  setModel(model, inks) {
    this.model = model; this.scene.add(model.root); this.inks = inks; this.made = new Map(model.meshes.map(m => [m, m.material]));
    for (const m of model.meshes) m.customDepthMaterial = m === model.singleMesh ? depthMaterial(true) : this.depth;
  }

  // Bright panels around a dark room, for the leather and brass to reflect.
  #studio() {
    const s = new Scene(), panel = (w, h, p, v, look = [0, 0, 0]) => { const m = new Mesh(new PlaneGeometry(w, h), new MeshBasicMaterial({ color: new Color().setRGB(...v), side: DoubleSide })); m.position.set(...p); m.lookAt(...look); s.add(m); };
    const room = new Mesh(new SphereGeometry(20, 32, 16), new ShaderMaterial({ side: BackSide, vertexShader: 'varying vec3 v; void main(){ v=normalize(position); gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }', fragmentShader: 'varying vec3 v; void main(){ vec3 n=normalize(v); float t=smoothstep(-.5,.9,n.y); vec3 c=mix(vec3(.10,.125,.125),vec3(.41,.41,.395),t); c+=vec3(.30,.27,.22)*pow(max(0.,dot(n,normalize(vec3(-.4,.35,.85)))),3.); gl_FragColor=vec4(c,1.); }' })); s.add(room);
    panel(9, 7, [-6, 10, 9], [7.5, 6.9, 6.1]); panel(3.2, 12, [13, 5, 2], [3.4, 3.8, 4.2]); panel(14, 2.2, [0, 8, -13], [3.2, 3.3, 3.4]); panel(2, 9, [-14, 4, -3], [2.2, 2.0, 1.8]); panel(16, 5, [1, 15, -2], [1.7, 1.8, 1.9]);
    const g = new PMREMGenerator(this.renderer); this.scene.environment = g.fromScene(s, .025, .1, 60).texture; g.dispose();
  }

  #aim(l, d) { l.position.copy(MIDDLE).addScaledVector(d, REACH + 700); }

  // In the sections the lamps come round to light the cut, and when the case is seen from underneath they follow the
  // eye down. Otherwise they never move.
  #light(el) {
    const turn = shared.uSection.value, low = smooth(span(el, -1, -16)), now = turn + ' ' + low; if (now === this.lit) return; this.lit = now;
    const key = new Vector3().lerpVectors(KEY, KEY_CUT, turn).lerp(KEY_LOW, low), n = this.lamps.sky.length;
    // The sky is brightest in front, where the case opens, so its small lamps stand closer together there; otherwise
    // they are spread evenly, and are all about as strong. a runs round from the brightest side.
    const z = lerp(.42, -.22, turn), x = lerp(.22, .42, turn), front = Math.atan2(x, z);
    this.lamps.place(key, .15, [2.735, 2.639, 2.489], (u, a, d) => {
      const c = 1 - u, s = Math.sqrt(1 - c * c), m = Math.hypot(x, z) / .72 * s, k = 2.333 * Math.min(1, 5 * c) / n;
      let b = a; for (let i = 0; i < 6; i++) b -= (b + m * Math.sin(b) - a) / (1 + m * Math.cos(b));
      d.set(s * Math.sin(b + front), c * (1 - 1.75 * low), s * Math.cos(b + front)).normalize(); return [k * (.93 - .05 * d.x), k * .985, k * (1.06 + .05 * d.x), 0];
    });
  }

  // For a slow machine.
  lighten(half) { this.lamps.use(half ? .5 : 1); this.lit = ''; }

  // This empties the canvas, so it is only to be done just before drawing.
  resize(w, h, ratio) {
    const W = Math.max(2, Math.round(w * ratio)), H = Math.max(2, Math.round(h * ratio)); if (this.W === W && this.H === H && this.css?.[0] === w) return;
    this.W = W; this.H = H; this.css = [w, h]; this.ratio = ratio; this.renderer.setPixelRatio(1); this.renderer.setSize(W, H, false);
    for (const k of ['beauty', 'sumA', 'sumB', 'geo', 'ink', 'inkA', 'inkB']) this[k]?.dispose();
    const o = { type: HalfFloatType, minFilter: LinearFilter, magFilter: LinearFilter }, flat = { depthBuffer: false, minFilter: LinearFilter, magFilter: LinearFilter };
    this.beauty = new WebGLRenderTarget(W, H, { ...o, samples: 4 });
    this.sumA = new WebGLRenderTarget(W, H, { ...flat, type: this.float, minFilter: NearestFilter, magFilter: NearestFilter }); this.sumB = this.sumA.clone();
    this.over = ratio < 1.6 ? 2 : 1; const G = [W * this.over, H * this.over];
    this.geo = new WebGLRenderTarget(...G, { count: 2, type: this.float, minFilter: NearestFilter, magFilter: NearestFilter });
    this.ink = new WebGLRenderTarget(...G, { ...flat, type: HalfFloatType }); this.inkA = new WebGLRenderTarget(W, H, { ...flat, type: this.float, minFilter: NearestFilter, magFilter: NearestFilter }); this.inkB = this.inkA.clone();
    this.count = 0;
  }

  #pass(material, target) { const r = this.renderer; this.quad.material = material; r.setRenderTarget(target); r.render(this.quadScene, this.quadCam); }

  #passes() {
    const v = 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }', q = (uniforms, fragmentShader) => new ShaderMaterial({ uniforms, vertexShader: v, fragmentShader, depthTest: false, depthWrite: false });
    this.mAdd = q({ tNew: { value: null }, tOld: { value: null }, uK: { value: 1 } }, 'varying vec2 vUv; uniform sampler2D tNew,tOld; uniform float uK; void main(){ gl_FragColor=mix(texture2D(tOld,vUv),texture2D(tNew,vUv),uK); }');
    this.mEdge = q({ tInk: { value: null }, tGeo: { value: null }, uTexel: { value: new Vector2() }, uW: { value: 1 }, uUnit: { value: 1 } }, /* glsl */`
      varying vec2 vUv; uniform sampler2D tInk,tGeo; uniform vec2 uTexel; uniform float uW, uUnit;
      vec4 G(vec2 o){ return texture2D(tGeo,vUv+o*uTexel); }
      void main(){
        vec4 ink=texture2D(tInk,vUv), g=G(vec2(0.)); float e=0., r=uW*.62;
        vec2 k[4]; k[0]=vec2(1.,0.); k[1]=vec2(0.,1.); k[2]=vec2(.7071,.7071); k[3]=vec2(.7071,-.7071);
        for(int i=0;i<4;i++){ vec4 a=G(k[i]*r), b=G(-k[i]*r);
          e=max(e,max(step(.5,abs(a.x-g.x)),step(.5,abs(b.x-g.x))));
          float bend=abs(a.y+b.y-2.*g.y); e=max(e,step(7.+3.2*uUnit,bend)*step(g.y,9e4)); }
        // the shade line: heavier along edges that turn from the light
        vec4 s=G(vec2(-1.,1.)*uW*1.15); float nearer=g.y-s.y; e=max(e,step(9.,nearer)*step(.5,abs(s.x-g.x)));
        gl_FragColor=vec4(max(ink.r,e),ink.g,0.,1.);
      }`);
    this.mOut = q({
      tMade: { value: null }, tDrawn: { value: null }, uMix: { value: 1 }, uA: { value: new Color() }, uB: { value: new Color() }, uPaper: { value: new Color() }, uInkC: { value: new Color() }, uWash: { value: new Color() },
      uSize: { value: new Vector2() }, uCentre: { value: new Vector2(.5, .45) }, uOver: { value: new Vector2() }, uExposure: { value: 1 }, uRatio: { value: 1 },
    }, /* glsl */`
      varying vec2 vUv; uniform sampler2D tMade,tDrawn; uniform float uMix,uExposure,uRatio; uniform vec3 uA,uB,uPaper,uInkC,uWash; uniform vec2 uSize,uCentre,uOver;
      float hash(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
      float noise(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y); }
      vec3 encode(vec3 c){ c=clamp(c,0.,1.); return mix(c*12.92,1.055*pow(c,vec3(1./2.4))-.055,step(.0031308,c)); }
      // keeps colours true up to near white, then rolls them off
      vec3 tone(vec3 c){ float x=min(c.r,min(c.g,c.b)), o=x<.08?x-6.25*x*x:.04; c-=o; float p=max(c.r,max(c.g,c.b)); if(p<.76) return c; float d=.24, n=1.-d*d/(p+d-.76); c*=n/p; float g=1.-1./(.15*(p-n)+1.); return mix(c,vec3(n),g); }
      void main(){
        vec2 px=vUv*uSize; vec3 made=vec3(0.), drawn=vec3(0.);
        // colour washes in from the right, with the ragged front of wet paper
        float m=uMix, front=1.;
        if(uMix>0.&&uMix<1.){ vec2 p=px/uRatio; mat2 r=mat2(.8,.6,-.6,.8); vec2 w=p+26.*vec2(noise(r*p*.013),noise(r*p*.013+7.)); float n=.56*noise(w*.0075)+.29*noise(r*w*.021)+.15*noise(r*r*w*.055); front=uMix*1.36-.10-((1.-vUv.x)*.62+vUv.y*.2+n*.40); m=smoothstep(.0,.022,front); }
        if(uMix>0.){ vec4 s=texture2D(tMade,vUv); vec2 q=(vUv-uCentre)*vec2(uSize.x/uSize.y,1.); float g=smoothstep(1.15,.05,length(q*vec2(.82,1.1))); vec3 b=mix(uB,uA,g); made=encode(tone(s.rgb*uExposure)+(1.-s.a)*b); }
        if(uMix<1.){ vec4 s=texture2D(tDrawn,vUv); float grain=noise(px*.9/uRatio)*.5+noise(px*.31/uRatio)*.5; vec3 paper=uPaper*(1.-.018*grain); paper=mix(paper,paper*uWash,s.g*.86); drawn=mix(paper,uInkC,clamp(s.r,0.,1.)*(.95+.05*grain)); }
        if(uMix<1.) made*=1.-.30*exp(-max(front,0.)*34.);            // pigment gathers at the edge of a wash
        vec3 c=mix(drawn,made,m); c+=(hash(px+.37)-.5)/255.; gl_FragColor=vec4(c,1.);
      }`);
    this.mDown = q({ tNew: { value: null } }, 'varying vec2 vUv; uniform sampler2D tNew; void main(){ gl_FragColor=texture2D(tNew,vUv); }');
  }

  #made(cam) { const r = this.renderer; r.setRenderTarget(this.beauty); r.setClearColor(0x000000, 0); r.clear(); r.render(this.scene, cam); }
  #drawn(cam, rig) {
    const r = this.renderer, { model, inks, geo } = this; this.inkScene.add(model.root, this.inkFloor);
    for (const m of model.meshes) m.material = inks.get(m);
    this.inkFloor.material.uniforms.uFlat.value.set(rig.back[0], rig.back[2]).normalize();
    shared.uPx.value = this.ratio * this.over; r.setRenderTarget(geo); r.setClearColor(0x000000, 1); r.clear();
    // empty paper lies infinitely far off
    if (!this.mFar) { this.mFar = new ShaderMaterial({ glslVersion: '300 es', depthTest: false, depthWrite: false, vertexShader: 'void main(){ gl_Position=vec4(position.xy,0.,1.); }', fragmentShader: 'layout(location=0) out vec4 a; layout(location=1) out vec4 b; void main(){ a=vec4(0.,0.,0.,1.); b=vec4(0.,1e5,0.,0.); }' }); }
    this.quad.material = this.mFar; r.render(this.quadScene, this.quadCam);
    r.render(this.inkScene, cam);
    for (const [m, mat] of this.made) m.material = mat;
    this.scene.add(model.root);
    const e = this.mEdge.uniforms; e.tInk.value = geo.textures[0]; e.tGeo.value = geo.textures[1]; e.uTexel.value.set(1 / geo.width, 1 / geo.height); e.uW.value = 1.25 * this.ratio * this.over; e.uUnit.value = this.ratio * this.over / (rig.view.scale * this.ratio * this.over);
    this.#pass(this.mEdge, this.ink);
  }

  // One frame. moving: something has changed since the last. Returns true while there is more to refine.
  draw(rig, view, moving) {
    const [w, h] = this.css, r = this.renderer, made = this.mix > 0, drawn = this.mix < 1; if (moving) this.count = 0;
    let shaded = false; if (made) { this.#light(view.el); shaded = this.lamps.update(this.scene); }
    // when a part of the case moves its shadows have to be drawn again, and then once is enough
    const pair = this.twice && !drawn && !shaded, steps = pair ? this.samples + 1 >> 1 : this.samples;
    const n = this.count, still = !moving, blend = still || pair, out = this.mOut.uniforms; if (still && n >= steps) return false;
    // The camera moves about within one pixel. Each place goes with its opposite, so the picture stays put as it sharpens.
    const k = pair ? n : n + 1 >> 1, [x, y] = k ? [halton(k, 2) - .5, halton(k, 3) - .5] : pair ? [.25, -.25] : [0, 0], sides = pair ? [1, -1] : [n & 1 ? 1 : -1];
    out.tMade.value = this.beauty.texture; out.tDrawn.value = this.ink.texture;
    sides.forEach((side, i) => {
      const cam = rig.apply(view, w, h, side * x / this.ratio, side * y / this.ratio), had = n * sides.length + i;
      const gather = (src, a, b) => { this.mAdd.uniforms.tNew.value = src; this.mAdd.uniforms.tOld.value = this[a].texture; this.mAdd.uniforms.uK.value = 1 / (had + 1); this.#pass(this.mAdd, this[b]); [this[a], this[b]] = [this[b], this[a]]; return this[a].texture; };
      if (made) { this.#made(cam); if (blend) out.tMade.value = gather(this.beauty.texture, 'sumA', 'sumB'); }
      if (drawn) { r.shadowMap.needsUpdate = true; this.#drawn(cam, rig); if (blend) out.tDrawn.value = gather(this.ink.texture, 'inkA', 'inkB'); }
    });
    if (still) this.count++;
    out.uMix.value = this.mix; out.uA.value.copy(this.back.a); out.uB.value.copy(this.back.b); out.uPaper.value.copy(this.back.paper); out.uInkC.value.copy(this.back.ink); out.uWash.value.copy(this.back.wash);
    out.uSize.value.set(this.W, this.H); out.uRatio.value = this.ratio; out.uCentre.value.set(view.x / w, 1 - view.y / h);
    if (pair || n % 2 === 0) this.#pass(this.mOut, null);          // shown only when each place has had its opposite
    r.setRenderTarget(null);
    return still ? this.count < steps : true;
  }
}

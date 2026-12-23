// Surfaces made in the graphics card at start-up: alligator-skin, plush, grained leather, paper.
// Each is one tile: normal in RG, a gloss or nap value in B, height in A.

import { WebGLRenderTarget, ShaderMaterial, Mesh, PlaneGeometry, Scene, OrthographicCamera, RepeatWrapping, LinearMipmapLinearFilter, LinearFilter, UnsignedByteType, NoColorSpace } from './three.js';

const common = /* glsl */`
precision highp float; varying vec2 vUv;
uvec3 pcg(uvec3 v){ v=v*1664525u+1013904223u; v.x+=v.y*v.z; v.y+=v.z*v.x; v.z+=v.x*v.y; v^=v>>16u; v.x+=v.y*v.z; v.y+=v.z*v.x; v.z+=v.x*v.y; return v; }
vec3 h3(vec2 p, float per, float seed){ vec2 q=mod(p,per); return vec3(pcg(uvec3(uint(q.x),uint(q.y),uint(seed*97.+3.))))/4294967295.; }
float vn(vec2 p, float per, float seed){ vec2 i=floor(p),f=fract(p); f=f*f*f*(f*(f*6.-15.)+10.); return mix(mix(h3(i,per,seed).x,h3(i+vec2(1,0),per,seed).x,f.x),mix(h3(i+vec2(0,1),per,seed).x,h3(i+vec2(1,1),per,seed).x,f.x),f.y); }
float fbm(vec2 p, float per, float seed){ float a=.5,s=0.; for(int i=0;i<5;i++){ s+=a*vn(p,per,seed+float(i)); p*=2.; per*=2.; a*=.5; } return s; }
`;

// The scutes of an alligator's belly: rows of squarish plates, large along the middle and small at the
// flanks. Each plate is a low cushion with fine creases, and its neighbours meet in a narrow, soft-sided fold.
const alligator = common + /* glsl */`
const float NX=18., NY=27.;
vec2 field(vec2 uv){ float u=uv.x*6.2831853, w=uv.y*6.2831853; return vec2(uv.x*NX + .85*sin(u) + .12*sin(2.*u+w), uv.y*NY + .16*sin(w*2.+u) + .10*sin(3.*u) ); }
vec4 cells(vec2 p, float soft){
  // smooth minimum over the plates' rounded-square distances, so that corners stay soft
  float d1=9.,d2=9.; vec2 id=vec2(0.), off=vec2(0.); float row=floor(p.y);
  for(int j=-2;j<=2;j++) for(int i=-2;i<=2;i++){
    vec2 c=vec2(floor(p.x)+float(i), row+float(j)); vec2 k=vec2(mod(c.x,NX),mod(c.y,NY)); vec3 r=vec3(pcg(uvec3(uint(k.x),uint(k.y),7u)))/4294967295.;
    vec3 w=vec3(pcg(uvec3(uint(k.y),91u,5u)))/4294967295.;
    vec2 q=c+.5+vec2((w.x-.5)*.62,0.)+(r.xy-.5)*vec2(.46,.24);
    vec2 d=abs(p-q)*vec2(.96,1.10); float m=pow(pow(d.x,2.7)+pow(d.y,2.7),1./2.7) - (r.z-.5)*.13;
    if(m<d1){ d2=d1; d1=m; id=k; off=p-q; } else if(m<d2) d2=m;
  }
  return vec4(d2-d1, d1, id.x+id.y*31., off.y);
}
float height(vec2 uv){
  vec2 w=uv+ .0021*(vec2(fbm(uv*30.,30.,3.), fbm(uv*30.+9.,30.,5.))-.5)*2.;
  vec4 c=cells(field(w),.0); float e=c.x, rnd=fract(c.z*.6180339);
  float dome=1.-exp(-e*4.8), wall=smoothstep(.0,.13,e);
  float crease=vn(vec2(uv.x*66.,uv.y*330.),330.,11.)*.6+vn(vec2(uv.x*160.,uv.y*540.),540.,12.)*.4;
  float pore=fbm(uv*300.,300.,21.);
  float fold=1.-smoothstep(.0,.10,e); float tick=vn(uv*330.,330.,31.)*fold;
  return .20*wall+.62*dome - .050*(1.-crease)*wall*smoothstep(1.,.35,dome) + .026*(pore-.5) + .035*tick + .05*(rnd-.5)*wall;
}
void main(){
  float s=1./2048.; float h=height(vUv), hx=height(vUv+vec2(s,0.)), hy=height(vUv+vec2(0.,s));
  vec2 g=vec2(h-hx,h-hy)/s*.0080; vec3 n=normalize(vec3(g,1.));
  vec4 c=cells(field(vUv),0.); float tone=fract(c.z*.6180339);
  gl_FragColor=vec4(n.xy*.5+.5, .55*tone+.45*fbm(vUv*11.,11.,17.), clamp(h*1.12,0.,1.));
}`;

const plush = common + /* glsl */`
float height(vec2 uv){ return .6*vn(uv*620.,620.,1.)+.4*vn(uv*310.,310.,2.)+.55*fbm(uv*9.,9.,4.); }
void main(){
  float s=1./2048.; float h=height(vUv), hx=height(vUv+vec2(s,0.)), hy=height(vUv+vec2(0.,s));
  vec2 g=vec2(h-hx,h-hy)/s*.0011; vec3 n=normalize(vec3(g,1.));
  float nap=fbm(vUv*4.+.35*vec2(fbm(vUv*6.,6.,12.),fbm(vUv*6.,6.,13.)),4.,8.); nap=smoothstep(.18,.82,nap)*.72+.28*fbm(vUv*36.,36.,9.);
  gl_FragColor=vec4(n.xy*.5+.5, nap, clamp(h*.7,0.,1.));
}`;

// Pebbled goatskin for the turned-in edges, straps and boards.
const grain = common + /* glsl */`
float height(vec2 uv){ vec2 p=uv*96.; float d1=9.,d2=9.; for(int j=-1;j<=1;j++) for(int i=-1;i<=1;i++){ vec2 c=floor(p)+vec2(i,j); vec3 r=h3(c,96.,2.); vec2 d=c+.5+(r.xy-.5)*.85-p; float m=length(d); if(m<d1){d2=d1;d1=m;} else if(m<d2) d2=m; } return smoothstep(0.,.5,d2-d1)*.8+.25*fbm(uv*48.,48.,6.); }
void main(){
  float s=1./1024.; float h=height(vUv), hx=height(vUv+vec2(s,0.)), hy=height(vUv+vec2(0.,s));
  vec3 n=normalize(vec3(vec2(h-hx,h-hy)/s*.0021,1.)); gl_FragColor=vec4(n.xy*.5+.5, fbm(vUv*14.,14.,3.), clamp(h,0.,1.));
}`;

const paper = common + /* glsl */`
float height(vec2 uv){ return .5*fbm(uv*64.,64.,1.)+.35*fbm(vec2(uv.x*40.,uv.y*200.),200.,2.)+.25*vn(uv*400.,400.,3.); }
void main(){
  float s=1./1024.; float h=height(vUv), hx=height(vUv+vec2(s,0.)), hy=height(vUv+vec2(0.,s));
  vec3 n=normalize(vec3(vec2(h-hx,h-hy)/s*.0011,1.)); gl_FragColor=vec4(n.xy*.5+.5, fbm(vUv*6.,6.,5.), h);
}`;

export function bakeTextures(renderer) {
  const scene = new Scene(), cam = new OrthographicCamera(-1, 1, 1, -1, 0, 1), quad = new Mesh(new PlaneGeometry(2, 2)); quad.frustumCulled = false; scene.add(quad);
  const aniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const bake = (fragmentShader, size) => {
    const rt = new WebGLRenderTarget(size, size, { type: UnsignedByteType, depthBuffer: false, generateMipmaps: true, minFilter: LinearMipmapLinearFilter, magFilter: LinearFilter, wrapS: RepeatWrapping, wrapT: RepeatWrapping, anisotropy: aniso, colorSpace: NoColorSpace });
    const m = new ShaderMaterial({ fragmentShader, vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }', depthTest: false, depthWrite: false });
    quad.material = m; const was = renderer.getRenderTarget(); renderer.setRenderTarget(rt); renderer.render(scene, cam); renderer.setRenderTarget(was); m.dispose();
    return rt.texture;
  };
  const max = Math.min(2048, renderer.capabilities.maxTextureSize);
  return { alligator: bake(alligator, max), plush: bake(plush, max), grain: bake(grain, 1024), paper: bake(paper, 1024) };
}

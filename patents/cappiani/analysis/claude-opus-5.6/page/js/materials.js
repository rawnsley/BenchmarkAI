// Two sets of materials for the same geometry: the case as it might have been made, and as it was drawn.

import { MeshPhysicalMaterial, MeshDepthMaterial, ShaderMaterial, Color, DoubleSide, FrontSide, RGBADepthPacking, GLSL3, UniformsUtils, UniformsLib, Vector2, Vector3 } from './three.js';
import { lampGLSL, lampUniforms } from './lamps.js';
import { dim } from './dims.js';
import { GAP } from './moving.js';

export const PARTS = 18;                               // 1..15 the letters A to O, 16 the pile, 17 the sheet in hand
export const shared = {
  uCut: { value: 1e6 },                                // nothing is drawn to the right of this plane
  uCutHand: { value: 1e6 },                            // the same for the sheet in hand, which is left whole once it is out of the case
  uSection: { value: 0 },                              // 1 in the sections, which the patent leaves unshaded
  uFocus: { value: new Float32Array(PARTS) },          // which parts are singled out
  uFocusAmt: { value: 0 },
  uPlush: { value: 0 },                                // covering: 0 alligator-skin, 1 plush
  uPx: { value: 1 },                                   // device pixels per CSS pixel
  uKey: { value: new Vector3(0, 1, 0) },
  uEye: { value: new Vector3(0, 0, 1) },
};

// ---- as made --------------------------------------------------------------------------------------
// The library's physical shading, changed in three ways. Diffuse light comes only from the small lamps, each of
// which can be blocked; reflections come only from the surrounding studio; and those reflections fade where
// little of the sky can be seen, so the inside of the case stays dark.

const lit = /* glsl */`
{
  vec3 wn=inverseTransformDirection(geometryNormal,viewMatrix), wg=inverseTransformDirection(nonPerturbedNormal,viewMatrix), wv=inverseTransformDirection(geometryViewDir,viewMatrix);
  #ifdef USE_SHEEN
    bool nap=max3(material.sheenColor)>.01;
  #endif
  vec3 nk=vec3(dot(uKeyAxis[0],wn),dot(uKeyAxis[1],wn),dot(uKeyAxis[2],wn)), gk=vec3(dot(uKeyAxis[0],wg),dot(uKeyAxis[1],wg),dot(uKeyAxis[2],wg)); float sum=0.;
  if(gk.z>-.15){
    vec3 q=inKey(vWorld3+wg*uLampFit.x); float s=0.;
    for(int i=0;i<SCOUTS;i++){ vec2 d=uKeys[i].xy; float r=gk.z+dot(d,gk.xy)>0.?reaches(keySees(i,q)):0.; s+=r; sum+=r*max(0.,nk.z+dot(d,nk.xy)); }
    if(s>float(SCOUTS)-.01&&min(nk.z,gk.z)>.15) sum=nk.z*float(uLit.x);
    else if(s>.01) for(int i=SCOUTS;i<KEYS;i++){ if(i>=uLit.x) break; vec2 d=uKeys[i].xy; float f=nk.z+dot(d,nk.xy); if(f>0.&&gk.z+dot(d,gk.xy)>0.) sum+=f*reaches(keySees(i,q)); }
  }
  vec3 key=uKeyColour*(sum/float(uLit.x)), sky=vec3(0.);
  #ifdef USE_SHEEN
    if(nap) sheenSpecularDirect+=key*BRDF_Sheen(uKeyAxis[2],wv,wn,material.sheenColor,material.sheenRoughness);
  #endif
  vec4 a=vec4(vWorld3+wg*uLampFit.y,1.); float faced=0., seen=0.;
  for(int i=0;i<SKIES;i++){ if(i>=uLit.y) break;
    vec3 d=skyFrom(i); float f=dot(d,wn); if(f<=0.) continue; float t=smoothstep(0.,.12,f); faced+=t; if(dot(d,wg)<=0.) continue;
    float r=reaches(skySees(i,a)); seen+=t*r; vec3 c=uSky[4*i+3].rgb*(f*r); sky+=c;
    #ifdef USE_SHEEN
      if(nap) sheenSpecularDirect+=c*BRDF_Sheen(d,wv,wn,material.sheenColor,material.sheenRoughness);
    #endif
  }
  reflectedLight.directDiffuse+=(key+sky)*BRDF_Lambert(material.diffuseColor);
  open=faced>.01?seen/faced:1.;
}`;

const glslBump = /* glsl */`
vec3 bump(vec3 n, vec3 eye, vec2 uv, vec2 slope){
  vec3 q0=dFdx(eye), q1=dFdy(eye); vec2 s0=dFdx(uv), s1=dFdy(uv);
  vec3 q1p=cross(q1,n), q0p=cross(n,q0), T=q1p*s0.x+q0p*s1.x, B=q1p*s0.y+q0p*s1.y;
  float d=max(dot(T,T),dot(B,B)), k=d==0.?0.:inversesqrt(d);
  return normalize(T*(slope.x*k)+B*(slope.y*k)+n);
}
float soft(float w){ return 1.-smoothstep(.25,.6,w); }
// The front of the pile is a stair, a piece of music to each step, and mostly finer than a pixel. These say how light
// it is, added up from the foot of a piece's edge (0) to its top (1) and on over its step, so that a pixel can take the
// exact average of what it covers; otherwise the lines would crawl as the case is turned. An edge is dark in the slit
// under it and towards its corners, over .16 of its thickness, and between its leaves.
#define SLIT ${(GAP / dim.pitch).toFixed(4)}
float worn(float v){ float a=min(v,.16)/.16, b=max(0.,v-.84)/.16; return .16*(a*a*a*(1.-.5*a)+b-b*b*b*(1.-.5*b))+max(0.,min(v,.84)-.16); }
float leaves(float v){ return .84*floor(v)+worn(fract(v)); }
float rise(float v){ float u=clamp((v-SLIT)/(1.-SLIT),0.,1.); return .04*min(v,SLIT)+(1.-SLIT)*(.30*u+.70*worn(u))+max(0.,v-1.); }
float piece(float v, float whole){ float i=floor(v/whole); return i*rise(whole)+rise(v-i*whole); }`;

const kinds = {
  skin: {
    uniforms: ['tSkin', 'tPlush'],
    colour: `vec2 su=vUvU/780.; vec4 S0=texture2D(tSkin,su), S1=texture2D(tPlush,su*1.7);
      float h=S0.a; vec3 croc=mix(vec3(.026,.0085,.0036),vec3(.100,.0320,.0114),smoothstep(.08,.50,h)); croc=mix(croc,vec3(.150,.0520,.0185),smoothstep(.55,.95,h)*.7); croc*=.72+.58*S0.b;
      vec3 plu=vec3(.064,.0026,.0078)*(.74+.52*S1.b)*(.72+.5*S1.a); diffuseColor.rgb=mix(croc,plu,uPlush);`,
    rough: 'roughnessFactor=mix(mix(.52,.20+.14*S0.b,smoothstep(.15,.6,S0.a)),.95,uPlush);',
    normal: 'normal=bump(normal,-vViewPosition,su,mix((S0.xy*2.-1.)*1.0,(S1.xy*2.-1.)*.9+(S1.b-.5)*vec2(.10,.16),uPlush));',
  },
  plain: {
    uniforms: ['tGrain'],
    colour: `vec2 su=vUvU/300.; vec4 S0=texture2D(tGrain,su); vec3 a=mix(vec3(.075,.027,.0105),vec3(.062,.0045,.0085),uPlush); diffuseColor.rgb=a*(.7+.45*S0.a+.3*(S0.b-.5));`,
    rough: 'roughnessFactor=.36+.22*(1.-S0.a);',
    normal: 'normal=bump(normal,-vViewPosition,su,(S0.xy*2.-1.)*.75);',
  },
  lining: {
    uniforms: ['tPaper'],
    colour: `vec2 su=vUvU/420.; vec4 S0=texture2D(tPaper,su); vec3 a=mix(vec3(.46,.325,.195),vec3(.50,.43,.30),uPlush); diffuseColor.rgb=a*(.86+.28*S0.b);`,
    rough: 'roughnessFactor=.74;',
    normal: 'normal=bump(normal,-vViewPosition,su,(S0.xy*2.-1.)*.45);',
  },
  page: {
    uniforms: ['tPaper'],
    colour: `vec2 su=vMapUv*1.35; vec4 S0=texture2D(tPaper,su); diffuseColor.rgb*=.95+.1*S0.b;`,
    rough: 'roughnessFactor=.78;',
    normal: 'normal=bump(normal,-vViewPosition,su,(S0.xy*2.-1.)*.3);',
  },
  pile: {
    colour: `diffuseColor.rgb=pow(vTint,vec3(2.2)); {
      vec3 e=abs(cameraPosition-vWorld3); float k=e.y/max(e.z,.02*e.y)/${dim.pitch.toFixed(4)}, whole=1.+vUvU.x*k, s=vLeaf.x<0.?1.+vUvU.y*k:vLeaf.x-floor(vLeaf.y/8.), w=max(1e-4,1.3*fwidth(s)), a=s-w*.5, b=s+w*.5;
      if(vLeaf.x>-1.5) diffuseColor.rgb*=(piece(b,whole)-piece(a,whole))/w;
      if(vLeaf.x>=0.){ float n=mod(vLeaf.y,8.)/(1.-SLIT); diffuseColor.rgb*=(1.-.42*(1.-(leaves((b-SLIT)*n)-leaves((a-SLIT)*n))/(w*n)))*vec3(.982,.964,.928); } }`,
    rough: 'roughnessFactor=.86;',
  },
  silk: {
    colour: `float rib=vUvU.y*3.4, fw=soft(fwidth(rib)*.16); float r=sin(rib); float selv=smoothstep(.925,.955,abs(vUvU.x)/38.5); diffuseColor.rgb*=1.-.16*fw*(r*.5+.5)*(1.-selv); diffuseColor.rgb*=1.-.22*selv;`,
    rough: 'roughnessFactor=.46;',
    normal: 'normal=bump(normal,-vViewPosition,vUvU,vec2(0.,cos(rib)*.42*fw*(1.-selv)));',
  },
  tape: {
    colour: `float rib=(vUvU.y+vUvU.x)*2.6, r2=(vUvU.y-vUvU.x)*2.6, fw=soft(fwidth(rib)*.16); diffuseColor.rgb*=1.-.2*fw*(sin(rib)*sin(r2)*.5+.5);`,
    rough: 'roughnessFactor=.82;',
  },
  brass: {
    uniforms: ['tPaper'],
    around: 'radiance=vec3(dot(radiance,vec3(.3,.59,.11)))*vec3(1.16,1.,.80)+vec3(.030,.018,.006);',
    colour: `vec4 S0=texture2D(tPaper,vWorld3.xy*.0021+vWorld3.z*.0017); diffuseColor.rgb*=mix(vec3(1.),vec3(.78,.62,.5),smoothstep(.45,.8,S0.b)*.45);`,
    rough: 'roughnessFactor=.17+.2*S0.b;',
    normal: 'normal=normalize(normal+.07*(S0.xyx*2.-1.)*vec3(1.,1.,0.)+.05*vec3(sin(vWorld3.y*.055+vWorld3.z*.03),cos(vWorld3.x*.045+vWorld3.y*.02),0.));',
  },
  millboard: {
    uniforms: ['tPaper'],
    colour: `vec4 S0=texture2D(tPaper,vUvU*vec2(.004,.004)); vec4 S1=texture2D(tPaper,vUvU*.013+.3); diffuseColor.rgb*=.62+.5*S0.b+.42*(S1.a-.5);`,
    rough: 'roughnessFactor=.95;',
  },
  numbers: { colour: 'diffuseColor=vec4(.020,.008,.005,min(1.,diffuseColor.a*1.3));', rough: 'roughnessFactor=.8;' },
  bare: { colour: '', rough: '' },
};

function dress(kind, params, textures, inHand = false) {
  const k = kinds[kind], m = new MeshPhysicalMaterial(params);
  m.shadowSide = DoubleSide;
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, shared, lampUniforms);
    if (inHand) s.uniforms.uCut = shared.uCutHand;
    for (const t of k.uniforms || []) s.uniforms[t] = { value: textures[t] };
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>
        attribute float part; attribute vec2 leaf; attribute vec3 tint; uniform float uFocus[${PARTS}];
        varying float vFocus; varying vec3 vWorld3; varying vec2 vUvU; varying vec2 vLeaf; varying vec3 vTint;`)
      .replace('#include <project_vertex>', `#include <project_vertex>
        vFocus=uFocus[int(part+.5)]; vWorld3=(modelMatrix*vec4(transformed,1.)).xyz; vUvU=uv; vLeaf=leaf; vTint=tint;`);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform float uCut, uFocusAmt, uPlush; varying float vFocus; varying vec3 vWorld3; varying vec2 vUvU; varying vec2 vLeaf; varying vec3 vTint;
        ${(k.uniforms || []).map(t => `uniform sampler2D ${t};`).join(' ')} ${glslBump} ${lampGLSL()}`)
      .replace('void main() {', 'void main() { if (vWorld3.x > uCut) discard;')
      .replace('#include <map_fragment>', `#include <map_fragment>\n${k.colour}`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>\n${k.rough}`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n${k.normal || ''}`)
      .replace('#include <lights_fragment_begin>', `#include <lights_fragment_begin>\nfloat open=1.; ${lit}`)
      .replace('#include <lights_fragment_maps>', `#include <lights_fragment_maps>
        iblIrradiance *= .10*open; irradiance *= mix(.3,1.,open); radiance *= mix(.05,1.,open*open); ${k.around || ''}
        #ifdef USE_CLEARCOAT
          clearcoatRadiance *= mix(.05,1.,open*open);
        #endif`)
      .replace('#include <opaque_fragment>', `
        { float g=dot(outgoingLight,vec3(.3,.59,.11)); outgoingLight*=1.+1.3*uFocusAmt*vFocus*exp(-g*7.); outgoingLight=mix(outgoingLight,mix(vec3(g),outgoingLight,.35)*.34,uFocusAmt*(1.-vFocus)); }
        #include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => 'case-' + kind;
  return m;
}

export function madeMaterials(textures, maps) {
  const c = v => new Color().setRGB(...v), d = (k, p, inHand) => dress(k, { color: 0xffffff, roughness: .6, metalness: 0, ...p }, textures, inHand);
  return {
    skin: d('skin', { sheen: .001, sheenRoughness: .36, sheenColor: c([.42, .045, .085]) }),
    plain: d('plain', {}),
    lining: d('lining', {}),
    indexF: d('page', { map: maps.indexF }), indexH: d('page', { map: maps.indexH }),
    pile: d('pile', {}), pileCut: d('pile', {}), sheet: d('pile', { side: DoubleSide }, true),
    sheetFace: d('page', { map: maps.title }, true), topFace: d('page', { map: maps.top }),
    numbers: d('numbers', { map: maps.numbers, transparent: true, depthWrite: false }),
    silk: d('silk', { color: c([.56, .012, .020]), specularIntensity: .3, sheen: .5, sheenRoughness: .4, sheenColor: c([.9, .06, .07]) }),
    silkCut: d('bare', { color: c([.78, .016, .028]), roughness: .8 }),
    tape: d('tape', { color: c([.40, .018, .024]), specularIntensity: .25 }),
    brass: d('brass', { color: c([.93, .60, .245]), metalness: 1 }), brassCut: d('brass', { color: c([.95, .66, .32]), metalness: .35 }),
    rubber: d('bare', { color: c([.30, .245, .195]), roughness: .75 }),
    millboard: d('millboard', { color: c([.52, .38, .22]) }),
  };
}

// Shadows: same shape for every material, but the part cut away in the section view casts none.
export function depthMaterial(inHand = false) {
  const m = new MeshDepthMaterial({ depthPacking: RGBADepthPacking, side: DoubleSide });
  m.onBeforeCompile = s => {
    s.uniforms.uCut = inHand ? shared.uCutHand : shared.uCut;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying float vWX;').replace('#include <project_vertex>', '#include <project_vertex>\nvWX=(modelMatrix*vec4(transformed,1.)).x;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vWX; uniform float uCut;').replace('void main() {', 'void main() { if (vWX > uCut) discard;');
  };
  return m;
}

// The table: transparent except where the case keeps light from it.
export function tableMaterial() {
  return new ShaderMaterial({
    transparent: true, depthWrite: false, uniforms: lampUniforms,
    vertexShader: 'varying vec3 vW; void main(){ vec4 w=modelMatrix*vec4(position,1.); vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }',
    fragmentShader: /* glsl */`
      varying vec3 vW; ${lampGLSL()}
      void main(){
        float far=smoothstep(3200.,1500.,length(vW.xz-vec2(0.,-300.))), all=0., got=0.; if(far<=0.){ gl_FragColor=vec4(0.); return; }
        const vec3 y=vec3(.3,.59,.11); vec3 up=vec3(uKeyAxis[0].y,uKeyAxis[1].y,uKeyAxis[2].y), q=inKey(vW); vec4 a=vec4(vW,1.); float s=0.;
        for(int i=0;i<SCOUTS;i++) s+=reachesFar(i,keySees(i,q));
        if(s>.01&&s<float(SCOUTS)-.01){ for(int i=SCOUTS;i<KEYS;i++) if(i<uLit.x) s+=reachesFar(i,keySees(i,q)); s/=float(uLit.x); } else s=s>.5?1.:0.;
        all=dot(uKeyColour,y)*up.z; got=all*s;
        for(int i=0;i<SKIES;i++){ if(i>=uLit.y) break; float w=dot(uSky[4*i+3].rgb,y)*max(0.,skyFrom(i).y); all+=w; got+=w*reachesFar(uLit.x+i,skySees(i,a)); }
        gl_FragColor=vec4(0.,0.,0.,(1.-got/all)*far);
      }`,
  });
}

// ---- as drawn ---------------------------------------------------------------------------------------
// Two outputs: how much ink the shading lays down, and what the outline pass needs to find edges.

const inkVertex = /* glsl */`
  attribute float part, face; attribute vec2 leaf; uniform float uFocus[${PARTS}];
  varying vec3 vO, vON, vWN, vW; varying vec2 vU, vLeaf; varying float vD, vFocus; flat varying float vFace;
  #include <common>
  #include <shadowmap_pars_vertex>
  void main(){
    #include <beginnormal_vertex>
    #include <defaultnormal_vertex>
    #include <begin_vertex>
    #include <project_vertex>
    #include <worldpos_vertex>
    #include <shadowmap_vertex>
    vO=position; vON=normal; vWN=normalize(mat3(modelMatrix)*normal); vW=worldPosition.xyz; vU=uv; vLeaf=leaf; vD=-mvPosition.z; vFace=face; vFocus=uFocus[int(part+.5)];
  }`;

// what each kind of surface contributes: tone (0 white to 1 black), the coordinate its lines step along, their spacing
const inkKinds = {
  case_: 'float d=jointAt(vO.y)-vO.z; bool side=abs(vON.x)>.5; h=side?vO.z:abs(vON.y)>.5?vO.z:vO.x; gap=side?8.2:9.; tone=side?.40*exp(-max(d,0.)/85.)+.055+.05*exp(-max(vO.z+818.,0.)/60.):.24*(1.-sh)+(abs(vON.y)>.5?.02:.0);',
  flange: 'h=abs(vON.x)>.5?vO.z:vO.x; gap=6.2; tone=abs(vON.x)>.5?.34:.08*step(ndl,.1);',
  cover: 'bool side=abs(vON.x)>.5; float d=-vO.z-(vO.y+359.)*.145+30.; h=side?vO.z:vO.x; gap=6.8; tone=side?.38*exp(-max(d,0.)/30.)+.09:.06+.22*(1.-sh)*step(.02,ndl);',
  lining: 'h=abs(vON.x)>.5?vO.z:abs(vON.y)>.5?vO.z:vO.x; gap=6.4; tone=abs(vON.x)>.5?inside:abs(vON.y)>.5?.03+.10*(1.-sh)*step(.02,ndl)+.22*smoothstep(-60.,-300.,vO.z):inside;',
  page: 'vec3 c=texture2D(tMap,vU).rgb; float l=dot(c,vec3(.3,.59,.11)); paint=smoothstep(.80,.42,l); h=0.; tone=0.;',
  plain: 'h=abs(vON.x)>.5?vO.z:vO.x; gap=6.; tone*=.6;',
  pile: 'fid=vFace>2.5&&vFace<4.5?1.:0.; if(vLeaf.x>=0.){ float w=vFace>6.5&&vFace<7.5?length(vec2(dFdx(vO.y),dFdy(vO.y)))*.29554:mix(fwidth(vLeaf.x),length(vec2(dFdx(vLeaf.x),dFdy(vLeaf.x))),.5), k=max(1.,(vFace>6.5&&vFace<7.5?6.2:4.6)*uPx*w), a=exp2(floor(log2(k))), f=smoothstep(.45,.95,log2(k)-floor(log2(k))), t=mix(.42,.66,uSection)*uPx; paint=max(line(vLeaf.x/(2.*a),w/(2.*a)*t),(1.-f)*line(vLeaf.x/a,w/a*t)); tone=0.; } else { h=vO.z; gap=9.; tone=.2*(1.-sh)*step(.02,ndl)*smoothstep(.1,.4,fwidth(vO.z)); }',
  silk: 'h=vU.y; gap=7.; tone=.035+.30*smoothstep(.75,.2,dot(n,uKey));',
  tape: 'h=(vU.y+vU.x)*.7; gap=6.; tone=.22;',
  metal: 'h=vO.y+vO.x; gap=3.6; tone=(1.-ndl)*.42;',
  plate: 'h=0.; tone=0.;',
  cut: 'h=(vU.x+vU.y*uLean)*.7071; gap=6.6; paint=line(h/gap,fwidth(h/gap)*.52*uPx); tone=0.;',
  numbers: 'paint=smoothstep(.25,.6,texture2D(tMap,vU).a); if(paint<.02) discard; fid=0.; h=0.; tone=0.;',
  solid: 'paint=.92;',
  blank: 'h=0.; tone=0.;',
};

export function inkMaterial(kind, id, { map = null, lean = 1, inHand = false } = {}) {
  return new ShaderMaterial({
    glslVersion: GLSL3, lights: true, side: kind === 'silk' || kind === 'tape' || kind === 'pile' ? DoubleSide : FrontSide,
    uniforms: { ...UniformsUtils.clone(UniformsLib.lights), ...shared, uCut: inHand ? shared.uCutHand : shared.uCut, uId: { value: id }, tMap: { value: map }, uLean: { value: lean } },
    vertexShader: inkVertex,
    fragmentShader: /* glsl */`
      layout(location=0) out vec4 oInk; layout(location=1) out vec4 oGeo;
      varying vec3 vO, vON, vWN, vW; varying vec2 vU, vLeaf; varying float vD, vFocus; flat varying float vFace;
      uniform float uId, uCut, uSection, uFocusAmt, uPx, uLean; uniform vec3 uKey; uniform sampler2D tMap;
      #include <common>
      #include <packing>
      #include <lights_pars_begin>
      #include <shadowmap_pars_fragment>
      float hash(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
      float noise(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y); }
      float jointAt(float y){ return mix(-86.5,-138.4,y/358.); }
      float line(float x, float w){ float d=abs(fract(x+.5)-.5), a=fwidth(x); return 1.-smoothstep(w-a*.6,w+a*.6,d); }
      void main(){
        if(vW.x>uCut) discard;
        vec3 n=normalize(vWN)*(gl_FrontFacing?1.:-1.);
        float ndl=max(0.,dot(n,uKey)), sh=1.;
        #if NUM_DIR_LIGHT_SHADOWS > 0
          DirectionalLightShadow s=directionalLightShadows[0]; sh=getShadow(directionalShadowMap[0],s.shadowMapSize,s.shadowIntensity,s.shadowBias,1.,vDirectionalShadowCoord[0]);
        #endif
        float tone=.26*smoothstep(.30,-.05,dot(n,uKey)); if(ndl>.02) tone+=.26*(1.-sh);
        float inside=.13+.30*smoothstep(0.,-420.,vO.z)+.08*(1.-sh), h=0., gap=7., paint=0., fid=vFace;
        ${inkKinds[kind]}
        tone*=1.-uSection;
        // ruled lines that swell with the tone and break up where it is light
        float px=fwidth(h), q=max(1.,3.4*uPx*px/gap), a=exp2(floor(log2(q)+.001)); float g=gap*a;
        float along=abs(vON.x)>.5?vO.y:abs(vON.y)>.5?vO.x:vO.y; float id=floor(h/g+.5);
        float grit=noise(vec2(along*.021+id*7.3,id*3.1)); float keep=smoothstep(grit*.34-.02,grit*.34+.02,tone);
        float ink=keep*line(h/g,clamp(tone*.62,.0,.46))*step(.004,tone);
        ink=max(ink,paint);
        oInk=vec4(ink,uFocusAmt*vFocus,0.,1.);
        vec3 vn=normalize((viewMatrix*vec4(n,0.)).xyz);
        oGeo=vec4(uId*32.+fid,vD,vn.xy);
      }`,
  });
}

// Shadow on the table, ruled level as in Fig. 1.
export function inkTable() {
  const m = inkMaterial('solid', 0); m.depthWrite = false;
  m.fragmentShader = m.fragmentShader.replace(inkKinds.solid, 'vec2 off=max(abs(vW.xz-vec2(0.,-409.))-vec2(320.,409.),0.); tone=(1.-sh)*(.10+.34*exp(-length(off)/70.)); h=dot(vW.xz,uFlat); gap=12.;').replace('uniform float uId', 'uniform vec2 uFlat; uniform float uId').replace('float grit=noise(vec2(along*.021+id*7.3,id*3.1));', 'along=dot(vW.xz,vec2(uFlat.y,-uFlat.x)); float grit=noise(vec2(along*.012+id*5.3,id*3.1))*1.25;').replace('oGeo=vec4(uId*32.+fid,vD,vn.xy);', 'oGeo=vec4(0.,1e5,0.,0.);');
  m.uniforms.uFlat = { value: new Vector2(0, 1) };
  return m;
}

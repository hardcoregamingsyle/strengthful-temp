/**
 * The studio. One canvas behind the whole app, one athlete in it. Screens ask for a shot (a pose, a camera angle and
 * the part of the screen to fill) and the camera travels there. Lists get still pictures from the same renderer.
 */
import * as T from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import type { Muscle, Tier } from '../../types';
import { ANIMS } from '../figure/anims';
import meshUrl from './athlete.bin?url';
import { blend, HINTS, isStatue, moment, solveBones, type Moment, type PoseKey } from './rig';
import { MUSCLE_ID, NB, type V3 } from './skeleton';
import { WORLDS } from './worlds';

export interface Shot {
  pose: PoseKey;
  /** degrees around the athlete: 0 front, 90 their left side */
  yaw?: number; pitch?: number;
  /** free part of the screen to fill, as fractions: left, top, right, bottom */
  rect?: [number, number, number, number];
  zoom?: number;
  /** frame only this part of the body */
  focus?: 'bust' | 'torso' | 'legs';
  muscles?: Partial<Record<Muscle, number>>;
  speed?: number;
  /** freeze a movement at this point, 0..1 */
  still?: number;
  /** stay at the start and do one rep each time this number changes */
  beat?: number;
  /** let a finger turn the athlete */
  spin?: boolean;
  hidden?: boolean;
  /** for the pose 'block': what the box is made of. `beat` counts the hits, the third one breaks it */
  block?: 'steel' | 'chrome' | 'gold';
}

const VERT_PARS = /* glsl */ `
attribute vec4 aSoft; attribute vec4 aSoftN; attribute vec4 aInfo; attribute vec4 aBone; attribute vec4 aWeight;
uniform vec4 uDQ[${NB * 2}]; uniform float uCarve; uniform float uMus[16]; uniform float uBreath;
varying vec3 vRest; varying vec4 vInfo;
vec3 qrot(vec4 q, vec3 v) { return v + 2.0 * cross(q.xyz, cross(q.xyz, v) + q.w * v); }
void athlete(out vec3 P, out vec3 N) {
  vec3 p = position * 2.0, n = normalize(mix(aSoftN.xyz, normal.xyz, uCarve));
  p += aSoft.xyz * 0.03 * (1.0 - uCarve);
  vRest = position * 2.0; vInfo = vec4(aInfo.x, uMus[int(aInfo.y * 255.0 + 0.5)], aInfo.z, aInfo.w);
  float chest = smoothstep(1.08, 1.22, p.y) * smoothstep(1.42, 1.30, p.y) * smoothstep(0.23, 0.13, abs(p.x));
  p += n * uBreath * chest;
  vec4 r = vec4(0.0), d = vec4(0.0), q0 = uDQ[int(aBone.x) * 2];
  for (int i = 0; i < 4; i++) {
    int b = int(aBone[i] + 0.5) * 2; vec4 q = uDQ[b]; float w = aWeight[i] * (dot(q, q0) < 0.0 ? -1.0 : 1.0);
    r += q * w; d += uDQ[b + 1] * w;
  }
  float l = 1.0 / length(r); r *= l; d *= l;
  P = qrot(r, p) + 2.0 * (r.w * d.xyz - d.w * r.xyz + cross(r.xyz, d.xyz));
  N = qrot(r, n);
}`;
const FRAG_PARS = /* glsl */ `
varying vec3 vRest; varying vec4 vInfo;
uniform vec3 uBody[2], uKit[2], uPaint[2]; uniform vec4 uMat[2]; uniform float uWipe; uniform float uTop; uniform vec3 uEdge;
float h31(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float vn(vec3 x) { vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(h31(i), h31(i + vec3(1,0,0)), f.x), mix(h31(i + vec3(0,1,0)), h31(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(h31(i + vec3(0,0,1)), h31(i + vec3(1,0,1)), f.x), mix(h31(i + vec3(0,1,1)), h31(i + vec3(1,1,1)), f.x), f.y), f.z); }
float side_; float kit_; float sole_; float hair_; float edge_; vec4 mat_; float worn_;
void regions() {
  vec3 p = vRest; float x = abs(p.x);
  float wy = p.y + (vn(p * 22.0) - 0.5) * 0.22; float cut = mix(-0.25, 2.05, uWipe);
  side_ = step(wy, cut); edge_ = smoothstep(0.05, 0.0, abs(wy - cut)) * step(0.001, uWipe) * step(uWipe, 0.999);
  mat_ = mix(uMat[0], uMat[1], side_);
  float shorts = step(x, 0.3) * step(0.6485 - 0.10 * (x - 0.11), p.y) * step(p.y, 0.9965 + 0.10 * p.z);
  float shoe = step(x, 0.3) * step(p.y, 0.1250 + 0.25 * (p.z + 0.012));
  sole_ = shoe * step(p.y, 0.0275 + 0.012 * smoothstep(0.10, 0.18, p.z));
  float band = step(1.6, p.y) * step(abs((p.y - 1.683) * 0.97 - (p.z + 0.016) * 0.24), 0.0172);
  vec3 q = (vec3(x, p.y, p.z) - vec3(0.0, 1.666, -0.020)) / vec3(0.0835, 0.092, 0.1005);
  hair_ = step(1.55, p.y) * step((p.z - 0.050) * 0.80 - (p.y - 1.708) * 0.60, 0.001) * step((1.592 - p.y) + max(0.0, p.z + 0.02) * 0.95, 0.001) * step(length(q), 1.045) * (1.0 - band);
  float top = uTop * step(0.98, p.y) * step(x, 0.156 + 0.02 * smoothstep(1.30, 1.18, p.y)) * step(p.y, 1.415 - 0.5 * smoothstep(0.055, 0.0, x) * 0.16 - max(0.0, p.z) * 0.25);
  kit_ = max(max(shorts, shoe * (1.0 - sole_)), max(band, top));
  worn_ = smoothstep(0.52, 0.80, vInfo.w);
}
float relief(vec3 p) {
  float cloth = kit_ * (1.0 - 0.0);
  float dents = (vn(p * 34.0) * 0.6 + vn(p * 71.0 + 4.0) * 0.4) * 0.0030 * mat_.z * (1.0 - cloth);
  float grit = vn(p * 420.0) * 0.00028 * (0.35 + mat_.w) * (1.0 - cloth);
  float strands = sin((p.x * 1.2 + vn(p * 30.0) * 0.05 + p.z * 0.2) * 330.0) * 0.00042 * hair_;
  float weave = (sin(p.y * 1500.0) * sin((p.x + p.z) * 1500.0)) * 0.00007 * cloth;
  return dents + grit + strands + weave;
}
vec3 bumped(vec3 n) {
  vec3 px = dFdx(vRest), py = dFdy(vRest), vx = dFdx(-vViewPosition), vy = dFdy(-vViewPosition);
  float h = relief(vRest), hx = relief(vRest + px) - h, hy = relief(vRest + py) - h;
  vec3 r1 = cross(vy, n), r2 = cross(n, vx); float det = dot(vx, r1);
  vec3 g = sign(det) * (hx * r1 + hy * r2);
  return normalize(abs(det) * n - g);
}`;

interface Uni { [k: string]: { value: unknown } }
const hex = (c: string) => new T.Color(c);

export class Stage {
  readonly canvas: HTMLCanvasElement;
  private gl: T.WebGLRenderer; private scene = new T.Scene(); private cam = new T.PerspectiveCamera(23, 1, 0.1, 60);
  private body: T.Mesh | null = null; private set = new T.Group(); private key: T.DirectionalLight; private rim: T.DirectionalLight; private floor: T.Mesh;
  private pmrem: T.PMREMGenerator; private envs = new Map<Tier, T.Texture>();
  private u: Uni = { uDQ: { value: Array.from({ length: NB * 2 }, () => new T.Vector4()) }, uCarve: { value: 1 }, uMus: { value: new Array(16).fill(0) }, uBreath: { value: 0 }, uWipe: { value: 1 }, uTop: { value: 0 }, uEdge: { value: new T.Color(1, 1, 1) },
    uBody: { value: [new T.Color(), new T.Color()] }, uKit: { value: [new T.Color(), new T.Color()] }, uPaint: { value: [new T.Color(), new T.Color()] }, uMat: { value: [new T.Vector4(), new T.Vector4()] } };
  private dq = new Float32Array(NB * 8); private musNow = new Array(16).fill(0); private musTo = new Array(16).fill(0);
  private shot: Shot = { pose: 'stand' }; private tier: Tier = 'white'; private from: Moment | null = null; private last: Moment | null = null; private mixAt = 0;
  private clock = 0; private prev = 0; private raf = 0; private W = 1; private H = 1; private dpr = 1; private slow = 0; private wipeT = 1;
  private c = { yaw: 0, pitch: 4, d: 6, x: 0, y: 0.9, z: 0, ox: 0, oy: 0 }; private to = { ...this.c }; private spinV = 0; private spinYaw = 0; private tilt = { x: 0, y: 0, tx: 0, ty: 0 };
  private jobs: { shot: Shot; tier: Tier; w: number; h: number; done: (c: HTMLCanvasElement) => void }[] = [];
  private phase = 0; private kitC: string | null = null; private inkC: string | null = null; private bits: { m: T.Mesh; o: V3; v: V3; r: V3 }[] = [];
  carve = 1; posture = 1; ready: Promise<void>; onFrame: (() => void) | null = null;
  /* scrolled out of sight nothing holds the loop back: it would draw flat out, and a slow phone then freezes while it catches up */
  private away = false; private sight = new IntersectionObserver((es) => { this.away = !es.at(-1)!.isIntersecting; });

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas; this.sight.observe(canvas);
    this.gl = new T.WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'high-performance' });
    this.gl.setClearColor(0, 0); this.gl.toneMapping = T.NeutralToneMapping; this.gl.shadowMap.enabled = true; this.gl.shadowMap.type = T.PCFShadowMap;
    this.pmrem = new T.PMREMGenerator(this.gl);
    this.key = new T.DirectionalLight('#fff6ea', 2.4); this.key.castShadow = true; this.key.shadow.mapSize.set(1536, 1536); this.key.shadow.radius = 5; this.key.shadow.bias = -0.0004; this.key.shadow.normalBias = 0.012;
    Object.assign(this.key.shadow.camera, { left: -1.7, right: 1.7, top: 2.0, bottom: -1.5, near: 0.5, far: 12 });
    this.rim = new T.DirectionalLight('#ffffff', 1.6);
    this.floor = new T.Mesh(new T.CircleGeometry(7, 48), new T.ShadowMaterial({ opacity: 0.42 })); this.floor.rotation.x = -Math.PI / 2; this.floor.receiveShadow = true;
    this.scene.add(this.key, this.key.target, this.rim, this.rim.target, this.floor, this.set);
    this.paint('white', 1);
    this.ready = this.load();
  }

  private async load() {
    const buf = await (await fetch(meshUrl)).arrayBuffer(), v = new DataView(buf), n = v.getUint32(0, true), m = v.getUint32(4, true), size = v.getUint32(8, true);
    let o = 16; const take = <A,>(C: new (b: ArrayBuffer, o: number, n: number) => A, count: number, bytes: number) => { const a = new C(buf, o, count); o += Math.ceil(bytes / 4) * 4; return a; };
    const g = new T.BufferGeometry(), put = (name: string, a: ArrayBufferView, k: number, norm: boolean) => g.setAttribute(name, new T.BufferAttribute(a as T.TypedArray, k, norm));
    put('position', take(Int16Array, n * 3, n * 6), 3, true); put('normal', take(Int8Array, n * 4, n * 4), 4, true); put('aSoft', take(Int8Array, n * 4, n * 4), 4, true); put('aSoftN', take(Int8Array, n * 4, n * 4), 4, true);
    put('aInfo', take(Uint8Array, n * 4, n * 4), 4, true); put('aBone', take(Uint8Array, n * 4, n * 4), 4, false); put('aWeight', take(Uint8Array, n * 4, n * 4), 4, true);
    g.setIndex(new T.BufferAttribute(size === 2 ? take(Uint16Array, m, m * 2) : take(Uint32Array, m, m * 4), 1));
    const mat = new T.MeshStandardMaterial({ color: '#fff' }), depth = new T.MeshDepthMaterial();
    mat.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, this.u);
      s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${VERT_PARS}\nvec3 aP; vec3 aNn;`)
        .replace('#include <beginnormal_vertex>', 'athlete(aP, aNn); vec3 objectNormal = aNn;').replace('#include <begin_vertex>', 'vec3 transformed = aP;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>`).replace('void main() {', `${FRAG_PARS}\nvoid main() {\n regions();`)
        .replace('#include <color_fragment>', `
          vec3 base = mix(uBody[0], uBody[1], side_), kitC = mix(uKit[0], uKit[1], side_), paintC = mix(uPaint[0], uPaint[1], side_);
          float speck = vn(vRest * 260.0), blot = vn(vRest * 9.0);
          base *= 1.0 + (blot - 0.5) * 0.16 * (1.0 - mat_.y) + (speck - 0.5) * 0.9 * mat_.w * step(0.0, 1.0);
          base = mix(base, base * vec3(0.60, 0.56, 0.52), hair_ * 0.55);
          base = mix(base * (0.72 + 0.28 * smoothstep(0.18, 0.5, vInfo.w)), base * 1.10, worn_);
          float painted = smoothstep(0.30, 0.52, vInfo.z) * vInfo.y;
          base = mix(base, paintC, painted * (1.0 - kit_) + painted * kit_ * 0.75);
          diffuseColor.rgb = mix(base, kitC, kit_ * (1.0 - painted * 0.7)); diffuseColor.rgb = mix(diffuseColor.rgb, mix(kitC, vec3(0.95), 0.75), sole_);`)
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(clamp(mat_.x + (vn(vRest * 26.0) - 0.5) * 0.22 + (1.0 - worn_) * 0.10 * mat_.y, 0.06, 1.0), 0.82, max(max(kit_, sole_), painted * 0.85));')
        .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = mat_.y * (1.0 - max(max(kit_, sole_), painted));')
        .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n normal = bumped(normal);')
        .replace('#include <aomap_fragment>', `float ao = mix(0.30, 1.0, smoothstep(0.02, 0.92, vInfo.x)); reflectedLight.indirectDiffuse *= ao; reflectedLight.indirectSpecular *= mix(1.0, ao, 0.85); reflectedLight.directDiffuse *= mix(0.62, 1.0, ao); reflectedLight.directSpecular *= ao;`)
        .replace('#include <opaque_fragment>', 'outgoingLight += uEdge * edge_ * 2.2;\n#include <opaque_fragment>');
    };
    depth.onBeforeCompile = (s) => { Object.assign(s.uniforms, this.u); s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${VERT_PARS}`).replace('#include <begin_vertex>', 'vec3 transformed, aNn; athlete(transformed, aNn);'); };
    this.body = new T.Mesh(g, mat); this.body.customDepthMaterial = depth; this.body.castShadow = this.body.receiveShadow = true; this.body.frustumCulled = false;
    this.scene.add(this.body);
    this.start();
  }

  /** softboxes and the coloured bounce of the studio walls, turned into reflections */
  private env(tier: Tier): T.Texture {
    const hit = this.envs.get(tier); if (hit) return hit;
    const w = WORLDS[tier], s = new T.Scene(), box = (c: string, k: number, p: V3, z: V3) => { const m = new T.Mesh(new T.BoxGeometry(...z), new T.MeshBasicMaterial({ color: hex(c).multiplyScalar(k) })); m.position.set(...p); m.lookAt(0, 0, 0); s.add(m); };
    s.background = hex(w.bg).multiplyScalar(tier === 'max' ? 0.6 : 0.55);
    const m = w.metal;
    box('#ffffff', 9, [-5, 4.2, 4], [4.2, 4.2, 0.1]); box('#fff4e6', m ? 13 : 6, [6, 2.6, -2.2], [1.3, 6, 0.1]); box('#ffffff', m ? 7 : 3, [-5.4, 1.6, -4], [1.0, 6, 0.1]); box('#ffffff', 5, [0, 8, 0], [5, 2.6, 0.1]);
    box(w.hi, tier === 'max' ? 1.6 : 1.5, [0, -5, 0], [14, 14, 0.1]); if (m) box('#000000', 0, [0, 0.4, 7], [2.2, 5, 0.1]);
    const tex = this.pmrem.fromScene(s, 0.03).texture; this.envs.set(tier, tex); return tex;
  }

  private paint(tier: Tier, slot: 0 | 1) {
    const w = WORLDS[tier], g = (k: string) => (this.u[k]!.value as T.Color[])[slot]!;
    g('uBody').set(w.body); g('uKit').set(this.kitC ?? w.kit); g('uPaint').set(this.inkC ?? w.paint); (this.u.uMat!.value as T.Vector4[])[slot]!.set(w.rough, w.metal, w.dent, w.grain);
    if (slot === 0) return;
    this.scene.environment = this.env(tier); this.scene.environmentIntensity = w.env; this.key.intensity = w.key;
    const f = this.floor.material as T.ShadowMaterial; f.color.set(w.shade); f.opacity = tier === 'max' ? 0.9 : 0.5; (this.u.uEdge!.value as T.Color).set(w.big);
    this.set.traverse((o) => { if (o instanceof T.Mesh && !o.userData.own) (o.material as T.MeshStandardMaterial).color.set(o.userData.steel ? '#2a2422' : tier === 'max' ? '#3a3226' : w.hi); });
  }

  /** `sweep` turns the old material into the new one from the feet up */
  setTier(tier: Tier, sweep = false) {
    if (tier === this.tier && !sweep) return;
    this.paint(sweep ? this.tier : tier, 0); this.tier = tier; this.paint(tier, 1); this.wipeT = sweep ? 0 : 1; this.u.uWipe!.value = this.wipeT; this.kick();
  }
  /** shorts, band and shoes; the colour of worked muscles; a training top */
  setWardrobe(top: boolean, kit: string | null = null, ink: string | null = null) { this.u.uTop!.value = top ? 1 : 0; if (kit !== this.kitC || ink !== this.inkC) { this.kitC = kit; this.inkC = ink; this.paint(this.tier, 1); if (this.wipeT >= 1) this.paint(this.tier, 0); } }

  resize(w: number, h: number) {
    this.W = w; this.H = h; this.dpr = Math.min(devicePixelRatio || 1, 2) * (this.slow > 1 ? 0.6 : this.slow ? 0.78 : 1);
    this.gl.setPixelRatio(this.dpr); this.gl.setSize(w, h, false); this.cam.aspect = w / h; this.aim(this.shot, true); this.kick();
  }

  /** a solid box that cracks along uneven cuts */
  private block(kind: 'steel' | 'chrome' | 'gold'): T.Group {
    const g = new T.Group(), [c, r] = ({ steel: ['#aab2bd', 0.42], chrome: ['#e6ecf3', 0.07], gold: ['#f0ae35', 0.17] } as const)[kind], m = new T.MeshStandardMaterial({ color: c, roughness: r, metalness: kind === 'steel' ? 0.55 : 1 });
    let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647), cut = (n: number) => { const a = [0]; for (let i = 1; i < n; i++) a.push(i / n + (rnd() - 0.5) * 0.17); a.push(1); return a.map((v) => (v - 0.5) * 0.9); };
    this.bits = []; const X = cut(4), Y = cut(4), Z = cut(3);
    for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) for (let k = 0; k < 3; k++) {
      const s: V3 = [X[i + 1]! - X[i]!, Y[j + 1]! - Y[j]!, Z[k + 1]! - Z[k]!], o: V3 = [(X[i]! + X[i + 1]!) / 2, (Y[j]! + Y[j + 1]!) / 2 + 0.45, (Z[k]! + Z[k + 1]!) / 2], b = new T.Mesh(new RoundedBoxGeometry(s[0], s[1], s[2], 2, 0.006), m);
      b.position.set(...o); b.castShadow = b.receiveShadow = true; b.userData.own = true; g.add(b);
      this.bits.push({ m: b, o, v: [o[0] * 7 + (rnd() - 0.5) * 2, 1.6 + o[1] * 3.4 + rnd() * 1.6, o[2] * 7 + (rnd() - 0.2) * 2.4], r: [rnd() - 0.5, rnd() - 0.5, rnd() - 0.5] });
    }
    return g;
  }
  private crack(dt: number) {
    const hits = this.shot.beat ?? 0, t = this.clock - this.beatAt, jolt = hits ? Math.exp(-t * 8) : 0;
    this.set.rotation.set(0, 0, hits < 3 ? Math.sin(t * 52) * jolt * 0.05 * hits : 0); this.set.position.y = hits < 3 ? Math.abs(Math.sin(t * 20)) * jolt * 0.05 * hits : 0;
    for (const b of this.bits) {
      if (hits < 3) { const e = hits * 0.028 + jolt * 0.02 * hits; b.m.position.set(b.o[0] * (1 + e), 0.45 + (b.o[1] - 0.45) * (1 + e), b.o[2] * (1 + e)); b.m.rotation.set(b.r[0] * hits * 0.07, b.r[1] * hits * 0.07, b.r[2] * hits * 0.07); continue; }
      b.v[1] -= 9.8 * dt; b.m.position.x += b.v[0] * dt; b.m.position.y += b.v[1] * dt; b.m.position.z += b.v[2] * dt; b.m.rotation.x += b.r[0] * 14 * dt; b.m.rotation.y += b.r[1] * 14 * dt; b.m.rotation.z += b.r[2] * 14 * dt;
      if (b.m.position.y < 0.09) { b.m.position.y = 0.09; b.v[1] *= -0.32; b.v[0] *= 0.72; b.v[2] *= 0.72; for (const i of [0, 1, 2] as const) b.r[i] *= 0.55; }
    }
  }

  private props(pose: PoseKey): T.Group {
    if (pose === 'block') return this.block(this.shot.block ?? 'steel');
    const g = new T.Group(), w = WORLDS[this.tier], mat = new T.MeshStandardMaterial({ color: this.tier === 'max' ? '#3a3226' : w.hi, roughness: 0.85 }), dark = new T.MeshStandardMaterial({ color: '#2a2422', roughness: 0.35, metalness: 0.7 });
    const add = (geo: T.BufferGeometry, p: V3, m: T.Material = mat) => { const o = new T.Mesh(geo, m); o.position.set(...p); o.castShadow = o.receiveShadow = true; o.userData.steel = m === dark; g.add(o); return o; };
    const box = (x: number, y: number, z: number, p: V3, m?: T.Material) => add(new RoundedBoxGeometry(x, y, z, 4, Math.min(0.018, x / 3, y / 3, z / 3)), p, m);
    const rod = (len: number, r: number, p: V3, ax: 'x' | 'y' | 'z') => { const o = add(new T.CapsuleGeometry(r, len, 6, 20), p, dark); if (ax === 'x') o.rotation.z = Math.PI / 2; if (ax === 'z') o.rotation.x = Math.PI / 2; };
    if (pose === 'thinker') { box(0.62, 0.44, 0.52, [0, 0.22, -0.14]); return g; }
    if (isStatue(pose)) return g;
    for (const p of ANIMS[pose].props) {
      if (p.k === 'wall') { const b = p.side === -1; box(1.5, 2.1, 0.12, [0, 1.05, p.x + (b ? -0.075 : 0.105)]); }
      else if (p.k === 'wallBack') box(1.7, 2.1, 0.12, [0, 1.05, -0.215]);
      else if (p.k === 'door') { for (const s of [-1, 1]) box(0.10, 2.1, 0.16, [s * (p.x + 0.06), 1.05, -0.12]); box(1.24, 0.10, 0.16, [0, 2.13, -0.12]); }
      else if (p.k === 'chair' && p.soft) add(new RoundedBoxGeometry(0.42, p.h, p.w * 0.8, 6, p.w * 0.35), [0, p.h / 2, p.x + p.w * 0.6]);
      else if (p.k === 'chair') box(0.52, p.h, p.w, [0, p.h / 2, p.x + p.w / 2]);
      else if (p.k === 'table') box(pose === 'rowTable' ? 1.1 : 0.9, pose === 'rowTable' ? 0.05 : p.h, p.x1 - p.x0, [0, pose === 'rowTable' ? p.h : p.h / 2, (p.x0 + p.x1) / 2]);
      else if (p.k === 'bar') { if (pose === 'dip') for (const s of [-1, 1]) rod(1.0, 0.02, [s * 0.25, p.y, 0.03], 'z'); else rod(p.x1 - p.x0 + 0.3, 0.0165, [0, p.y, 0.02], 'x'); }
      else if (p.k === 'rig') rod(1.5, 0.0165, [0, p.y, p.to], 'x');
      else if (p.k === 'backpack') {
        const bag = new T.Group(), put = (o: T.Object3D) => { bag.add(o); return o; };
        put(box(0.30, 0.38, 0.17, [0, -0.29, 0])); put(box(0.23, 0.17, 0.06, [0, -0.36, 0.10])); const strap = put(add(new T.TorusGeometry(0.055, 0.011, 8, 24, Math.PI), [0, -0.10, 0], dark)); strap.scale.y = 1.7;
        g.add(bag); g.userData.held = [{ o: bag, of: 'hands' }];
      }
      else if (p.k === 'towel') { const cloth = new T.MeshStandardMaterial({ color: '#f4efe6', roughness: 0.95 }); g.userData.held = [0, 1].map((side) => ({ o: add(new T.CylinderGeometry(0.016, 0.022, 1, 10), [0, 0, 0], cloth), of: side })); }
      else if (p.k === 'post') rod(0.7, 0.025, [0, 0.05, p.x - 0.35], 'x');
    }
    if (pose === 'rowTable') box(1.1, 0.72, 0.07, [0, 0.36, -0.52]);
    return g;
  }

  /** go to a new shot; the pose and the camera both travel */
  show(shot: Shot) {
    if (shot.pose !== this.shot.pose || shot.block !== this.shot.block || (shot.pose === 'block' && !shot.beat && this.shot.beat)) {
      this.from = this.last; this.mixAt = this.clock; this.phase = 0; this.spinYaw = 0; this.spinV = 0;
      this.set.traverse((o) => { if (o instanceof T.Mesh) { o.geometry.dispose(); } }); this.scene.remove(this.set); this.shot = shot; this.set = this.props(shot.pose); this.scene.add(this.set);
    }
    if (shot.beat !== this.shot.beat || shot.pose !== this.beatPose) { this.beatAt = shot.beat ? this.clock : -99; this.beatPose = shot.pose; }
    this.shot = shot; this.musTo = this.mask(shot.muscles); this.canvas.style.visibility = shot.hidden ? 'hidden' : 'visible'; this.aim(shot, this.seen < 6); this.kick();
  }
  private mask(m: Shot['muscles']) { const a = new Array(16).fill(0); for (const k in m) { const i = MUSCLE_ID[k as Muscle]; if (i) a[i] = m[k as Muscle] ?? 0; } return a; }

  private frameFor(shot: Shot, W: number, H: number) {
    const h = isStatue(shot.pose) ? {} : HINTS[shot.pose] ?? {}, yaw = shot.yaw ?? h.yaw ?? (isStatue(shot.pose) ? 0 : ANIMS[shot.pose].view === 'front' ? 18 : 58), pitch = shot.pitch ?? h.pitch ?? (isStatue(shot.pose) ? 2 : 7);
    const [x0, y0, x1, y1] = shot.rect ?? [0.06, 0.12, 0.94, 0.8], pts: V3[] = [];
    const span = isStatue(shot.pose) ? 2.5 : ANIMS[shot.pose].dur, N = 9;
    for (let i = 0; i < N; i++) pts.push(...solveBones(moment(shot.pose, shot.still !== undefined ? shot.still * span : (i / N) * span, this.posture), new Float32Array(NB * 8)).joints);
    const a = yaw * Math.PI / 180, b = pitch * Math.PI / 180, R: V3 = [Math.cos(a), 0, -Math.sin(a)], U: V3 = [-Math.sin(a) * Math.sin(b), Math.cos(b), -Math.cos(a) * Math.sin(b)];
    const dot = (p: V3, q: V3) => p[0] * q[0] + p[1] * q[1] + p[2] * q[2], big = [Infinity, -Infinity, Infinity, -Infinity];
    let use = pts; if (shot.pose === 'block') { use = []; for (const x of [-0.45, 0.45]) for (const y of [0, 0.9]) for (const z of [-0.45, 0.45]) use.push([x, y, z]); }
    if (shot.focus === 'bust') { const hd = pts[3]!; use = [[hd[0] - 0.24, hd[1] + 0.02, hd[2]], [hd[0] + 0.24, hd[1] - 0.52, hd[2]]]; }
    else if (shot.focus === 'torso') use = [[-0.36, 1.78, 0], [0.36, 0.86, 0]];
    else if (shot.focus === 'legs') use = [[-0.32, 1.02, 0], [0.32, 0.0, 0]];
    /* fit what the lens really sees: near hands and feet look bigger, so measure in the picture and correct a few times */
    const pad = shot.focus ? 0 : 0.075, ty = Math.tan(this.cam.fov * Math.PI / 360), tx = ty * W / H, F: V3 = [Math.sin(a) * Math.cos(b), Math.sin(b), Math.cos(a) * Math.cos(b)];
    const c: V3 = [0, 0, 0]; for (const p of use) for (const i of [0, 1, 2] as const) c[i] += p[i] / use.length;
    let d = 5;
    for (let n = 0; n < 7; n++) {
      big[0] = big[2] = Infinity; big[1] = big[3] = -Infinity;
      for (const p of use) { const q: V3 = [p[0] - c[0], p[1] - c[1], p[2] - c[2]], z = Math.max(0.4, d - dot(q, F)), r = dot(q, R), u = dot(q, U);
        big[0] = Math.min(big[0]!, (r - pad) / (z * tx)); big[1] = Math.max(big[1]!, (r + pad) / (z * tx)); big[2] = Math.min(big[2]!, (u - pad * 0.7) / (z * ty)); big[3] = Math.max(big[3]!, (u + pad * 0.8) / (z * ty)); }
      const mx = (big[0]! + big[1]!) / 2 * d * tx, my = (big[2]! + big[3]!) / 2 * d * ty; for (const i of [0, 1, 2] as const) c[i] += R[i] * mx + U[i] * my;
      d *= Math.max((big[1]! - big[0]!) / (2 * (x1 - x0)), (big[3]! - big[2]!) / (2 * (y1 - y0)));
    }
    return { yaw, pitch, d: d / (shot.zoom ?? 1), x: c[0], y: c[1], z: c[2], ox: 0.5 - (x0 + x1) / 2, oy: 0.5 - (y0 + y1) / 2 };
  }
  private aim(shot: Shot, now: boolean) { this.to = this.frameFor(shot, this.W, this.H); if (now) this.c = { ...this.to }; }
  private place(c: Stage['c'], W: number, H: number, cam = this.cam) {
    const a = (c.yaw + this.spinYaw + this.tilt.x) * Math.PI / 180, b = (c.pitch + this.tilt.y) * Math.PI / 180;
    cam.position.set(c.x + Math.sin(a) * Math.cos(b) * c.d, c.y + Math.sin(b) * c.d, c.z + Math.cos(a) * Math.cos(b) * c.d); cam.lookAt(c.x, c.y, c.z);
    cam.setViewOffset(W, H, c.ox * W, c.oy * H, W, H);
    /* key light from the camera's upper left, rim from behind on the right */
    const k = a - 0.85, r = a + 2.45; this.key.target.position.set(c.x, 0.7, c.z); this.key.position.set(c.x + Math.sin(k) * 3.4, 5.0, c.z + Math.cos(k) * 3.4); this.rim.target.position.set(c.x, 0.9, c.z); this.rim.position.set(c.x + Math.sin(r) * 4, 2.6, c.z + Math.cos(r) * 4);
  }
  /** a bag hangs from both hands, a towel runs from each hand to the front foot */
  private hold(hands: [V3, V3], feet: [V3, V3]) {
    const held = this.set.userData.held as { o: T.Object3D; of: 'hands' | number }[] | undefined; if (!held) return;
    const foot = feet[0][2] > feet[1][2] ? feet[0] : feet[1];
    for (const h of held) {
      if (h.of === 'hands') { h.o.position.set((hands[0][0] + hands[1][0]) / 2, (hands[0][1] + hands[1][1]) / 2, (hands[0][2] + hands[1][2]) / 2); continue; }
      const a = new T.Vector3(...hands[h.of as 0 | 1]), b = new T.Vector3(foot[0] + (h.of ? -0.04 : 0.04), Math.max(0.03, foot[1] - 0.06), foot[2] + 0.06), d = b.clone().sub(a);
      h.o.position.copy(a).addScaledVector(d, 0.5); h.o.scale.set(1, d.length(), 1); h.o.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), d.normalize());
    }
  }
  private write(m: Moment) { const s = solveBones(m, this.dq); this.hold(s.hands, s.feet); const q = this.u.uDQ!.value as T.Vector4[]; for (let i = 0; i < NB * 2; i++) q[i]!.fromArray(this.dq, i * 4); }

  private at(): Moment {
    const s = this.shot, span = isStatue(s.pose) ? 1 : ANIMS[s.pose].dur, t = s.beat !== undefined ? Math.min(0.999, (this.clock - this.beatAt) / Math.min(1.5, span * 0.45)) * span : s.still !== undefined ? s.still * span : this.phase, m = moment(s.pose, t, this.posture), k = this.from ? (this.clock - this.mixAt) / 0.62 : 1;
    if (k >= 1) { this.from = null; return m; }
    return blend(this.from!, m, 1 - (1 - k) ** 3);
  }

  private tick = (now: number) => {
    this.raf = requestAnimationFrame(this.tick);
    const raw = (now - this.prev) / 1000, dt = Math.min(raw, 0.05); 
    if ((this.shot.hidden || this.away) && !this.jobs.length) { this.prev = now; return; }
    this.prev = now; this.clock += dt; this.phase += dt * (this.shot.speed ?? 1); if (this.body) this.body.visible = this.shot.pose !== 'block'; if (this.shot.pose === 'block') this.crack(dt);
    if (raw < 0.2 && this.slow < 2) { this.heavy = raw > 0.03 ? this.heavy + 1 : Math.max(0, this.heavy - 1); if (this.heavy > 45) { this.slow++; this.heavy = 0; this.resize(this.W, this.H); if (this.slow === 2) this.key.shadow.mapSize.set(768, 768); } }
    if (this.jobs.length) this.still(this.jobs.shift()!);
    if (this.body && this.seen < 6) this.seen++;
    /* the camera keeps real time, so a slow phone gets there just as soon */
    const e = 1 - Math.exp(-Math.min(raw, 0.4) * 5.2), c = this.c; for (const k in c) { const q = k as keyof typeof c; c[q] += (this.to[q] - c[q]) * e; }
    this.tilt.x += (this.tilt.tx - this.tilt.x) * e; this.tilt.y += (this.tilt.ty - this.tilt.y) * e;
    if (!this.dragging) { this.spinYaw += this.spinV * dt; this.spinV *= Math.exp(-dt * 2.2); if (!this.shot.spin) this.spinYaw *= Math.exp(-dt * 4); }
    for (let i = 1; i < 16; i++) this.musNow[i] += (this.musTo[i] - this.musNow[i]) * e;
    this.u.uMus!.value = this.musNow; this.u.uCarve!.value = this.carve; this.u.uBreath!.value = 0.0035 + 0.0035 * Math.sin(this.clock * 1.55);
    if (this.wipeT < 1) { this.wipeT = Math.min(1, this.wipeT + dt / 1.9); this.u.uWipe!.value = this.wipeT; }
    this.last = this.at(); this.write(this.last); this.place(c, this.W, this.H); this.gl.render(this.scene, this.cam); this.onFrame?.();
  };
  private heavy = 0; private seen = 0;
  private start() { this.prev = performance.now(); cancelAnimationFrame(this.raf); this.raf = requestAnimationFrame(this.tick); document.addEventListener('visibilitychange', this.vis); }
  private vis = () => { cancelAnimationFrame(this.raf); if (!document.hidden) { this.prev = performance.now(); this.raf = requestAnimationFrame(this.tick); } };
  private kick() { /* the loop always runs while visible */ }

  /** draw one still picture with the shared renderer, before this frame's main picture */
  private still(j: Stage['jobs'][number]) {
    const keep = { tier: this.tier, set: this.set, mus: this.musNow, wipe: this.u.uWipe!.value, shot: this.shot, tilt: this.tilt, spin: this.spinYaw }, k = this.dpr, w = Math.min(j.w, this.W * k), h = Math.min(j.h, this.H * k);
    this.shot = j.shot; this.tilt = { x: 0, y: 0, tx: 0, ty: 0 }; this.spinYaw = 0;
    if (j.tier !== this.tier) { this.tier = j.tier; this.paint(j.tier, 1); this.u.uWipe!.value = 1; }
    this.scene.remove(keep.set); this.set = this.props(j.shot.pose); this.scene.add(this.set);
    this.u.uMus!.value = this.mask(j.shot.muscles); this.u.uCarve!.value = this.carve;
    const cam = new T.PerspectiveCamera(this.cam.fov, w / h, 0.1, 60); this.body!.visible = true; this.write(moment(j.shot.pose, (j.shot.still ?? 0.5) * (isStatue(j.shot.pose) ? 1 : ANIMS[j.shot.pose].dur), 1)); this.place(this.frameFor({ rect: [0.05, 0.05, 0.95, 0.95], ...j.shot }, w, h), w, h, cam);
    this.gl.setViewport(0, 0, w / k, h / k); this.gl.setScissor(0, 0, w / k, h / k); this.gl.setScissorTest(true); this.gl.clear(); this.gl.render(this.scene, cam);
    const out = document.createElement('canvas'); out.width = w; out.height = h; out.getContext('2d')!.drawImage(this.canvas, 0, this.canvas.height - h, w, h, 0, 0, w, h);
    this.gl.setScissorTest(false); this.gl.setViewport(0, 0, this.W, this.H);
    this.set.traverse((o) => { if (o instanceof T.Mesh) o.geometry.dispose(); }); this.scene.remove(this.set); this.set = keep.set; this.scene.add(keep.set); this.shot = keep.shot; this.tilt = keep.tilt; this.spinYaw = keep.spin;
    if (j.tier !== keep.tier) { this.tier = keep.tier; this.paint(keep.tier, 1); this.u.uWipe!.value = keep.wipe; }
    j.done(out);
  }
  picture(shot: Shot, w: number, h: number, tier: Tier = this.tier): Promise<HTMLCanvasElement> { return new Promise((done) => this.jobs.push({ shot, tier, w: Math.round(w), h: Math.round(h), done })); }

  private dragging = false; private beatAt = -99; private beatPose: PoseKey | null = null;
  drag(dx: number, dt: number) { this.dragging = true; const v = -dx * 0.55; this.spinYaw += v; this.spinV = dt > 0 ? v / dt : 0; }
  release() { this.dragging = false; this.spinV = Math.max(-420, Math.min(420, this.spinV)); }
  lean(x: number, y: number) { this.tilt.tx = x; this.tilt.ty = y; }
  dispose() { cancelAnimationFrame(this.raf); this.sight.disconnect(); document.removeEventListener('visibilitychange', this.vis); this.gl.dispose(); }
}

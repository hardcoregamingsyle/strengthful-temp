import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import type { Tier } from '../../types';
import { DemoFigure } from '../figure';
import { isStatue } from './rig';
import type { Shot, Stage } from './stage';
import { WORLDS } from './worlds';
export type { Shot } from './stage';
export { WORLDS, WORLD_ORDER } from './worlds';

let stage: Stage | null = null, failed = false;
const waiting: ((s: Stage) => void)[] = [];
const whenReady = (f: (s: Stage) => void) => { if (stage) f(stage); else waiting.push(f); };

/** Screens stack their shots; the newest one on screen wins. */
const shots: { shot: Shot }[] = [];
const watchers = new Set<() => void>();
const direct = () => { const top = shots.at(-1); whenReady((s) => s.show(shots.at(-1)?.shot ?? { pose: 'stand', hidden: true })); watchers.forEach((w) => w()); return top; };
export function useShot(shot: Shot | null) {
  const entry = useRef<{ shot: Shot } | null>(null), key = JSON.stringify(shot);
  useLayoutEffect(() => {
    if (!shot) return;
    const e = { shot }; entry.current = e; shots.push(e); direct();
    return () => { shots.splice(shots.indexOf(e), 1); entry.current = null; queueMicrotask(direct); };
  }, [!shot]);
  useLayoutEffect(() => { if (entry.current && shot) { entry.current.shot = shot; direct(); } }, [key]);
}

export interface Look { tier: Tier; carve: number; posture: number; top: boolean; kit?: string; paint?: string }
let look: Look = { tier: 'white', carve: 1, posture: 1, top: false }, dressed = false, borrowed: Tier | null = null, shown: Tier = 'white';
/** Material, muscle definition and posture of the statue. A new material sweeps up the body. */
export function dress(next: Look) {
  look = next; const tier = borrowed ?? next.tier, change = dressed && tier !== shown; shown = tier; dressed = true;
  document.documentElement.dataset.tier = tier; document.querySelector('meta[name=theme-color]')?.setAttribute('content', WORLDS[tier].bg);
  whenReady((s) => { s.carve = borrowed ? 1 : look.carve; s.posture = look.posture; s.setWardrobe(look.top, look.kit ?? null, look.paint ?? null); s.setTier(tier, change); });
}
/** Show another material for a moment (rank-ups, the opening). null gives the person their own back. */
export function borrow(tier: Tier | null) { borrowed = tier; dress(look); }

export function StageLayer() {
  const canvas = useRef<HTMLCanvasElement>(null), box = useRef<HTMLDivElement>(null), [flat, setFlat] = useState(false);
  useEffect(() => {
    let dead = false, off = () => {};
    void (async () => {
      try {
        const { Stage } = await import('./stage'); if (dead) return;
        const s = new Stage(canvas.current!); await s.ready; if (dead) { s.dispose(); return; }
        const size = () => { const r = box.current!.getBoundingClientRect(); s.resize(r.width, r.height); };
        stage = s; size(); waiting.splice(0).forEach((f) => f(s)); if (!shots.length) direct();
        const turn = (e: DeviceOrientationEvent) => { if (e.gamma !== null) s.lean(Math.max(-7, Math.min(7, e.gamma * 0.22)), Math.max(-3, Math.min(3, ((e.beta ?? 45) - 45) * 0.08))); };
        const point = (e: PointerEvent) => { if (e.pointerType === 'mouse') s.lean((e.clientX / innerWidth - 0.5) * 9, (e.clientY / innerHeight - 0.5) * 3); };
        addEventListener('resize', size); addEventListener('deviceorientation', turn); addEventListener('pointermove', point);
        off = () => { removeEventListener('resize', size); removeEventListener('deviceorientation', turn); removeEventListener('pointermove', point); stage = null; s.dispose(); };
      } catch (e) { console.warn('3D is not available here', e); failed = true; setFlat(true); }
    })();
    return () => { dead = true; off(); };
  }, []);
  return (
    <>
      <div className="world" aria-hidden />
      <div className="studio" ref={box}>
        <div className="behind" id="behind" />
        {flat ? <Flat /> : <canvas ref={canvas} aria-hidden />}
      </div>
    </>
  );
}

/** Phones without WebGL still get the drawn demonstration. */
function Flat() {
  const [, tick] = useState(0); useEffect(() => { const w = () => tick((n) => n + 1); watchers.add(w); return () => { watchers.delete(w); }; }, []);
  const s = shots.at(-1)?.shot; if (!s || s.hidden || isStatue(s.pose)) return null;
  const [l, t, r, b] = s.rect ?? [0.06, 0.12, 0.94, 0.8];
  return <div style={{ position: 'absolute', left: `${l * 100}%`, top: `${t * 100}%`, width: `${(r - l) * 100}%`, height: `${(b - t) * 100}%` }}><DemoFigure anim={s.pose} /></div>;
}

/** Type that stands behind the statue. */
export function Behind({ children }: { children: ReactNode }) {
  const [el, setEl] = useState<HTMLElement | null>(null);
  useLayoutEffect(() => setEl(document.getElementById('behind')), []);
  return el ? createPortal(children, el) : null;
}
/** Poster lettering sized to fill the width. `top` and `h` are fractions of the screen height. */
export function Mega({ children, top = 0.16, h = 0.4, weight = 900, fill = 0.95, style, k }: { children: string | number; top?: number; h?: number; weight?: number; fill?: number; style?: CSSProperties; k?: string | number }) {
  const ref = useRef<HTMLDivElement>(null), text = String(children);
  useLayoutEffect(() => {
    const el = ref.current; if (!el) return;
    const fit = () => {
      const box = el.parentElement!.getBoundingClientRect(); el.style.fontSize = '200px'; el.style.transform = 'none';
      const range = document.createRange(); range.selectNodeContents(el); const w = range.getBoundingClientRect().width || 1;
      const size = Math.min(200 * box.width * fill / w, box.height * h / 0.70), sy = Math.min(1.42, Math.max(1, (box.height * h) / (size * 0.70)));
      el.style.fontSize = `${size}px`; el.style.top = `${box.height * top}px`; el.style.transform = `scaleY(${sy})`;
    };
    fit(); void document.fonts?.ready.then(fit); void document.fonts?.load('900 40px Archivo').then(fit); addEventListener('resize', fit); return () => removeEventListener('resize', fit);
  }, [text.length, top, h, fill, text.length > 2 ? text : 0]);
  return <div ref={ref} key={k} className="mega" style={{ fontWeight: weight, ...style }}>{text}</div>;
}
export const Words = ({ children, ...p }: { children: string; top?: number; h?: number; fill?: number }) => <Mega {...p}>{children.toUpperCase()}</Mega>;

/** The gap in a screen where the statue is seen. Drag to turn it, tap to poke it. */
export function Pad({ onTap, style }: { onTap?: () => void; style?: CSSProperties }) {
  const g = useRef<{ x: number; t: number; far: number } | null>(null);
  return (
    <div className="pad" style={style}
      onPointerDown={(e) => { g.current = { x: e.clientX, t: performance.now(), far: 0 }; }}
      onPointerMove={(e) => { const s = g.current; if (!s) return; const n = performance.now(), dx = e.clientX - s.x; s.far += Math.abs(dx); if (s.far > 6) { e.currentTarget.setPointerCapture(e.pointerId); stage?.drag(-dx, (n - s.t) / 1000); } s.x = e.clientX; s.t = n; }}
      onPointerUp={() => { if (g.current && g.current.far < 7) onTap?.(); g.current = null; stage?.release(); }}
      onPointerCancel={() => { g.current = null; stage?.release(); }} />
  );
}

const cache = new Map<string, HTMLCanvasElement>();
/** A still picture of the statue, for lists. */
export function Still({ shot, w = 84, h = w, tier, style, className = '' }: { shot: Shot; w?: number | string; h?: number | string; tier?: Tier; style?: CSSProperties; className?: string }) {
  const ref = useRef<HTMLDivElement>(null), key = JSON.stringify([shot, tier ?? shown, w, h, look.carve.toFixed(1), look.kit, look.paint]);
  useEffect(() => {
    const el = ref.current; if (!el || failed) return; let live = true;
    const put = (c: HTMLCanvasElement) => { if (!live) return; const o = document.createElement('canvas'); o.width = c.width; o.height = c.height; o.getContext('2d')!.drawImage(c, 0, 0); el.replaceChildren(o); };
    const hit = cache.get(key); if (hit) { put(hit); return () => { live = false; }; }
    const io = new IntersectionObserver((es) => {
      if (!es.some((x) => x.isIntersecting)) return; io.disconnect();
      const r = el.getBoundingClientRect(), k = Math.min(devicePixelRatio || 1, 2);
      whenReady((s) => { if (live) void s.picture(shot, r.width * k, r.height * k, tier).then((c) => { cache.set(key, c); put(c); }); });
    }, { rootMargin: '200px' });
    io.observe(el); return () => { live = false; io.disconnect(); };
  }, [key]);
  return <div ref={ref} aria-hidden className={`still ${className}`} data-tier={tier} style={{ width: w, height: h, ...style }}>{failed && !isStatue(shot.pose) && <DemoFigure anim={shot.pose} playing={false} />}</div>;
}
/** Try colours on without owning them. null puts the person's own back. */
export function dressUp(o: { kit?: string; paint?: string } | null) { whenReady((s) => s.setWardrobe(look.top, o?.kit ?? look.kit ?? null, o?.paint ?? look.paint ?? null)); }

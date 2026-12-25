import { useEffect, useRef } from 'react';

export type BurstKind = 'chalk' | 'spark' | 'gold' | 'confetti' | 'flame';
interface Bit { x: number; y: number; vx: number; vy: number; r: number; life: number; max: number; color: string; kind: BurstKind; a: number; va: number }

let bits: Bit[] = [];
let kick: (() => void) | null = null;
const PLATES = ['#E5343D', '#3576E8', '#F5B700', '#2FA35F', '#F3F1EA'];

/** Particles at a screen position. Defaults to the middle of the screen. */
export function burst(kind: BurstKind, x = innerWidth / 2, y = innerHeight * 0.42, amount = 1, colors?: string[]) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const n = Math.round({ chalk: 26, spark: 18, gold: 44, confetti: 90, flame: 34 }[kind] * amount);
  for (let i = 0; i < n && bits.length < 420; i++) {
    const a = kind === 'flame' ? -Math.PI / 2 + (Math.random() - 0.5) * 1.1 : Math.random() * Math.PI * 2;
    const s = { chalk: 2.6, spark: 6, gold: 7.5, confetti: 10, flame: 5 }[kind] * (0.25 + Math.random());
    const pal = colors ?? { chalk: ['#F3F1EA', '#CFCDC6'], spark: ['#F5B700', '#F3F1EA'], gold: ['#F5B700', '#FFE08A', '#FFF6D6'], confetti: PLATES, flame: ['#F5B700', '#E5343D', '#FF8A3C'] }[kind];
    bits.push({
      x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - (kind === 'confetti' ? 7 : kind === 'chalk' ? 0.6 : 2),
      r: { chalk: 9, spark: 2.6, gold: 4, confetti: 6, flame: 6 }[kind] * (0.5 + Math.random()),
      life: 0, max: { chalk: 46, spark: 34, gold: 62, confetti: 120, flame: 44 }[kind] * (0.6 + Math.random() * 0.7),
      color: pal[(Math.random() * pal.length) | 0], kind, a: Math.random() * 6, va: (Math.random() - 0.5) * 0.3,
    });
  }
  kick?.();
}

function move(b: Bit) {
  b.life++; b.x += b.vx; b.y += b.vy; b.a += b.va;
  if (b.kind === 'chalk') { b.vx *= 0.93; b.vy = b.vy * 0.93 - 0.015; b.r *= 1.018; }
  else if (b.kind === 'flame') { b.vy *= 0.96; b.vx *= 0.95; b.r *= 0.975; }
  else { b.vx *= 0.985; b.vy += b.kind === 'confetti' ? 0.24 : 0.2; }
}

/** Wipes the air clean, for example when another screen opens. */
export function settle() { for (const b of bits) b.life = Math.max(b.life, b.max - 10); }

export function ParticleHost() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current!, g = c.getContext('2d')!;
    let id = 0, last = 0;
    const size = () => { const d = Math.min(2, devicePixelRatio || 1); c.width = innerWidth * d; c.height = innerHeight * d; g.setTransform(d, 0, 0, d, 0, 0); };
    size(); addEventListener('resize', size);
    const frame = (now: number) => {
      /* same flight time on a slow phone as on a fast one */
      const steps = Math.min(8, Math.max(1, Math.round((now - (last || now - 16.7)) / 16.7))); last = now;
      g.clearRect(0, 0, innerWidth, innerHeight);
      bits = bits.filter((b) => b.life < b.max && b.y < innerHeight + 40);
      for (let n = 1; n < steps; n++) for (const b of bits) move(b);
      for (const b of bits) {
        move(b);
        const k = Math.min(1, b.life / b.max);
        g.globalAlpha = b.kind === 'chalk' ? 0.34 * (1 - k) : 1 - k * k; g.fillStyle = b.color;
        if (b.kind === 'confetti') { g.save(); g.translate(b.x, b.y); g.rotate(b.a); g.fillRect(-b.r, -b.r * 0.5 * Math.cos(b.a * 2), b.r * 2, b.r * Math.cos(b.a * 2)); g.restore(); }
        else { g.beginPath(); g.arc(b.x, b.y, Math.max(0.1, b.r), 0, 7); g.fill(); }
      }
      g.globalAlpha = 1;
      id = bits.length ? requestAnimationFrame(frame) : 0; if (!id) last = 0;
    };
    kick = () => { if (!id) id = requestAnimationFrame(frame); };
    return () => { cancelAnimationFrame(id); removeEventListener('resize', size); kick = null; bits = []; };
  }, []);
  return <canvas ref={ref} aria-hidden style={{ position: 'fixed', inset: 0, width: '100%', height: '100%', pointerEvents: 'none', zIndex: 70 }} />;
}

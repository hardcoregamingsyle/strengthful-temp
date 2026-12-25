import { useEffect, useRef } from 'react';
import type { Outing } from './session';

const SPAN = 80;

/** The body's rhythm, drawn like an oscilloscope. The canvas takes its colour from CSS `color`. */
export function Scope({ o, color }: { o: Outing; color: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const data = useRef(o); data.current = o;
  useEffect(() => {
    const c = ref.current!, g = c.getContext('2d')!;
    const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
    let id = 0, scale = 4;
    const frame = (now: number) => {
      id = requestAnimationFrame(frame);
      const d = Math.min(2, devicePixelRatio || 1), W = c.clientWidth, H = c.clientHeight;
      if (c.width !== Math.round(W * d)) { c.width = Math.round(W * d); c.height = Math.round(H * d); }
      g.setTransform(d, 0, 0, d, 0, 0);
      g.clearRect(0, 0, W, H);
      g.strokeStyle = '#2d3137'; g.lineWidth = 1; g.beginPath();
      for (let x = W; x >= 0; x -= W / 8) { g.moveTo(x, 0); g.lineTo(x, H); }
      for (let i = 1; i < 4; i++) { g.moveTo(0, (H * i) / 4); g.lineTo(W, (H * i) / 4); }
      g.stroke();
      const { wave, waveAt, waveNew, paused } = data.current;
      const col = getComputedStyle(c).color;
      // slide the new samples in over the 200 ms until the next ones arrive
      const extra = Math.min(waveNew, Math.max(0, wave.length - SPAN));
      const k = calm || paused ? 1 : Math.min(1, (now - waveAt) / 200);
      const from = wave.length - SPAN - extra * (1 - k);
      let peak = 2.5;
      for (const v of wave) peak = Math.max(peak, Math.abs(v));
      scale += (peak - scale) * 0.08;
      const pts: [number, number][] = [];
      for (let i = Math.max(0, Math.floor(from)); i < wave.length && i <= from + SPAN + 1; i++) {
        pts.push([((i - from) / SPAN) * W, H / 2 - (wave[i] / scale) * H * 0.42]);
      }
      if (pts.length < 2) pts.splice(0, pts.length, [0, H / 2], [W, H / 2]);
      g.strokeStyle = col; g.lineJoin = 'round'; g.lineCap = 'round';
      const path = () => { g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); };
      path(); g.globalAlpha = 0.18; g.lineWidth = 14; g.stroke();
      path(); g.globalAlpha = 1; g.lineWidth = 4; g.stroke();
      const [x, y] = pts[pts.length - 1];
      g.fillStyle = col; g.beginPath(); g.arc(Math.min(x, W - 7), y, 7, 0, 7); g.fill();
    };
    id = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(id);
  }, []);
  return <canvas ref={ref} className="mv-scope" style={{ color }} role="img" aria-label="Live trace of your body's up and down rhythm" />;
}

import { useState } from 'react';
import type { BrainState } from '../../../types';
import { scoreOf, shortDate } from './common';

const W = 340, H = 180, L = 34, R = 10, T = 12, B = 26;

export function StrengthChart({ history }: { history: BrainState['history'] }) {
  const [pick, setPick] = useState<number | null>(null);
  const pts = history.map((h) => ({ t: h.t, v: scoreOf(h.ability) }));
  if (pts.length < 2) {
    return (
      <div>
        <p className="h3">{pts.length ? `Day one is on the board: ${pts[0].v.toFixed(1)}` : 'No points yet'}</p>
        <p className="small dim">Train on another day and your line starts here. Today becomes the mark to beat.</p>
      </div>
    );
  }
  const vals = pts.map((p) => p.v);
  let lo = Math.floor(Math.min(...vals) - 1), hi = Math.ceil(Math.max(...vals) + 1);
  lo = Math.max(0, lo); if ((hi - lo) % 2) hi++;
  const t0 = pts[0].t, t1 = pts[pts.length - 1].t;
  const x = (t: number) => L + ((t - t0) / Math.max(1, t1 - t0)) * (W - L - R);
  const y = (v: number) => T + (1 - (v - lo) / (hi - lo)) * (H - T - B);
  const i = pick ?? pts.length - 1;
  const p = pts[Math.min(i, pts.length - 1)];
  const diff = p.v - pts[0].v;
  const move = (e: React.PointerEvent<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const px = ((e.clientX - r.left) / r.width) * W;
    let best = 0;
    pts.forEach((q, k) => { if (Math.abs(x(q.t) - px) < Math.abs(x(pts[best].t) - px)) best = k; });
    setPick(best);
  };
  return (
    <div>
      <p className="row" style={{ alignItems: 'baseline' }} aria-live="polite">
        <span className="cast num" style={{ fontSize: 84, lineHeight: 0.8 }}>{p.v.toFixed(1)}</span>
        <span className="small dim">{shortDate(p.t)}, {diff >= 0.05 ? `${diff.toFixed(1)} above day one` : diff <= -0.05 ? `${(-diff).toFixed(1)} below day one` : 'level with day one'}</span>
      </p>
      <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="img" tabIndex={0} style={{ touchAction: 'pan-y', overflow: 'visible' }}
        aria-label={`Strength score from ${pts[0].v.toFixed(1)} on ${shortDate(t0)} to ${pts[pts.length - 1].v.toFixed(1)} on ${shortDate(t1)}`}
        onPointerDown={move} onPointerMove={move}
        onKeyDown={(e) => { if (e.key === 'ArrowLeft') setPick(Math.max(0, i - 1)); if (e.key === 'ArrowRight') setPick(Math.min(pts.length - 1, i + 1)); }}>
        {[lo, (lo + hi) / 2, hi].map((v) => (
          <g key={v}>
            <line x1={L} x2={W - R} y1={y(v)} y2={y(v)} stroke="var(--line)" strokeWidth="1" />
            <text x={L - 6} y={y(v) + 4} textAnchor="end" fontSize="12.5" fontWeight="600" fill="var(--faint)">{v}</text>
          </g>
        ))}
        <line x1={L} x2={W - R} y1={y(pts[0].v)} y2={y(pts[0].v)} stroke="var(--steel)" strokeWidth="1.5" strokeDasharray="4 5" />
        <text x={W - R} y={y(pts[0].v) + 13} textAnchor="end" fontSize="12.5" fontWeight="600" fill="var(--steel)">day one</text>
        <polyline points={pts.map((q) => `${x(q.t)},${y(q.v)}`).join(' ')} fill="none" stroke="var(--ink)" strokeWidth="6" strokeLinejoin="round" strokeLinecap="round" />
        {pick !== null && <line x1={x(p.t)} x2={x(p.t)} y1={T} y2={H - B} stroke="var(--chalk)" strokeWidth="1" opacity=".5" />}
        <circle cx={x(p.t)} cy={y(p.v)} r="10" fill="var(--pop)" stroke="none" />
        <text x={L} y={H - 6} fontSize="12.5" fontWeight="600" fill="var(--faint)">{shortDate(t0)}</text>
        <text x={W - R} y={H - 6} textAnchor="end" fontSize="12.5" fontWeight="600" fill="var(--faint)">{shortDate(t1)}</text>
      </svg>
      <p className="tiny dim">Strength score, 0 to 100. Touch the line to read a day.</p>
    </div>
  );
}

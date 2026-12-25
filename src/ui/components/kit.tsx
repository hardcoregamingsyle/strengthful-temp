import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { ButtonHTMLAttributes, CSSProperties, ReactNode } from 'react';
import type { Tier } from '../../types';
import { Icon, type IconName } from './icons';
import { sfx } from '../fx/sound';
import { buzz } from '../fx/haptics';
import { WORLDS } from '../stage/worlds';

export const TIER_COLOR = Object.fromEntries(Object.entries(WORLDS).map(([k, w]) => [k, w.bg])) as Record<Tier, string>;
export const TIER_INK = Object.fromEntries(Object.entries(WORLDS).map(([k, w]) => [k, w.ink])) as Record<Tier, string>;

const tap = () => { sfx('tap'); buzz('light'); };

type BtnProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  kind?: 'tier' | 'soft' | 'bare'; size?: 'sm' | 'md' | 'lg'; block?: boolean; icon?: IconName; silent?: boolean;
};
export function Btn({ kind = 'tier', size = 'md', block, icon, silent, className = '', children, onClick, ...p }: BtnProps) {
  return (
    <button type="button" {...p}
      className={`btn ${kind === 'tier' ? '' : kind} ${size === 'md' ? '' : size} ${block ? 'block' : ''} ${className}`}
      onClick={(e) => { if (!silent) tap(); onClick?.(e); }}>
      {icon && <Icon name={icon} size={size === 'lg' ? 24 : 20} />}{children}
    </button>
  );
}

export function IconBtn({ icon, label, onClick, size = 24, ...p }: { icon: IconName; label: string; size?: number } & ButtonHTMLAttributes<HTMLButtonElement>) {
  return <button type="button" className="iconbtn" aria-label={label} title={label} {...p} onClick={(e) => { tap(); onClick?.(e); }}><Icon name={icon} size={size} /></button>;
}

/** Page frame. `back` shows an arrow. `full` drops the room kept for the tab bar. */
export function Screen({ title, back, right, full, children, style }: {
  title?: ReactNode; back?: () => void; right?: ReactNode; full?: boolean; children: ReactNode; style?: CSSProperties;
}) {
  return (
    <main className={`screen ${full ? 'full' : ''}`} style={style}>
      {(title || back || right) && (
        <header className="topline">
          {back && <IconBtn icon="back" label="Back" onClick={back} style={{ marginLeft: -10 }} />}
          <h1 className="cast h1">{title}</h1>
          {right}
        </header>
      )}
      {children}
    </main>
  );
}

export function Sheet({ open, onClose, title, children }: { open: boolean; onClose: () => void; title?: ReactNode; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const prev = document.activeElement as HTMLElement | null;
    ref.current?.focus();
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    addEventListener('keydown', key);
    return () => { removeEventListener('keydown', key); prev?.focus?.(); };
  }, [open]);
  if (!open) return null;
  return (
    <>
      <div className="scrim" onClick={onClose} />
      <div className="sheet" role="dialog" aria-modal="true" tabIndex={-1} ref={ref} style={{ outline: 'none' }}>
        {title && <div className="row between"><h2 className="cast h2">{title}</h2><IconBtn icon="x" label="Close" onClick={onClose} style={{ marginRight: -10 }} /></div>}
        {children}
      </div>
    </>
  );
}

export function Chip({ on, icon, children, onClick, ...p }: { on?: boolean; icon?: IconName } & ButtonHTMLAttributes<HTMLButtonElement>) {
  return <button type="button" className="chip" aria-pressed={!!on} {...p} onClick={(e) => { tap(); onClick?.(e); }}>{icon && <Icon name={icon} size={18} />}{children}</button>;
}

/** An answer in big type. It fills with ink when chosen. */
export function Choice({ on, icon, title, detail, onClick }: { on?: boolean; icon?: IconName; title: ReactNode; detail?: ReactNode; onClick?: () => void }) {
  return (
    <button type="button" className="choice" aria-pressed={!!on} onClick={() => { tap(); onClick?.(); }}>
      {icon && <Icon name={icon} size={24} />}
      <span className="grow"><span className="h3" style={{ display: 'block' }}>{title}</span>{detail && <span className="small dim" style={{ display: 'block' }}>{detail}</span>}</span>
    </button>
  );
}

/** Progress. value 0..1 */
export function Sleeve({ value, color, thin, label }: { value: number; color?: string; thin?: boolean; label?: string }) {
  const v = Math.max(0, Math.min(1, value || 0));
  return (
    <div className={`sleeve ${thin ? 'thin' : ''}`} role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(v * 100)} aria-label={label}
      style={color ? ({ '--c': color } as CSSProperties) : undefined}>
      <i style={{ width: v <= 0 ? 0 : `max(${thin ? 5 : 10}px, ${v * 100}%)` }} />
    </div>
  );
}

/** A ring that fills. Content sits in the middle. value 0..1 */
export function Plate({ value, size = 96, color = 'var(--ink)', children, label, className = '' }: {
  value: number; size?: number; color?: string; children?: ReactNode; label?: string; className?: string;
}) {
  const v = Math.max(0, Math.min(1, value || 0)), C = 2 * Math.PI * 46;
  return (
    <div className={className} role="img" aria-label={label} style={{ position: 'relative', width: size, height: size, flex: 'none' }}>
      <svg viewBox="0 0 100 100" width={size} height={size} fill="none" strokeWidth="6">
        <circle cx="50" cy="50" r="46" stroke="rgb(var(--i) / .18)" />
        <circle cx="50" cy="50" r="46" stroke={color} strokeLinecap="round" strokeDasharray={`${v * C} ${C}`} transform="rotate(-90 50 50)" opacity={v > 0.005 ? 1 : 0} style={{ transition: 'stroke-dasharray .8s var(--ease)' }} />
      </svg>
      {children && <div style={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center', textAlign: 'center' }}>{children}</div>}
    </div>
  );
}

/** A ruler you pull sideways. It has real momentum and clicks on every step. */
export function Slider({ value, min, max, step = 1, onChange, label, ticks }: {
  value: number; min: number; max: number; step?: number; onChange: (v: number) => void; label: string; ticks?: number[];
}) {
  const track = useRef<HTMLDivElement>(null), last = useRef(value), quiet = useRef(0), W = 11;
  const n = Math.round((max - min) / step) + 1, big = ticks ?? Array.from({ length: n }, (_, i) => min + i * step).filter((v) => v % (step * 5) === 0);
  useLayoutEffect(() => {
    const el = track.current!, at = ((value - min) / step) * W;
    if (Math.round(el.scrollLeft / W) !== Math.round(at / W)) { quiet.current = performance.now() + 120; el.scrollLeft = at; last.current = value; }
  }, [value, min, step]);
  const set = (v: number) => { v = Math.max(min, Math.min(max, v)); if (v === last.current) return; last.current = v; sfx('tick'); buzz('light'); onChange(v); };
  const grab = useRef<{ x: number; s: number } | null>(null);
  return (
    <div className="ruler">
      <div className="track" ref={track} onScroll={(e) => { if (performance.now() > quiet.current) set(min + Math.round(e.currentTarget.scrollLeft / W) * step); }}
        onPointerDown={(e) => { if (e.pointerType === 'mouse') { grab.current = { x: e.clientX, s: e.currentTarget.scrollLeft }; e.currentTarget.setPointerCapture(e.pointerId); e.currentTarget.style.scrollSnapType = 'none'; } }}
        onPointerMove={(e) => { if (grab.current) e.currentTarget.scrollLeft = grab.current.s - (e.clientX - grab.current.x); }}
        onPointerUp={(e) => { grab.current = null; e.currentTarget.style.scrollSnapType = ''; }}>
        <div className="ticks" aria-hidden>{Array.from({ length: n }, (_, i) => { const v = min + i * step; return <i key={v} data-n={big.includes(v) ? v : undefined} />; })}</div>
      </div>
      <input type="range" aria-label={label} min={min} max={max} step={step} value={value} onChange={(e) => set(+e.target.value)} />
    </div>
  );
}

export function Stepper({ value, onChange, min = 0, max = 999, step = 1, unit, label }: {
  value: number; onChange: (v: number) => void; min?: number; max?: number; step?: number; unit?: string; label: string;
}) {
  const hold = useRef<number>(0);
  const val = useRef(value); val.current = value;
  const move = (d: number) => { const v = Math.max(min, Math.min(max, val.current + d)); if (v !== val.current) { sfx('tick'); buzz('light'); onChange(v); } };
  const down = (d: number) => { move(d); let n = 0; hold.current = window.setInterval(() => { n++; if (n > 3) move(n > 18 ? d * 5 : d); }, 110); };
  const up = () => clearInterval(hold.current);
  useEffect(() => up, []);
  const side = (d: number, icon: IconName, text: string) => (
    <button type="button" className="btn soft" aria-label={`${text} ${label}`} style={{ width: 68, height: 68, padding: 0 }}
      onPointerDown={() => down(d)} onPointerUp={up} onPointerLeave={up} onPointerCancel={up}
      onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); move(d); } }}><Icon name={icon} /></button>
  );
  return (
    <div className="row between" role="group" aria-label={label}>
      {side(-step, 'minus', 'Less')}
      <div className="center grow"><span className="cast num" style={{ fontSize: 92, lineHeight: .8 }}>{value}</span>{unit && <span className="h3" style={{ marginLeft: 8 }}>{unit}</span>}</div>
      {side(step, 'plus', 'More')}
    </div>
  );
}

export function Toggle({ on, onChange, title, detail }: { on: boolean; onChange: (v: boolean) => void; title: ReactNode; detail?: ReactNode }) {
  return (
    <button type="button" role="switch" aria-checked={on} className="row" style={{ width: '100%', minHeight: 56 }} onClick={() => { tap(); onChange(!on); }}>
      <span className="grow"><span className="h3" style={{ display: 'block' }}>{title}</span>{detail && <span className="small dim" style={{ display: 'block' }}>{detail}</span>}</span>
      <span style={{ width: 54, height: 32, borderRadius: 16, background: on ? 'var(--ink)' : 'rgb(var(--i) / .22)', position: 'relative', flex: 'none', transition: 'background .2s' }}>
        <span style={{ position: 'absolute', top: 4, left: on ? 26 : 4, width: 24, height: 24, borderRadius: '50%', background: on ? 'var(--on)' : 'var(--ink)', transition: 'left .2s var(--spring)' }} />
      </span>
    </button>
  );
}

export function Segmented<T extends string | number>({ value, options, onChange, label }: { value: T; options: { value: T; label: ReactNode }[]; onChange: (v: T) => void; label: string }) {
  return (
    <div role="radiogroup" aria-label={label} style={{ display: 'grid', gridTemplateColumns: `repeat(${options.length}, 1fr)`, gap: 0, padding: 4, background: 'var(--wash)', borderRadius: 99 }}>
      {options.map((o) => (
        <button key={String(o.value)} type="button" role="radio" aria-checked={o.value === value} onClick={() => { tap(); onChange(o.value); }}
          style={{ minHeight: 46, borderRadius: 99, textAlign: 'center', fontWeight: 700, fontSize: 16, background: o.value === value ? 'var(--ink)' : 'transparent', color: o.value === value ? 'var(--on)' : 'var(--ink)', transition: 'background .2s' }}>{o.label}</button>
      ))}
    </div>
  );
}

/** Number that counts up to its value. */
export function CountUp({ value, ms = 900, from = 0, className, style }: { value: number; ms?: number; from?: number; className?: string; style?: CSSProperties }) {
  const [v, setV] = useState(from);
  const cur = useRef(from);
  useEffect(() => {
    const a = cur.current, t0 = performance.now();
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) { cur.current = value; setV(value); return; }
    let id = 0;
    const f = (t: number) => { const k = Math.min(1, (t - t0) / ms); cur.current = a + (value - a) * (1 - (1 - k) ** 3); setV(cur.current); if (k < 1) id = requestAnimationFrame(f); };
    id = requestAnimationFrame(f);
    return () => cancelAnimationFrame(id);
  }, [value, ms]);
  return <span className={`num ${className ?? ''}`} style={style}>{Math.round(v).toLocaleString()}</span>;
}

/* ---- toast ---- */
let push: ((m: string) => void) | null = null;
export const toast = (m: string) => push?.(m);
export function ToastHost() {
  const [m, setM] = useState<{ text: string; k: number } | null>(null);
  useEffect(() => { push = (text) => setM({ text, k: Date.now() }); return () => { push = null; }; }, []);
  useEffect(() => { if (!m) return; const t = setTimeout(() => setM(null), 2800); return () => clearTimeout(t); }, [m]);
  return m ? <div key={m.k} className="toast" role="status">{m.text}</div> : null;
}

/* ---- formatting ---- */
export const fmtTime = (s: number) => { s = Math.max(0, Math.round(s)); const h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, x = String(s % 60).padStart(2, '0'); return h ? `${h}:${String(m).padStart(2, '0')}:${x}` : `${m}:${x}`; };
export const fmtKm = (m: number) => (m < 1000 ? `${Math.round(m)} m` : `${(m / 1000).toFixed(2)} km`);
export const plural = (n: number, one: string, many = one + 's') => `${n} ${n === 1 ? one : many}`;

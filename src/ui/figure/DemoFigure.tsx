import { useEffect, useMemo, useRef } from 'react';
import type { AnimKey } from '../../types';
import { ANIMS, poseAt } from './anims';
import { floorParts, parts, viewBoxOf } from './draw';

export interface DemoFigureProps {
  anim: AnimKey;
  playing?: boolean;
  size?: number | string;
  speed?: number;
  className?: string;
  accent?: string;
  title?: string;
}

const MID = 0.5;

export function DemoFigure({ anim, playing = true, size = '100%', speed = 1, className, accent, title }: DemoFigureProps) {
  const svg = useRef<SVGSVGElement>(null);
  const paths = useRef<(SVGPathElement | null)[]>([]);
  const phase = useRef(0);
  const box = viewBoxOf(anim);
  const initial = useMemo(() => parts(anim, poseAt(anim, playing ? phase.current : MID), accent), [anim, accent, playing]);

  useEffect(() => { phase.current = 0; }, [anim]);

  useEffect(() => {
    const el = svg.current;
    if (!el) return;
    const paint = (ph: number) => {
      const next = parts(anim, poseAt(anim, ph), accent);
      for (let i = 0; i < next.length; i++) paths.current[i]?.setAttribute('d', next[i]!.d);
    };
    const reduce = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null;
    let raf = 0, last = 0, visible = true;
    const tick = (now: number) => {
      if (last) phase.current = (phase.current + (Math.min(now - last, 100) / 1000 / ANIMS[anim].dur) * speed) % 1;
      last = now;
      paint(phase.current);
      raf = requestAnimationFrame(tick);
    };
    const sync = () => {
      cancelAnimationFrame(raf);
      raf = 0;
      last = 0;
      if (reduce?.matches) paint(MID);
      else if (playing && visible) raf = requestAnimationFrame(tick);
    };
    const io = typeof IntersectionObserver === 'function'
      ? new IntersectionObserver((es) => { visible = es[es.length - 1]!.isIntersecting; sync(); })
      : null;
    io?.observe(el);
    reduce?.addEventListener?.('change', sync);
    sync();
    return () => {
      cancelAnimationFrame(raf);
      io?.disconnect();
      reduce?.removeEventListener?.('change', sync);
    };
  }, [anim, playing, speed, accent]);

  return (
    <svg
      ref={svg}
      className={className}
      width={size}
      height={size}
      viewBox={`${box.x} ${box.y} ${box.w} ${box.h}`}
      preserveAspectRatio="xMidYMid meet"
      role="img"
      aria-label={title ?? 'Exercise demonstration'}
      strokeLinejoin="round"
    >
      {title ? <title>{title}</title> : null}
      {floorParts(box).map((p, i) => <path key={`f${i}`} d={p.d} style={{ fill: p.fill }} opacity={p.opacity} />)}
      {initial.map((p, i) => (
        <path
          key={`${anim}-${i}`}
          ref={(n) => { paths.current[i] = n; }}
          d={p.d}
          style={{ fill: p.fill, stroke: p.stroke ?? 'none' }}
          strokeWidth={p.sw ?? 0.007}
          opacity={p.opacity}
        />
      ))}
    </svg>
  );
}

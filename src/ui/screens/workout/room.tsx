import { useLayoutEffect, useRef, useState } from 'react';

/** Where the words at the bottom of the screen begin (0 top, 1 bottom), so the number and the statue can use all the space above them. */
export function useRoom<T extends HTMLElement>(...deps: unknown[]) {
  const ref = useRef<T>(null), [y, setY] = useState(0.66);
  useLayoutEffect(() => {
    const el = ref.current; if (!el) return;
    const read = () => { const t = Math.round((el.getBoundingClientRect().top / innerHeight) * 1000) / 1000; setY((o) => (Math.abs(o - t) < 0.006 ? o : t)); };
    read(); const ro = new ResizeObserver(read); ro.observe(el); addEventListener('resize', read);
    return () => { ro.disconnect(); removeEventListener('resize', read); };
  }, deps);
  return [ref, y] as const;
}

/** The room fills up as the set gets done and drains while you rest. Lives behind the statue. */
export const Flood = ({ p, slow }: { p: number; slow?: boolean }) => (
  <i className="wk-flood" style={{ transform: `translateY(${p <= 0 ? 102 : (1 - Math.min(1, p)) * 100}dvh)`, transition: `transform ${slow ? '1s linear' : '.5s var(--spring)'}` }} />
);

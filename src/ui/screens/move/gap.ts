import { useLayoutEffect, useState } from 'react';

export interface Gap { top: number; h: number }

/**
 * The empty part of a page (its `.pad`), as fractions of the screen. The statue and the giant number are fitted into it,
 * so they never end up behind words, whatever the phone, the text length or the font size.
 */
export function useGap(page: string, guess: Gap = { top: 0.1, h: 0.42 }): Gap {
  const [gap, setGap] = useState(guess);
  useLayoutEffect(() => {
    const pad = document.querySelector<HTMLElement>(`${page} .pad`); if (!pad) return;
    const read = () => {
      const b = pad.getBoundingClientRect(), H = innerHeight || 1, top = Math.round((b.top + scrollY) / H * 200) / 200, h = Math.max(0.12, Math.round(b.height / H * 200) / 200);
      setGap((g) => (g.top === top && g.h === h ? g : { top, h }));
    };
    read();
    const ro = new ResizeObserver(read); ro.observe(pad); if (pad.parentElement) ro.observe(pad.parentElement);
    addEventListener('resize', read); void document.fonts?.ready.then(read);
    return () => { ro.disconnect(); removeEventListener('resize', read); };
  });
  return gap;
}

/** Part of a gap as a rectangle for the statue: `from` and `to` run from 0 (its top) to 1 (its bottom). */
export const within = (g: Gap, from = 0, to = 1, side = 0.03): [number, number, number, number] => [side, g.top + g.h * from, 1 - side, g.top + g.h * to];

/** Put `fit` around a page: its poster grows when the words need more room, and the statue always keeps some. */
export const FIT = `.fit .poster, .fit.poster { height: auto !important; min-height: var(--fit, 100dvh) !important; } .fit .pad { min-height: 24dvh; }`;

import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { IconBtn, Sleeve } from '../../components/kit';
import { Behind, Mega, Pad, useShot, type Shot } from '../../stage';

/**
 * One question. The statue gets exactly the room between the progress bar and the words, whatever the phone,
 * so nothing ever prints over it. `big` stands behind the statue in giant type.
 */
export function Frame({ done, total, back, title, sub, footer, children, scene, big, tight, onTap, label = 'Setup progress', head, again }: {
  done: number; total: number; back?: () => void; title?: ReactNode; sub?: ReactNode; footer?: ReactNode; children?: ReactNode;
  scene?: Shot; big?: string | number; tight?: boolean; onTap?: () => void; label?: string;
  /** a heading in place of the progress bar, for screens past the last question */
  head?: ReactNode;
  /** changes when the buttons are swapped for others without a new question */
  again?: boolean;
}) {
  // the second half of a double tap was meant for the screen before: for a moment a new one takes no taps
  const [deaf, setDeaf] = useState(true), screen = `${done} ${typeof title === 'string' ? title : ''} ${again}`;
  useLayoutEffect(() => { setDeaf(true); const t = setTimeout(() => setDeaf(false), 350); return () => clearTimeout(t); }, [screen]);
  const hush = deaf ? ({ pointerEvents: 'none' } as const) : undefined;
  const gap = useRef<HTMLDivElement>(null), [room, setRoom] = useState<[number, number]>([0.08, 0.5]);
  useLayoutEffect(() => {
    const el = gap.current; if (!el) return;
    const fit = () => { const r = el.getBoundingClientRect(), y = scrollY, H = innerHeight || 1; setRoom([+((r.top + y) / H).toFixed(3), +((r.bottom + y) / H).toFixed(3)]); };
    fit(); const ro = new ResizeObserver(fit); ro.observe(el); addEventListener('resize', fit);
    return () => { ro.disconnect(); removeEventListener('resize', fit); };
  }, []);
  const tall = room[1] - room[0], fits = tall * innerHeight > 92;
  useShot(scene && fits ? { ...scene, rect: [0.05, room[0] + 0.012, 0.95, room[1] - 0.022] } : null);
  return (
    <main className="poster full ob">
      <style>{CSS}</style>
      <header className="row" style={{ minHeight: 48, gap: 6 }}>
        {back ? <IconBtn icon="back" label="Back" onClick={back} style={{ marginLeft: -14 }} /> : null}
        <span className="grow">{head ?? <Sleeve thin value={done / total} label={label} />}</span>
      </header>
      {big !== undefined && big !== '' && fits && <Behind><Mega top={room[0] + 0.012} h={tall * 0.86}>{big}</Mega></Behind>}
      <div ref={gap} className={`ob-gap ${tight ? 'tight' : ''}`}><Pad onTap={onTap} /></div>
      <div className="ob-body slidein" style={hush}>
        {title && <h1 className="cast h1">{title}</h1>}
        {sub && <p>{sub}</p>}
        {children}
      </div>
      {footer && <footer className="ob-foot" style={hush}>{footer}</footer>}
    </main>
  );
}

const CSS = `
.poster.ob { height: auto; min-height: 100dvh; }
.ob-gap { flex: 1 1 0; min-height: 24dvh; margin: 0 calc(var(--pad) * -1); display: flex; }
.ob-gap.tight { min-height: 0; }
.ob-gap > .pad { margin: 0; }
.ob-body { flex: none; display: flex; flex-direction: column; gap: 14px; min-width: 0; }
.ob-body > h1, .ob-body > p { overflow-wrap: anywhere; }
.ob-foot { display: flex; flex-direction: column; gap: 6px; padding-top: 18px; }
.ob-chips { display: flex; flex-wrap: wrap; gap: 9px; }
.ob-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
.ob-grid > :last-child:nth-child(odd) { grid-column: 1 / -1; }
.ob-grid .choice { padding-inline: 14px; min-height: 58px; text-align: center; text-wrap: balance; }
.ob-grid .choice .h3 { font-size: 17px; }
.ob .chip { white-space: normal; }
.ob .btn { white-space: normal; padding-inline: 18px; }
.ob-days { display: grid; grid-template-columns: repeat(6, 1fr); gap: 8px; }
.ob-days .chip { justify-content: center; padding: 0; min-height: 50px; font-size: 19px; font-weight: 800; }
/* the number itself stands behind the statue, so the dial only names the unit */
.ob-dial .num { display: none; }
.ob-dial .h3 { font-size: 22px; margin: 0 !important; }
.ob-tick { padding: 8px 20px 8px 14px; margin-bottom: 4px; }
.ob-tick > i { width: 32px; height: 32px; flex: none; border-radius: 50%; display: grid; place-items: center; box-shadow: inset 0 0 0 2px rgb(var(--i) / .5); }
.ob-tick[aria-checked='true'] > i { background: var(--on); color: var(--ink); box-shadow: none; }
.ob-tick .h3 { font-size: 16px; }
@media (max-height: 700px) { .ob .h1 { font-size: 40px; } .ob-body { gap: 11px; } .ob .btn.lg { min-height: 60px; } .ob .choice { min-height: 54px; padding-block: 6px; } .ob .pn-chips { gap: 7px; } .ob .pn-chips .chip, .ob .ob-chips .chip { min-height: 42px; padding-inline: 15px; font-size: 15px; } .ob .stack { gap: 9px; } .ob-foot { padding-top: 14px; } }
`;

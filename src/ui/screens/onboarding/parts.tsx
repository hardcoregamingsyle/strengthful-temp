import type { ReactNode } from 'react';
import { IconBtn } from '../../components/kit';

/** Progress as the end of a barbell: one plate goes on for every answer, two are already there. */
export function LoadedBar({ done, total }: { done: number; total: number }) {
  return (
    <div className="ob-bar" role="progressbar" aria-label="Setup progress" aria-valuemin={0} aria-valuemax={total} aria-valuenow={done}>
      <span className="ob-shaft" />
      <span className="ob-collar" />
      <span className="ob-slots">
        {Array.from({ length: total }, (_, i) => (
          <i key={i} className={i < done ? 'on' : ''} style={{ height: `${36 - Math.round((i / total) * 16)}px` }} />
        ))}
      </span>
    </div>
  );
}

export function Frame({ done, total, back, title, sub, footer, children }: {
  done: number; total: number; back?: () => void; title?: ReactNode; sub?: ReactNode; footer?: ReactNode; children: ReactNode;
}) {
  return (
    <main className="screen full ob">
      <style>{CSS}</style>
      <header className="ob-top">
        {back ? <IconBtn icon="back" label="Back" onClick={back} style={{ marginLeft: -12 }} /> : null}
        <LoadedBar done={done} total={total} />
      </header>
      <div className="ob-body slidein">
        {title && <h1 className="cast h1">{title}</h1>}
        {sub && <p className="dim">{sub}</p>}
        {children}
      </div>
      {footer && <footer className="ob-foot">{footer}</footer>}
    </main>
  );
}

const CSS = `
.screen.ob { gap: 16px; }
.ob-top { display: flex; align-items: center; gap: 6px; min-height: 44px; }
.ob-bar { flex: 1; min-width: 0; position: relative; height: 40px; display: flex; align-items: center; }
.ob-shaft { position: absolute; left: 0; right: 0; height: 8px; border-radius: 4px; background: linear-gradient(#c9ced4, #6c737c); }
.ob-collar { position: relative; flex: none; width: 10px; height: 22px; margin-left: 6px; margin-right: 3px; border-radius: 3px; background: var(--steel); }
.ob-slots { position: relative; flex: 1; min-width: 0; display: flex; align-items: center; gap: 2px; padding-right: 8px; }
.ob-slots i { flex: 1; max-width: 18px; border-radius: 4px; background: transparent; }
.ob-slots i.on { background: var(--chalk); box-shadow: inset -2px 0 0 rgb(0 0 0 / .28); animation: ob-load .34s var(--spring) both; }
@keyframes ob-load { from { transform: translateX(46px); opacity: 0; } }
.ob-body { flex: 1; display: flex; flex-direction: column; gap: 16px; min-width: 0; overflow-wrap: anywhere; }
.ob-foot { position: sticky; bottom: 0; display: flex; flex-direction: column; gap: 12px; padding: 10px 0 calc(var(--safe-b) + 4px); margin-bottom: -4px; background: var(--floor); z-index: 5; }
.ob-chips { display: flex; flex-wrap: wrap; gap: 10px; }
.ob .chip { white-space: normal; }
.ob .btn { white-space: normal; padding-inline: 16px; }
.ob .btn.lg { padding-block: 8px; }
.ob-big { font-size: clamp(46px, 14vw, 62px); }
.ob-figure { flex: 1; min-height: 220px; max-height: 420px; display: grid; place-items: center; }
.ob-check { display: flex; gap: 14px; align-items: center; min-height: 56px; cursor: pointer; }
.ob-check input { width: 28px; height: 28px; flex: none; margin: 0; accent-color: var(--chalk); }
.ob-score { font-size: clamp(64px, 22vw, 96px); }
`;

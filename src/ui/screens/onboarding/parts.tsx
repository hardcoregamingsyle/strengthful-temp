import type { ReactNode } from 'react';
import { IconBtn, Sleeve } from '../../components/kit';
import { Pad, useShot, type Shot } from '../../stage';

/** `scene` gives the statue the middle of the screen. Without it, the statue sits in the corner and thinks along. */
export function Frame({ done, total, back, title, sub, footer, children, scene, corner = true }: {
  done: number; total: number; back?: () => void; title?: ReactNode; sub?: ReactNode; footer?: ReactNode; children?: ReactNode; scene?: Shot; corner?: boolean;
}) {
  useShot(scene ?? (corner ? { pose: 'thinker', yaw: -38, rect: [0.60, 0.075, 0.99, 0.30] } : null));
  return (
    <main className={scene ? 'poster full ob' : 'screen full ob'}>
      <style>{CSS}</style>
      <header className="row" style={{ minHeight: 48, gap: 6 }}>
        {back ? <IconBtn icon="back" label="Back" onClick={back} style={{ marginLeft: -14 }} /> : null}
        <span className="grow"><Sleeve thin value={done / total} label="Setup progress" /></span>
      </header>
      {scene && <Pad />}
      <div className={`ob-body slidein ${scene ? 'low' : ''}`}>
        {title && <h1 className="cast h1" style={!scene && corner ? { minHeight: '19dvh', maxWidth: '62%', display: 'flex', alignItems: 'flex-end' } : undefined}>{title}</h1>}
        {sub && <p>{sub}</p>}
        {children}
      </div>
      {footer && <footer className="ob-foot">{footer}</footer>}
    </main>
  );
}

const CSS = `
.screen.ob { gap: 18px; }
.ob-body { flex: 1; display: flex; flex-direction: column; gap: 18px; min-width: 0; overflow-wrap: anywhere; }
.ob-body.low { flex: none; gap: 12px; }
.ob-foot { position: sticky; bottom: 0; display: flex; flex-direction: column; gap: 8px; padding: 14px 0 calc(var(--safe-b) + 4px); margin-bottom: -4px; z-index: 5; }
.poster .ob-foot { padding-top: 18px; }
.ob-chips { display: flex; flex-wrap: wrap; gap: 10px; }
.ob .chip { white-space: normal; }
.ob .btn { white-space: normal; padding-inline: 18px; }
.ob-check { display: flex; gap: 14px; align-items: center; min-height: 56px; cursor: pointer; }
.ob-check input { width: 28px; height: 28px; flex: none; margin: 0; accent-color: var(--ink); }
`;

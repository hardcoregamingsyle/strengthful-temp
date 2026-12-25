import type { ReactNode } from 'react';
import { IconBtn } from './kit';
import { Pad } from '../stage';

/** Top of a page: the statue in its studio. The page's own paper follows below. `h` is the share of the screen, in percent. */
export function Hero({ title, back, right, h = 66, children, onTap }: { title: ReactNode; back?: () => void; right?: ReactNode; h?: number; children?: ReactNode; onTap?: () => void }) {
  return (
    <section className="poster" style={{ height: `${h}dvh`, minHeight: 0, paddingBottom: 28 }}>
      <header className="topline">
        {back && <IconBtn icon="back" label="Back" onClick={back} style={{ marginLeft: -14 }} />}
        <h1 className="cast grow" style={{ fontSize: 30 }}>{title}</h1>{right}
      </header>
      <Pad onTap={onTap} />
      {children}
    </section>
  );
}

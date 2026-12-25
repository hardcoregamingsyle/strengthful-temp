import { useEffect, useRef, useState } from 'react';
import { buzz } from '../../fx/haptics';
import { sfx } from '../../fx/sound';

const MS = 800;

/** Stop only after a deliberate 0.8 s hold, so a pocket cannot end an outing. */
export function HoldStop({ onDone }: { onDone: () => void }) {
  const [on, setOn] = useState(false);
  const t = useRef(0);
  const down = () => { if (t.current) return; setOn(true); sfx('tick'); buzz('light'); t.current = window.setTimeout(() => { t.current = 0; setOn(false); onDone(); }, MS); };
  const up = () => { clearTimeout(t.current); t.current = 0; setOn(false); };
  useEffect(() => up, []);
  const key = (e: React.KeyboardEvent) => e.key === 'Enter' || e.key === ' ';
  return (
    <button type="button" className={`mv-stop ${on ? 'on' : ''}`} aria-label="Hold to stop"
      onPointerDown={down} onPointerUp={up} onPointerLeave={up} onPointerCancel={up} onContextMenu={(e) => e.preventDefault()}
      onKeyDown={(e) => { if (key(e)) { e.preventDefault(); if (!e.repeat) down(); } }}
      onKeyUp={(e) => { if (key(e)) { e.preventDefault(); up(); } }}
      // screen readers send a click with no pointer and cannot hold
      onClick={(e) => { if (e.detail === 0) onDone(); }}>
      <svg viewBox="0 0 100 100" aria-hidden="true">
        <circle cx="50" cy="50" r="45" fill="var(--ink)" stroke="none" />
        <circle className="mv-ring" cx="50" cy="50" r="45" fill="none" stroke="var(--pop)" strokeWidth="10" strokeDasharray="283" transform="rotate(-90 50 50)" />
        <rect x="35" y="35" width="30" height="30" rx="4" fill="var(--on)" />
      </svg>
      <span className="small">{on ? 'Keep holding' : 'Hold to stop'}</span>
    </button>
  );
}

import { useEffect, useMemo, useRef, useState } from 'react';
import type { Pattern } from '../../types';
import { PATTERNS } from '../../types';
import { PATTERN_LABEL, tierOf } from '../../data/exercises';
import { ITEMS } from '../../game';
import { useApp } from '../../store/store';
import { TIER_COLOR } from './kit';
import { sfx } from '../fx/sound';
import { buzz } from '../fx/haptics';

/**
 * The signature of the app: your own body as a loaded barbell.
 * Six plates, one per movement pattern, on both sleeves. Height is ability, colour is rank.
 * The bar bends a little more the stronger you get.
 */
export default function Barbell({ ability, score, animate = false, onPick, height = 210 }: {
  ability: Record<Pattern, number>; score: number; animate?: boolean; onPick?: (p: Pattern) => void; height?: number;
}) {
  const finish = useApp((s) => s.game.equipped.bar);
  const steel = ITEMS.find((i) => i.id === finish)?.value.match(/#[0-9a-f]{6}/gi) ?? ['#D5D9DD', '#7C848D'];
  const order = useMemo(() => [...PATTERNS].sort((a, b) => ability[b] - ability[a]), [ability]);
  const [shown, setShown] = useState(animate ? 0 : 6);
  const first = useRef(true);

  useEffect(() => {
    if (!animate) { setShown(6); return; }
    setShown(0);
    const ids = order.map((_, i) => window.setTimeout(() => { setShown(i + 1); sfx('clank', i); buzz('medium'); }, 350 + i * 300));
    return () => ids.forEach(clearTimeout);
  }, [animate]);
  useEffect(() => { first.current = false; }, []);

  const Y = 112, MID = 200;
  const sag = 1.5 + score * 0.09;
  const drop = (d: number) => sag * (d / 190) ** 2;
  let x = 66;
  const plates = order.map((p, i) => {
    const a = Math.max(0, Math.min(100, ability[p]));
    const w = 11 + a * 0.075, h = 46 + a * 1.18;
    const at = x + w / 2; x += w + 2.5;
    return { p, i, a, w, h, at, color: TIER_COLOR[tierOf(a)] };
  });

  return (
    <svg viewBox="0 0 400 224" style={{ width: '100%', height, overflow: 'visible' }} role={onPick ? 'group' : 'img'}
      aria-label={`Your bar. Strength score ${Math.round(score)} of 100. ${PATTERNS.map((p) => `${PATTERN_LABEL[p]} ${Math.round(ability[p])}`).join(', ')}.`}>
      <defs>
        <linearGradient id="bb-steel" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={steel[0]} /><stop offset="1" stopColor={steel[1] ?? steel[0]} /></linearGradient>
        <pattern id="bb-knurl" width="3" height="3" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="3" height="3" fill="none" /><path d="M0 0H3M0 0V3" stroke="#191b1f" strokeWidth=".7" opacity=".55" /></pattern>
      </defs>
      <ellipse cx={MID} cy={Math.min(214, Y + plates[0].h / 2 + 16)} rx={158} ry="5" fill="#000" opacity=".28" />
      {/* shaft */}
      <path d={`M8 ${Y + drop(192)} Q ${MID} ${Y - drop(192) * 0.6} 392 ${Y + drop(192)}`} stroke="url(#bb-steel)" strokeWidth="8" fill="none" strokeLinecap="round" />
      <path d={`M8 ${Y + drop(192) + 2.6} Q ${MID} ${Y - drop(192) * 0.6 + 2.6} 392 ${Y + drop(192) + 2.6}`} stroke="#000" strokeWidth="2" opacity=".28" fill="none" strokeLinecap="round" />
      <rect x="152" y={Y - 4.6} width="96" height="8.600" fill="url(#bb-knurl)" />
      {[-1, 1].map((side) => (
        <g key={side}>
          <rect x={MID + side * 59 - 4.500} y={Y - 14 + drop(59)} width="9" height="28" rx="2.500" fill="url(#bb-steel)" />
          {plates.map((q) => {
            const cx = MID + side * q.at, on = q.i < shown;
            return (
              <g key={q.p} style={{ transform: on ? 'none' : `translateX(${side * 130}px)`, opacity: on ? 1 : 0, transition: first.current ? 'none' : 'transform .34s cubic-bezier(.2,.9,.25,1.15), opacity .12s' }}>
                <rect x={cx - q.w / 2} y={Y - q.h / 2 + drop(q.at)} width={q.w} height={q.h} rx="4" fill={q.color} style={{ transition: 'all .7s cubic-bezier(.2,.9,.25,1)' }} />
                <rect x={cx - q.w / 2 + (side < 0 ? q.w - 3.500 : 0)} y={Y - q.h / 2 + drop(q.at)} width="3.500" height={q.h} rx="1.700" fill="#000" opacity=".2" />
                <rect x={cx - q.w / 2 + 2.500} y={Y - q.h / 2 + drop(q.at) + 5} width="2" height={q.h - 10} rx="1" fill="#fff" opacity=".32" />
              </g>
            );
          })}
          <rect x={MID + side * (x + 4) - 3} y={Y - 7 + drop(x)} width="6" height="14" rx="2" fill="var(--steel)" opacity={shown >= 6 ? 1 : 0} />
        </g>
      ))}
      {onPick && plates.map((q) => [-1, 1].map((side) => (
        <rect key={q.p + side} x={MID + side * q.at - q.w / 2 - 1} y="20" width={q.w + 2.500} height="184" fill="transparent" style={{ cursor: 'pointer' }}
          {...(side === 1 ? { role: 'button', tabIndex: 0, 'aria-label': `${PATTERN_LABEL[q.p]}, ${Math.round(q.a)} of 100`, onKeyDown: (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onPick(q.p); } } } : { 'aria-hidden': true })}
          onClick={() => { sfx('clank', q.i); buzz('medium'); onPick(q.p); }} />
      )))}
    </svg>
  );
}

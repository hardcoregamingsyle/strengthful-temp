import { useState } from 'react';
import type { ChestKind, ChestReward } from '../../../types';
import { useApp } from '../../../store/store';
import { Btn, CountUp, plural } from '../../components/kit';
import { sfx } from '../../fx/sound';
import { buzz } from '../../fx/haptics';
import { burst } from '../../fx/particles';
import { RARITY_COLOR, RARITY_LABEL, SLOT_LABEL, Swatch } from './Swatch';

const METAL: Record<ChestKind, { body: string; lid: string; edge: string; shine: string; name: string }> = {
  steel: { body: '#7d858f', lid: '#9aa1a9', edge: '#4a5058', shine: '#c9ced4', name: 'Steel lockbox' },
  chrome: { body: '#aab8c6', lid: '#d3dee8', edge: '#66798c', shine: '#ffffff', name: 'Chrome lockbox' },
  gold: { body: '#c99400', lid: '#f5b700', edge: '#805c00', shine: '#ffe58a', name: 'Gold lockbox' },
};

export function ChestArt({ kind, open, size = 250 }: { kind: ChestKind; open?: boolean; size?: number }) {
  const m = METAL[kind];
  return (
    <svg viewBox="0 0 200 170" width={size} height={size * 0.85} aria-hidden style={{ overflow: 'visible' }}>
      <ellipse cx="100" cy="160" rx="86" ry="8" fill="#0f1013" />
      {open && <path d="M28 82 L4 6 H196 L172 82Z" fill={m.shine} opacity=".16" />}
      <rect x="20" y="76" width="160" height="80" rx="12" fill={m.body} stroke={m.edge} strokeWidth="5" />
      <rect x="44" y="78" width="16" height="76" fill={m.edge} />
      <rect x="140" y="78" width="16" height="76" fill={m.edge} />
      {open && <rect x="28" y="76" width="144" height="14" rx="5" fill="#111316" />}
      <g style={{ transform: open ? 'translateY(-46px) rotate(-11deg)' : 'none', transformOrigin: '30px 70px', transition: 'transform .35s var(--spring)' }}>
        <path d="M20 80 V58 Q20 30 56 30 H144 Q180 30 180 58 V80Z" fill={m.lid} stroke={m.edge} strokeWidth="5" strokeLinejoin="round" />
        <path d="M34 47 Q40 39 56 39 H112" fill="none" stroke={m.shine} strokeWidth="5" strokeLinecap="round" />
        <rect x="44" y="32" width="16" height="48" fill={m.edge} />
        <rect x="140" y="32" width="16" height="48" fill={m.edge} />
      </g>
      {!open && (
        <g>
          <circle cx="100" cy="86" r="21" fill="#22252a" stroke={m.shine} strokeWidth="4" />
          <circle cx="100" cy="82" r="5" fill={m.shine} />
          <rect x="97.5" y="83" width="5" height="13" rx="2" fill={m.shine} />
        </g>
      )}
    </svg>
  );
}

/** Three hits, then it bursts. The result is decided only when it opens: no near misses. */
export function Chest() {
  const chests = useApp((s) => s.game.chests);
  const openChest = useApp((s) => s.openChest);
  const [hits, setHits] = useState(0);
  const [got, setGot] = useState<{ kind: ChestKind; reward: ChestReward } | null>(null);
  const kind = got?.kind ?? chests[0];
  if (!kind) return <p className="dim center">No lockboxes waiting. Your next session earns one.</p>;

  const hit = () => {
    if (got) return;
    const n = hits + 1;
    setHits(n);
    sfx('chestHit', n * 2);
    buzz(n === 3 ? 'heavy' : 'medium');
    burst('spark', innerWidth / 2, innerHeight * 0.45, 0.4 * n);
    if (n < 3) return;
    const r = openChest();
    if (!r) return;
    setGot(r);
    sfx('chestOpen'); buzz('golden');
    burst('gold', innerWidth / 2, innerHeight * 0.4, r.reward.item ? 1.6 : 1);
  };
  const again = () => { setGot(null); setHits(0); };
  const item = got?.reward.item;

  return (
    <div className="rw-chest" onClick={(e) => e.stopPropagation()}>
      <h2 className="cast h1 center">{METAL[kind].name}</h2>
      <button type="button" className="rw-chestbtn" onClick={hit} disabled={!!got} aria-label={got ? `${METAL[kind].name}, open` : `Hit the ${METAL[kind].name}, ${3 - hits} to go`}>
        <span key={hits} className={got ? 'pop' : hits ? `rw-shake${hits}` : 'wiggle'} style={{ display: 'block' }}>
          <ChestArt kind={kind} open={!!got} />
        </span>
      </button>
      {!got ? (
        <>
          <div className="rw-pips" aria-hidden>{[0, 1, 2].map((i) => <i key={i} className={i < hits ? 'on' : ''} />)}</div>
          <Btn size="lg" block silent onClick={hit}>{hits === 2 ? 'Break it open' : 'Hit it'}</Btn>
        </>
      ) : (
        <div className="stack slidein" role="status">
          <p className="center"><span className="cast" style={{ fontSize: 56 }}>+<CountUp value={got.reward.chalk} ms={700} /></span> <span className="h3 dim">chalk</span></p>
          {item && (
            <div className="row rw-drop" style={{ borderColor: RARITY_COLOR[item.rarity] }}>
              <Swatch item={item} />
              <span className="grow">
                <span className="h3" style={{ display: 'block' }}>{item.name}</span>
                <span className="small" style={{ color: RARITY_COLOR[item.rarity], fontWeight: 650 }}>{RARITY_LABEL[item.rarity]} {SLOT_LABEL[item.slot]}</span>
              </span>
            </div>
          )}
          {got.reward.freeze && <p className="center h3" style={{ color: 'var(--blue)' }}>A streak freeze. It covers one missed day.</p>}
          {got.reward.xpBoost && <p className="center h3" style={{ color: 'var(--yellow)' }}>Double XP for your first 15 minutes tomorrow.</p>}
          {chests.length > 0 && <Btn kind="soft" block onClick={again}>Open the next one ({plural(chests.length, 'box', 'boxes')} left)</Btn>}
        </div>
      )}
    </div>
  );
}

export const CHEST_CSS = `
.rw-chest { display:flex; flex-direction:column; align-items:stretch; gap:18px; width:100%; }
.rw-chestbtn { align-self:center; min-height:200px; display:grid; place-items:end center; padding-top:40px; }
.rw-chestbtn:disabled { cursor:default; }
.rw-pips { display:flex; gap:10px; justify-content:center; }
.rw-pips i { width:18px; height:18px; border-radius:50%; background:var(--floor-3); }
.rw-pips i.on { background:var(--chalk); }
.rw-drop { border:2px solid; border-radius:16px; padding:12px 14px; background:var(--floor-2); }
@keyframes rw-s1 { 20%{transform:rotate(-4deg)} 45%{transform:rotate(4deg)} 70%{transform:rotate(-2deg)} }
@keyframes rw-s2 { 15%{transform:rotate(-9deg) scale(1.04)} 35%{transform:rotate(8deg)} 55%{transform:rotate(-6deg)} 75%{transform:rotate(4deg)} }
.rw-shake1 { animation: rw-s1 .4s; }
.rw-shake2 { animation: rw-s2 .55s; }
`;

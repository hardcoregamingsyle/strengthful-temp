import { useEffect, useRef, useState } from 'react';
import type { ChestKind, ChestReward, Item } from '../../../types';
import { useApp } from '../../../store/store';
import { Btn, plural } from '../../components/kit';
import { Mega, Pad, Words, dressUp, useShot } from '../../stage';
import { sfx } from '../../fx/sound';
import { buzz } from '../../fx/haptics';
import { burst } from '../../fx/particles';
import { RARITY_LABEL, SLOT_LABEL, Swatch } from './Swatch';
import { Rise, useRoom } from './Beats';

const NAME: Record<ChestKind, string> = { steel: 'Steel box', chrome: 'Chrome box', gold: 'Gold box' };
const WITH: Record<Item['slot'], string> = { bar: 'new kit', floor: 'new muscle paint', trail: 'new dust', title: 'a new title', sound: 'a new sound' };
const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/** The whole scene takes the hit, harder every time. */
function jolt(n: number) {
  if (still()) return;
  const a = [5, 10, 20][n - 1] ?? 5;
  for (const q of ['.studio', '.poster']) document.querySelector(q)?.animate([
    { transform: 'none' }, { transform: `translate(${-a}px, ${a * 0.6}px) scale(${1 + a * 0.0016})` }, { transform: `translate(${a * 0.7}px, ${-a * 0.4}px)` }, { transform: `translate(${-a * 0.35}px, ${a * 0.2}px)` }, { transform: 'none' },
  ], { duration: 220 + n * 60, easing: 'cubic-bezier(.2,.8,.3,1)' });
}

/** Three hits, then it bursts and the statue puts the prize on. The result is decided only when it opens: no near misses. */
export function Chest({ onDone, doneLabel }: { onDone: () => void; doneLabel: string }) {
  const chests = useApp((s) => s.game.chests);
  const openChest = useApp((s) => s.openChest);
  const [hits, setHits] = useState(0);
  const [got, setGot] = useState<{ kind: ChestKind; reward: ChestReward } | null>(null);
  const [worn, setWorn] = useState(false);
  const timer = useRef(0), room = useRoom(0.7);
  const kind = got?.kind ?? chests[0], item = got?.reward.item;
  useShot(worn
    ? { pose: item?.slot === 'floor' ? 'flex' : item?.slot === 'bar' ? 'proud' : 'cheer', spin: true, yaw: 14, rect: [0.03, room.top, 0.97, room.bottom], muscles: item?.slot === 'floor' ? { chest: 1, shoulders: 1, abs: 1, quads: 1, biceps: 1, lats: 1 } : undefined }
    : { pose: 'block', block: kind ?? 'steel', beat: hits, yaw: 32, pitch: 13, rect: [0.13, room.top + 0.03, 0.87, Math.min(0.62, room.bottom)], zoom: 1 + Math.min(hits, 2) * 0.05, hidden: !kind });
  useEffect(() => () => { clearTimeout(timer.current); dressUp(null); }, []);

  const hit = () => {
    if (got || !kind) return;
    const n = hits + 1, y = innerHeight * 0.38;
    setHits(n); jolt(n); sfx('chestHit', n * 2); buzz(n === 3 ? 'heavy' : 'medium');
    burst('spark', innerWidth / 2, y, 0.6 * n); burst('chalk', innerWidth / 2, y + 60, 0.5 * n);
    if (n < 3) return;
    const r = openChest();
    if (!r) return;
    setGot(r); sfx('chestOpen'); buzz('golden'); burst('gold', innerWidth / 2, y, r.reward.item ? 2 : 1.2);
    timer.current = window.setTimeout(() => {
      const it = r.reward.item;
      if (it?.slot === 'bar') dressUp({ kit: it.value }); else if (it?.slot === 'floor') dressUp({ paint: it.value });
      setWorn(true); burst('chalk', innerWidth / 2, innerHeight * 0.4, 1.4); if (it) { sfx('golden'); buzz('success'); }
    }, still() ? 0 : 1050);
  };
  const again = () => { clearTimeout(timer.current); dressUp(null); setGot(null); setHits(0); setWorn(false); };

  if (!kind) return <><Pad /><h2 className="cast h1">No boxes left</h2><p style={{ margin: '8px 0 20px' }}>Your next session earns one.</p><Btn size="lg" block onClick={onDone}>{doneLabel}</Btn></>;
  const g = { top: room.top + 0.012, h: (room.bottom - room.top) * 0.74 };
  return (
    <>
      {got && <span className="rw-flash" aria-hidden />}
      {got ? <Rise key="prize">{worn && item?.slot === 'title' ? <Words {...g}>{item.value}</Words> : <Mega {...g}>{`+${got.reward.chalk}`}</Mega>}</Rise> : <Rise key={hits}><Mega {...g}>{3 - hits}</Mega></Rise>}
      <Pad onTap={hit} />
      {!got ? (
        <div className="stack">
          <h2 className="cast h1">{hits === 0 ? NAME[kind] : hits === 1 ? 'It cracked' : 'One more'}</h2>
          <div className="stack" style={{ gap: 4 }}>
            <Btn size="lg" block silent onClick={hit}>{hits === 2 ? 'Break it open' : 'Hit it'}</Btn>
            <Btn kind="bare" block onClick={onDone}>{doneLabel}</Btn>
          </div>
        </div>
      ) : (
        <div className="stack rw-in" role="status">
          <h2 className="cast h1">{got.reward.chalk} chalk{item ? ` and ${WITH[item.slot]}` : ' for your next kit'}</h2>
          {item && <div className="row"><Swatch item={item} size={56} /><span className="grow"><span className="cast h2" style={{ display: 'block' }}>{item.name}</span><span className="small">{RARITY_LABEL[item.rarity]} {SLOT_LABEL[item.slot]}</span></span></div>}
          {got.reward.freeze && <p className="h3">And a streak freeze. It covers one missed day.</p>}
          {got.reward.xpBoost && <p className="h3">And double XP for your first 15 minutes tomorrow.</p>}
          <div className="stack" style={{ gap: 4 }}>
            {chests.length > 0 && <Btn size="lg" block onClick={again}>Next box, {plural(chests.length, 'left', 'left')}</Btn>}
            {chests.length > 0 ? <Btn kind="bare" block onClick={onDone}>{doneLabel}</Btn> : <Btn size="lg" block onClick={onDone}>{doneLabel}</Btn>}
          </div>
        </div>
      )}
    </>
  );
}

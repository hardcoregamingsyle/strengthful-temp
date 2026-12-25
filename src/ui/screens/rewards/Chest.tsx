import { useEffect, useState } from 'react';
import type { ChestKind, ChestReward } from '../../../types';
import { useApp } from '../../../store/store';
import { Btn, plural } from '../../components/kit';
import { Behind, Mega, Pad, useShot } from '../../stage';
import { sfx } from '../../fx/sound';
import { buzz } from '../../fx/haptics';
import { burst } from '../../fx/particles';
import { RARITY_LABEL, SLOT_LABEL, Swatch } from './Swatch';

const NAME: Record<ChestKind, string> = { steel: 'Steel box', chrome: 'Chrome box', gold: 'Gold box' };

/** Three hits, then it bursts. The result is decided only when it opens: no near misses. */
export function Chest() {
  const chests = useApp((s) => s.game.chests);
  const openChest = useApp((s) => s.openChest);
  const [hits, setHits] = useState(0);
  const [got, setGot] = useState<{ kind: ChestKind; reward: ChestReward } | null>(null);
  const kind = got?.kind ?? chests[0];
  useShot({ pose: 'block', block: kind ?? 'steel', beat: hits, yaw: 32, pitch: 13, rect: [0.2, 0.16, 0.8, 0.52], hidden: !kind });
  const hit = () => {
    if (got || !kind) return;
    const n = hits + 1;
    setHits(n); sfx('chestHit', n * 2); buzz(n === 3 ? 'heavy' : 'medium'); burst('spark', innerWidth / 2, innerHeight * 0.36, 0.35 * n);
    if (n < 3) return;
    const r = openChest();
    if (!r) return;
    setGot(r); sfx('chestOpen'); buzz('golden'); burst('gold', innerWidth / 2, innerHeight * 0.34, r.reward.item ? 1.6 : 1);
  };
  useEffect(() => () => { setHits(0); }, []);
  if (!kind) return <><Pad /><h2 className="cast h1">No boxes left</h2><p style={{ marginTop: 8 }}>Your next session earns one.</p></>;
  const item = got?.reward.item;
  return (
    <>
      {got && <Behind><Mega top={0.13} h={0.34}>{`+${got.reward.chalk}`}</Mega></Behind>}
      <Pad onTap={hit} />
      {!got ? (
        <div className="stack">
          <h2 className="cast h1">{hits === 0 ? NAME[kind] : hits === 1 ? 'It cracked' : 'One more'}</h2>
          <Btn size="lg" block silent onClick={hit}>{hits === 2 ? 'Break it open' : 'Hit it'}</Btn>
        </div>
      ) : (
        <div className="stack slidein" role="status">
          <h2 className="cast h1">{got.reward.chalk} chalk{item ? ' and something to wear' : ''}</h2>
          {item && <div className="row"><Swatch item={item} size={64} /><span className="grow"><span className="cast h2" style={{ display: 'block' }}>{item.name}</span><span className="small">{RARITY_LABEL[item.rarity]} {SLOT_LABEL[item.slot]}</span></span></div>}
          {got.reward.freeze && <p className="h3">A streak freeze. It covers one missed day.</p>}
          {got.reward.xpBoost && <p className="h3">Double XP for your first 15 minutes tomorrow.</p>}
          {chests.length > 0 && <Btn block onClick={() => { setGot(null); setHits(0); }}>Next box, {plural(chests.length, 'left', 'left')}</Btn>}
        </div>
      )}
    </>
  );
}

import { useEffect, useRef, useState } from 'react';
import type { Item, ItemSlot } from '../../types';
import { useApp } from '../../store/store';
import * as game from '../../game';
import { Btn, CountUp, IconBtn, Segmented, plural, toast } from '../components/kit';
import { Behind, Pad, Words, dressUp, useShot } from '../stage';
import { setSoundPack, sfx } from '../fx/sound';
import { buzz } from '../fx/haptics';
import { burst } from '../fx/particles';
import { Chest } from './rewards/Chest';
import { RARITY_LABEL, Swatch } from './rewards/Swatch';

const SLOTS: { value: ItemSlot; label: string }[] = [
  { value: 'bar', label: 'Kit' }, { value: 'floor', label: 'Paint' }, { value: 'trail', label: 'Dust' },
  { value: 'title', label: 'Title' }, { value: 'sound', label: 'Sound' },
];
/** The steel sound is what you start with, so it is never sold. */
const BUILT_IN = 'sound-steel';
const byId = (id?: string) => game.ITEMS.find((i) => i.id === id);

/** A dressing room: tap anything and the statue tries it on. */
export default function Shop() {
  const chalk = useApp((s) => s.game.chalk), owned = useApp((s) => s.game.items), equipped = useApp((s) => s.game.equipped), chests = useApp((s) => s.game.chests.length);
  const { buy, equip, go } = useApp.getState();
  const [slot, setSlot] = useState<ItemSlot>('bar');
  const [picked, setPicked] = useState<string | null>(null);
  const [boxes, setBoxes] = useState(false);
  const timers = useRef<number[]>([]);
  const stopDemo = () => { timers.current.forEach(clearTimeout); timers.current = []; };
  const restore = () => setSoundPack(byId(useApp.getState().game.equipped.sound)?.value);
  useEffect(() => () => { stopDemo(); restore(); dressUp(null); }, []);

  const items = game.ITEMS.filter((i) => i.slot === slot);
  const has = (i: Item) => i.id === BUILT_IN || owned.includes(i.id);
  const isOn = (i: Item) => (equipped[i.slot] ? equipped[i.slot] === i.id : i.id === BUILT_IN);
  const sel = picked ? byId(picked) : undefined, title = (sel?.slot === 'title' ? sel : byId(equipped.title))?.value;
  useShot(boxes ? null : { pose: slot === 'floor' ? 'flex' : 'proud', spin: true, yaw: 14, rect: [0.03, 0.09, 0.97, 0.56], muscles: slot === 'floor' ? { chest: 1, shoulders: 1, abs: 1, quads: 1, biceps: 1, lats: 1 } : undefined });

  const preview = (i: Item) => {
    setPicked(i.id); buzz('light');
    if (i.slot === 'bar') dressUp({ kit: i.value }); else if (i.slot === 'floor') dressUp({ paint: i.value }); else if (i.slot === 'trail') burst('chalk', innerWidth / 2, innerHeight * 0.3, 1.6, i.value.match(/#[0-9a-f]{6}/gi) ?? undefined);
    if (i.slot !== 'sound') { sfx('tap'); return; }
    stopDemo(); setSoundPack(i.value);
    [0, 1, 2, 3].forEach((n) => timers.current.push(window.setTimeout(() => sfx('rep', n), n * 260)));
    timers.current.push(window.setTimeout(restore, 1200));
  };
  const wear = (i: Item) => {
    if (i.id === BUILT_IN && !owned.includes(i.id)) useApp.setState((s) => { const e = { ...s.game.equipped }; delete e.sound; return { game: { ...s.game, equipped: e } }; });
    else equip(i.id);
    if (i.slot === 'sound') setSoundPack(i.value);
    sfx('clank'); buzz('medium');
  };
  const purchase = (i: Item) => { if (!buy(i.id)) return; sfx('coin'); buzz('success'); burst('gold', innerWidth / 2, innerHeight * 0.4); toast(`${i.name} is yours`); };

  if (boxes) return (
    <main className="poster full">
      <header className="topline"><span className="grow" /><IconBtn icon="x" label="Close" onClick={() => setBoxes(false)} style={{ marginRight: -12 }} /></header>
      <Chest />
    </main>
  );
  return (
    <main className="poster full">
      {title && slot === 'title' && <Behind><Words top={0.14} h={0.24}>{title}</Words></Behind>}
      <header className="topline">
        <IconBtn icon="back" label="Back" onClick={() => go({ name: 'you' })} style={{ marginLeft: -14 }} />
        <h1 className="cast" style={{ fontSize: 30 }}>Shop</h1>
        <span className="cast" style={{ fontSize: 30 }} aria-label={`${chalk} chalk`}><CountUp value={chalk} from={chalk} /> chalk</span>
      </header>
      <Pad />
      <section className="stack">
        {chests > 0 && <Btn size="sm" className="pop-c" style={{ alignSelf: 'flex-start' }} onClick={() => setBoxes(true)}>{plural(chests, 'box', 'boxes')} to crack</Btn>}
        <div style={{ minHeight: 74 }}>
          <h2 className="cast h1">{sel ? sel.name : slot === 'sound' ? 'Tap to hear it' : 'Tap to try it on'}</h2>
          <p style={{ marginTop: 4 }}>{sel ? `${RARITY_LABEL[sel.rarity]}${has(sel) ? ', yours' : ''}` : 'Chalk only comes from training. Nothing here costs money.'}</p>
        </div>
        <ul className="row-x" style={{ gap: 12, paddingBlock: 6 }}>
          {items.map((i) => (
            <li key={i.id} style={{ flex: 'none' }}>
              <button type="button" aria-pressed={picked === i.id} aria-label={`${i.name}, ${isOn(i) ? 'in use' : has(i) ? 'owned' : `${game.itemPrice(i)} chalk`}`} onClick={() => preview(i)}
                style={{ display: 'grid', justifyItems: 'center', gap: 6, minWidth: 66 }}>
                <span style={{ borderRadius: '50%', padding: 4, boxShadow: picked === i.id ? 'inset 0 0 0 3px var(--ink)' : 'none' }}><Swatch item={i} size={54} /></span>
                <span className="small num" style={{ fontWeight: 720 }}>{isOn(i) ? 'On' : has(i) ? 'Yours' : game.itemPrice(i)}</span>
              </button>
            </li>
          ))}
        </ul>
        <Segmented label="Kind of item" value={slot} options={SLOTS} onChange={(s) => { setSlot(s); setPicked(null); dressUp(null); }} />
        {!sel ? <Btn size="lg" block disabled>Pick something</Btn>
          : isOn(sel) ? <Btn size="lg" block disabled>In use</Btn>
          : has(sel) ? <Btn size="lg" block silent onClick={() => wear(sel)}>Use it</Btn>
          : chalk >= game.itemPrice(sel) ? <Btn size="lg" block silent onClick={() => purchase(sel)}>Buy for {game.itemPrice(sel)} chalk</Btn>
          : <Btn size="lg" block disabled>{game.itemPrice(sel) - chalk} more chalk to go</Btn>}
      </section>
    </main>
  );
}

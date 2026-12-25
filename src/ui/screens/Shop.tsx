import { useEffect, useRef, useState } from 'react';
import type { Item, ItemSlot } from '../../types';
import { useApp } from '../../store/store';
import * as game from '../../game';
import { Btn, CountUp, Screen, Segmented, Sheet, plural, toast } from '../components/kit';
import { Icon } from '../components/icons';
import { setSoundPack, sfx } from '../fx/sound';
import { buzz } from '../fx/haptics';
import { burst } from '../fx/particles';
import { CHEST_CSS, Chest } from './rewards/Chest';
import { RARITY_COLOR, RARITY_LABEL, Swatch } from './rewards/Swatch';

const SLOTS: { value: ItemSlot; label: string }[] = [
  { value: 'bar', label: 'Bar' }, { value: 'floor', label: 'Floor' }, { value: 'trail', label: 'Trail' },
  { value: 'title', label: 'Title' }, { value: 'sound', label: 'Sound' },
];
/** The steel sound is what you start with, so it is never sold. */
const BUILT_IN = 'sound-steel';
const byId = (id?: string) => game.ITEMS.find((i) => i.id === id);

export default function Shop() {
  const chalk = useApp((s) => s.game.chalk);
  const owned = useApp((s) => s.game.items);
  const equipped = useApp((s) => s.game.equipped);
  const chests = useApp((s) => s.game.chests.length);
  const name = useApp((s) => s.profile?.name ?? '');
  const buy = useApp((s) => s.buy);
  const equip = useApp((s) => s.equip);
  const go = useApp((s) => s.go);
  const [slot, setSlot] = useState<ItemSlot>('bar');
  const [picked, setPicked] = useState<string | null>(null);
  const [boxes, setBoxes] = useState(false);
  const timers = useRef<number[]>([]);

  const stopDemo = () => { timers.current.forEach(clearTimeout); timers.current = []; };
  const restore = () => setSoundPack(byId(useApp.getState().game.equipped.sound)?.value);
  useEffect(() => () => { stopDemo(); restore(); }, []);

  const items = game.ITEMS.filter((i) => i.slot === slot);
  const has = (i: Item) => i.id === BUILT_IN || owned.includes(i.id);
  const isOn = (i: Item) => (equipped[i.slot] ? equipped[i.slot] === i.id : i.id === BUILT_IN);
  const sel = picked ? byId(picked) : undefined;
  /** What the preview stage shows for a slot: the tapped item, else the equipped one. */
  const look = (s: ItemSlot) => (sel?.slot === s ? sel : byId(equipped[s]))?.value;

  const preview = (i: Item) => {
    setPicked(i.id);
    buzz('light');
    if (i.slot !== 'sound') { sfx('tap'); return; }
    stopDemo();
    setSoundPack(i.value);
    [0, 1, 2, 3].forEach((n) => timers.current.push(window.setTimeout(() => sfx('rep', n), n * 260)));
    timers.current.push(window.setTimeout(restore, 1200));
  };

  const wear = (i: Item) => {
    if (i.id === BUILT_IN && !owned.includes(i.id)) {
      useApp.setState((s) => { const e = { ...s.game.equipped }; delete e.sound; return { game: { ...s.game, equipped: e } }; });
    } else equip(i.id);
    if (i.slot === 'sound') setSoundPack(i.value);
    sfx('clank'); buzz('medium'); burst('chalk', innerWidth / 2, 190);
  };
  const purchase = (i: Item) => {
    if (!buy(i.id)) return;
    sfx('coin'); buzz('success'); burst('gold', innerWidth / 2, 190);
    toast(`${i.name} is yours`);
  };

  const bar = look('bar') ?? '#9aa1a9';
  const trail = look('trail') ?? '#d9d6cc';

  return (
    <Screen title="Shop" back={() => go({ name: 'you' })} full
      right={<span className="row" style={{ gap: 6 }} aria-label={`${chalk} chalk`}><Icon name="chalk" size={22} /><CountUp value={chalk} from={chalk} className="cast h2" /></span>}>
      <style>{CHEST_CSS + SHOP_CSS}</style>
      <p className="dim" style={{ marginTop: -10 }}>Chalk is only earned by training. Nothing here costs money.</p>

      <div className="sh-stage" style={{ background: look('floor') ?? '#22252a' }} role="img" aria-label="Preview of your look">
        <p className="cast h2">{name || 'You'}</p>
        <p className="sh-title">{look('title') ?? 'No title yet'}</p>
        <div className="sh-bar">
          <i style={{ height: 58, background: 'var(--blue)' }} /><i style={{ height: 76, background: 'var(--red)' }} />
          <b style={{ background: bar }} />
          <i style={{ height: 76, background: 'var(--red)' }} /><i style={{ height: 58, background: 'var(--blue)' }} />
        </div>
        <div className="sh-trail" key={trail} aria-hidden>
          {[6, 8, 11, 14, 18].map((s, n) => <span key={s} className="pop" style={{ width: s, height: s, background: trail, animationDelay: `${n * 0.07}s` }} />)}
        </div>
      </div>

      {chests > 0 && <Btn kind="soft" block icon="chest" onClick={() => setBoxes(true)}>Open {plural(chests, 'lockbox', 'lockboxes')}</Btn>}

      <Segmented label="Kind of item" value={slot} options={SLOTS} onChange={(s) => { setSlot(s); setPicked(null); }} />

      <ul className="stack" style={{ gap: 6 }}>
        {items.map((i) => (
          <li key={i.id}>
            <button type="button" className="sh-item" aria-pressed={picked === i.id} onClick={() => preview(i)}>
              <Swatch item={i} />
              <span className="grow">
                <span className="h3" style={{ display: 'block' }}>{i.name}</span>
                <span className="small" style={{ color: RARITY_COLOR[i.rarity], fontWeight: 650 }}>{RARITY_LABEL[i.rarity]}</span>
              </span>
              <span className="sh-state">
                {isOn(i) ? <><Icon name="check" size={18} strokeWidth={3} style={{ color: 'var(--green)' }} />In use</>
                  : has(i) ? <span className="dim">Owned</span>
                  : <><Icon name="chalk" size={17} /><span className="num">{game.itemPrice(i)}</span></>}
              </span>
            </button>
          </li>
        ))}
      </ul>

      <div className="sh-foot">
        {!sel ? <p className="small dim center">{slot === 'sound' ? 'Tap a sound to hear it.' : 'Tap an item to try it on.'}</p>
          : isOn(sel) ? <Btn size="lg" block disabled>In use</Btn>
          : has(sel) ? <Btn size="lg" block silent onClick={() => wear(sel)}>Use {sel.name}</Btn>
          : chalk >= game.itemPrice(sel) ? <Btn size="lg" block silent onClick={() => purchase(sel)}>Buy for {game.itemPrice(sel)} chalk</Btn>
          : <Btn size="lg" block disabled>{game.itemPrice(sel) - chalk} more chalk to go</Btn>}
      </div>

      <Sheet open={boxes} onClose={() => setBoxes(false)}><Chest /><Btn kind="bare" block onClick={() => setBoxes(false)}>Close</Btn></Sheet>
    </Screen>
  );
}

const SHOP_CSS = `
.sh-stage { border-radius:var(--r); padding:18px 16px 14px; display:flex; flex-direction:column; gap:4px; box-shadow:inset 0 0 0 2px var(--line); overflow-wrap:anywhere; }
.sh-title { font-weight:650; color:var(--chalk); }
.sh-bar { display:flex; align-items:center; gap:4px; margin-top:12px; }
.sh-bar i { width:16px; border-radius:5px; flex:none; }
.sh-bar b { flex:1; height:13px; border-radius:7px; }
.sh-trail { display:flex; align-items:center; justify-content:flex-end; gap:8px; min-height:24px; margin-top:6px; }
.sh-trail span { border-radius:50%; }
.sh-item { width:100%; display:flex; align-items:center; gap:14px; min-height:68px; padding:10px 12px; border-radius:16px; overflow-wrap:anywhere; }
.sh-item[aria-pressed='true'] { background:var(--floor-3); box-shadow:inset 0 0 0 2px var(--chalk); }
.sh-state { display:flex; align-items:center; gap:6px; font-weight:700; flex:none; }
.sh-foot { position:sticky; bottom:calc(var(--safe-b) + 12px); margin-top:auto; background:var(--floor); padding:8px 0 6px; box-shadow:0 0 0 8px var(--floor); }
`;

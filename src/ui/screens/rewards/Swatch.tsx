import type { Item } from '../../../types';
import { Icon } from '../../components/icons';

/** What a cosmetic looks like, at any size. The shape says which slot it is. */
export function Swatch({ item, size = 48 }: { item: Item; size?: number }) {
  const box = { width: size, height: size, flex: 'none', display: 'grid', placeItems: 'center' } as const;
  if (item.slot === 'bar') return (
    <span style={box} aria-hidden>
      <span style={{ width: size, height: size * 0.24, borderRadius: size, background: item.value }} />
    </span>
  );
  if (item.slot === 'floor') return <span aria-hidden style={{ ...box, borderRadius: size * 0.2, background: item.value, boxShadow: 'inset 0 0 0 2px var(--line)' }} />;
  if (item.slot === 'trail') return (
    <span style={{ ...box, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: size * 0.05 }} aria-hidden>
      {[0.14, 0.22, 0.34].map((s) => <span key={s} style={{ width: size * s, height: size * s, borderRadius: '50%', background: item.value }} />)}
    </span>
  );
  return (
    <span aria-hidden style={{ ...box, borderRadius: size * 0.2, background: 'var(--floor-3)' }}>
      <Icon name={item.slot === 'sound' ? 'sound' : 'flag'} size={size * 0.5} />
    </span>
  );
}

export const RARITY_COLOR = { common: 'var(--chalk)', rare: 'var(--blue)', epic: 'var(--red)', legendary: 'var(--yellow)' } as const;
export const RARITY_LABEL = { common: 'Common', rare: 'Rare', epic: 'Epic', legendary: 'Legendary' } as const;
export const SLOT_LABEL = { bar: 'bar', floor: 'floor', trail: 'trail', title: 'title', sound: 'sound' } as const;

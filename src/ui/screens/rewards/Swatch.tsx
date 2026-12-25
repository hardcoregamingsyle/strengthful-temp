import type { Item } from '../../../types';
import { Icon } from '../../components/icons';

/** What an item looks like, at any size. */
export function Swatch({ item, size = 48 }: { item: Item; size?: number }) {
  const box = { width: size, height: size, flex: 'none', display: 'grid', placeItems: 'center', borderRadius: '50%' } as const;
  if (item.slot === 'title') return <span aria-hidden style={{ ...box, background: 'var(--wash)' }} className="cast"><span style={{ fontSize: size * 0.42 }}>{item.value[0]}</span></span>;
  if (item.slot === 'sound') return <span aria-hidden style={{ ...box, background: 'var(--wash)' }}><Icon name="sound" size={size * 0.46} /></span>;
  return <span aria-hidden style={{ ...box, background: item.value, boxShadow: 'inset 0 0 0 2px rgb(255 255 255 / .35)' }} />;
}
export const RARITY_LABEL = { common: 'Common', rare: 'Rare', epic: 'Epic', legendary: 'Legendary' } as const;
export const SLOT_LABEL = { bar: 'kit', floor: 'muscle paint', trail: 'dust', title: 'title', sound: 'sound' } as const;

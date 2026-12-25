import type { Item, ItemSlot, Rarity } from '../types';

const make = (slot: ItemSlot, rows: [string, string, Rarity, string][]): Item[] =>
  rows.map(([id, name, rarity, value]) => ({ id: `${slot}-${id}`, slot, name, rarity, value }));

export const ITEMS: Item[] = [
  ...make('bar', [
    ['chalk', 'Chalk white', 'common', '#e8e6df'],
    ['moss', 'Moss', 'common', '#5f8f4e'],
    ['ocean', 'Ocean', 'common', '#2f7dc1'],
    ['ember', 'Ember', 'rare', 'linear-gradient(90deg,#ff7a18,#c31432)'],
    ['aurora', 'Aurora', 'rare', 'linear-gradient(90deg,#43cea2,#185a9d)'],
    ['violet', 'Violet storm', 'epic', 'linear-gradient(90deg,#8e2de2,#4a00e0)'],
    ['gold', 'Competition gold', 'legendary', 'linear-gradient(90deg,#f7d774,#b8860b,#f7d774)'],
  ]),
  ...make('floor', [
    ['slate', 'Slate', 'common', '#22262e'],
    ['clay', 'Clay', 'common', '#4a2f27'],
    ['forest', 'Forest', 'rare', 'linear-gradient(180deg,#0f2b1d,#1f4d36)'],
    ['dusk', 'Dusk', 'rare', 'linear-gradient(180deg,#2b1f4d,#a1506b)'],
    ['deep', 'Deep sea', 'epic', 'linear-gradient(180deg,#020f2e,#0b5d6b)'],
    ['summit', 'Summit', 'legendary', 'linear-gradient(180deg,#0b1026,#3a4a8c,#f2a65a)'],
  ]),
  ...make('trail', [
    ['dust', 'Chalk dust', 'common', '#d9d6cc'],
    ['lime', 'Lime', 'common', '#b7f34a'],
    ['flare', 'Flare', 'rare', 'linear-gradient(90deg,#ffd200,#f7971e)'],
    ['frost', 'Frost', 'epic', 'linear-gradient(90deg,#e0ffff,#4facfe)'],
    ['prism', 'Prism', 'legendary', 'linear-gradient(90deg,#ff5f6d,#ffc371,#47e5bc,#6a5cff)'],
  ]),
  ...make('title', [
    ['starter', 'Starter', 'common', 'Starter'],
    ['regular', 'Regular', 'common', 'Regular'],
    ['steady', 'Steady', 'common', 'Steady'],
    ['earlybird', 'Early bird', 'rare', 'Early bird'],
    ['ironwill', 'Iron will', 'rare', 'Iron will'],
    ['formfirst', 'Form first', 'epic', 'Form first'],
    ['maxbound', 'Bound for MAX', 'legendary', 'Bound for MAX'],
  ]),
  ...make('sound', [
    ['steel', 'Steel plates', 'common', 'steel'],
    ['wood', 'Wood block', 'rare', 'wood'],
    ['synth', 'Synth', 'rare', 'synth'],
    ['drum', 'Drum', 'epic', 'drum'],
  ]),
];

export const itemPrice = (item: Item): number =>
  ({ common: 60, rare: 150, epic: 400, legendary: 1000 })[item.rarity];
